/**
 * What people can show besides their password: a code of an authenticator, a
 * passkey, or one of the recovery codes for the day on which they have lost
 * both. A passkey that has made sure by itself who holds it also does without
 * the password, as it is two things at once.
 */
import { and, count, eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted, Schema, String } from "effect";
import { Base64Url } from "effect/encoding";

import type { Realm } from "#domain/Access";
import type { SignIn, TotpActivation } from "#domain/Credentials";
import type { PasskeyId } from "#domain/Ids";
import type { NewPasskey, PasskeyOffer, PasskeyProof, PasskeyRequest } from "#domain/Passkeys";
import type { Person } from "#domain/Person";
import type { Settings } from "#domain/Settings";
import type { SignInChange } from "#domain/Vocabulary";

import * as Blocks from "./Blocks.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, inquiry, known, Office, operation } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Totp from "./security/Totp.ts";
import { Vault } from "./security/Vault.ts";
import * as WebAuthn from "./security/WebAuthn.ts";
import { Site } from "./Site.ts";

const { passkeys, recoveryCodes } = tables;

/** Whether the operator demands a second step of everyone on a side. */
export const isDemanded = (settings: Settings, realm: Realm): boolean =>
  realm === "staff" ? settings.staffSecondStep : settings.customerSecondStep;

/** Tells someone what was changed about how they sign in, in case that it was not them. */
export const tell = (person: Person, change: SignInChange) =>
  Effect.asVoid(mail({ _tag: "Person", person }, { _tag: "SignInChanged", change }));

const failed = Effect.fnUntraced(function* (login: Logins.Login, rule: "passkey_refused" | "totp_wrong") {
  yield* operation(Blocks.noteFailure(login));
  return yield* refuse(rule);
});

/** How a recovery code is written. Nobody has to tell apart what looks alike, or to mind the hyphens. */
const recoveryCode = Effect.map(Effect.replicateEffect(Tokens.text(4, Tokens.lettersAndDigits), 4), Array.join("-"));
const digestOfCode = (person: Person, code: string) =>
  Tokens.digestOf(Redacted.make(`${person.id} ${String.toLowerCase(String.replaceAll(/[\s-]/g, "")(code))}`));

/** Gives someone ten new recovery codes. Those from before do not work any more. */
const giveCodes = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
  const codes = yield* Effect.replicateEffect(recoveryCode, 10);
  const digests = yield* Effect.forEach(codes, (code) => digestOfCode(person, code));
  yield* writer.insert(recoveryCodes).values(Array.map(digests, (digest) => ({ ...Logins.subjectOf(person), digest })));
  return Array.map(codes, (code) => Redacted.make(code));
});

/** The recovery codes for someone who had no second step until now, and else none. */
const firstCodes = (login: Logins.Login) => (Logins.isTwoStep(login) ? Effect.succeed([]) : giveCodes(login.person));

/** Gives someone other recovery codes. */
export const renewCodes = Effect.fn("SecondSteps.renewCodes")(function* (person: Person, password: Redacted.Redacted) {
  const login = yield* Logins.confirm(person, password);
  if (!Logins.isTwoStep(login)) return yield* refuse("second_step_missing");
  return yield* operation(
    Effect.gen(function* () {
      const codes = yield* giveCodes(person);
      yield* auditPerson(person, { _tag: "RecoveryCodesRenewed" });
      yield* tell(person, "recovery_codes");
      return codes;
    }),
  );
});

/**
 * Follows the removal of a second step. Whoever has none left needs no
 * recovery codes either, and cannot do without where the operator demands one.
 */
const removed = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  if (Logins.isTwoStep(yield* Logins.byPerson(person))) return undefined;
  if (isDemanded(settings, Logins.realmOf(person))) return yield* refuse("second_step_demanded");
  return yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
});

/** Does without all second steps of someone who cannot show any of them any more. */
export const removeAll = Effect.fn("SecondSteps.removeAll")(function* (person: Person) {
  const writer = yield* Writer;
  yield* Logins.change(yield* Logins.byPerson(person), { totpSecret: null });
  yield* writer.delete(passkeys).where(Logins.isOf(passkeys, person));
  yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
  yield* auditPerson(person, { _tag: "SecondStepsRemoved" });
  yield* tell(person, "second_steps_removed");
});

/** Longer than a code is valid. */
const lifeOfCode = Duration.minutes(3);

/** A new secret for an authenticator. It counts once a code has shown that it arrived there. */
export const proposeTotp = Effect.fn("SecondSteps.proposeTotp")(function* (person: Person) {
  const { email } = yield* Logins.byPerson(person);
  const { settings } = yield* Office;
  const secret = yield* Totp.makeSecret;
  return { secret, uri: Redacted.make(Totp.uri(secret, settings.companyName, email)) };
});

/** Asks for the codes of an authenticator from now on. Answers recovery codes, if there were none. */
export const enableTotp = Effect.fn("SecondSteps.enableTotp")(function* (
  person: Person,
  { code, password, secret }: TotpActivation,
) {
  const vault = yield* Vault;
  const login = yield* Logins.confirm(person, password);
  if (Predicate.isNotNull(login.totpSecret)) return yield* refuse("totp_already_on");
  if (!(yield* Totp.isValid(secret, code))) return yield* refuse("totp_wrong");
  const totpSecret = yield* vault.seal("totp", secret);
  return yield* operation(
    Effect.gen(function* () {
      if (!(yield* Logins.burn(person, "totp", Redacted.value(code), lifeOfCode))) return yield* refuse("totp_wrong");
      if (!(yield* Logins.change(login, { totpSecret }))) return yield* refuse("password_wrong");
      yield* auditPerson(person, { _tag: "TotpEnabled" });
      yield* tell(person, "authenticator_added");
      return yield* firstCodes(login);
    }),
  );
});

export const disableTotp = Effect.fn("SecondSteps.disableTotp")(function* (
  person: Person,
  password: Redacted.Redacted,
) {
  const login = yield* Logins.confirm(person, password);
  yield* operation(
    Effect.gen(function* () {
      if (!(yield* Logins.change(login, { totpSecret: null }))) return yield* refuse("password_wrong");
      yield* removed(person);
      yield* auditPerson(person, { _tag: "TotpDisabled" });
      return yield* tell(person, "authenticator_removed");
    }),
  );
});

/** What a browser is asked to do with a passkey, and for whom: a person, or whoever signs in on a side. */
const Challenge = Schema.fromJsonString(
  Schema.Struct({
    use: Schema.Literals(["add", "enter", "prove"]),
    subject: Schema.String,
    until: Schema.DateTimeUtcFromString,
    /** No two are the same. */
    nonce: Schema.String,
  }),
);
type Use = (typeof Challenge.Type)["use"];

/** How long someone may look for their device. */
const patience = Duration.minutes(5);

/**
 * A challenge for a device. It is sealed, so that nothing has to be kept for
 * strangers who ask for one, and only what a person has shown is remembered.
 */
const challengeFor = Effect.fnUntraced(function* (use: Use, subject: string) {
  const vault = yield* Vault;
  const until = DateTime.addDuration(yield* DateTime.now, patience);
  const nonce = yield* Tokens.text(16, Tokens.lettersAndDigits);
  const text = yield* Effect.orDie(Schema.encodeEffect(Challenge)({ use, subject, until, nonce }));
  return yield* vault.seal("passkey", Redacted.make(text));
});

/** Whether a challenge is one of wsctl's, for this and not too old. */
const isExpected = Effect.fnUntraced(function* (challenge: Uint8Array, use: Use, subject: string) {
  const vault = yield* Vault;
  const now = yield* DateTime.now;
  const opened = yield* vault.tryOpen("passkey", challenge);
  return Option.exists(
    Option.flatMap(opened, (text) => Schema.decodeOption(Challenge)(Redacted.value(text))),
    (found) => found.use === use && found.subject === subject && DateTime.isGreaterThan(found.until, now),
  );
});

const burnChallenge = Effect.fnUntraced(function* (person: Person, challenge: Uint8Array) {
  const isFirst = yield* Logins.burn(person, "passkey", Base64Url.encode(challenge), patience);
  return isFirst ? undefined : yield* refuse("passkey_refused");
});

/** What the browser needs to have a device make a passkey. Only who knows the password gets that far. */
export const proposePasskey = Effect.fn("SecondSteps.proposePasskey")(function* (
  person: Person,
  password: Redacted.Redacted,
) {
  const { email, name, passkeys: existing } = yield* Logins.confirm(person, password);
  const { url } = yield* Site;
  const { settings } = yield* inquiry(Office);
  const offer: PasskeyOffer = {
    challenge: yield* challengeFor("add", person.id),
    host: url.hostname,
    company: settings.companyName,
    user: { handle: new TextEncoder().encode(person.id), email, name },
    existing,
  };
  return offer;
});

/** Keeps a passkey that someone's device has made. Answers recovery codes, if there were none. */
export const addPasskey = Effect.fn("SecondSteps.addPasskey")(function* (
  person: Person,
  { created, name }: NewPasskey,
) {
  const site = yield* Site;
  const made = yield* WebAuthn.created(site, created);
  if (Option.isNone(made)) return yield* refuse("passkey_refused");
  const { challenge, counter } = made.value;
  if (!(yield* isExpected(challenge, "add", person.id))) return yield* refuse("passkey_refused");
  const writer = yield* Writer;
  const login = yield* Logins.byPerson(person);
  yield* burnChallenge(person, challenge);
  const { algorithm, credential, publicKey } = created;
  yield* writer
    .insert(passkeys)
    .values({ ...Logins.subjectOf(person), name, algorithm, credential, publicKey, counter });
  yield* auditPerson(person, { _tag: "PasskeyAdded", name });
  yield* tell(person, "passkey_added");
  return yield* firstCodes(login);
});

export const removePasskey = Effect.fn("SecondSteps.removePasskey")(function* (
  person: Person,
  id: PasskeyId,
  password: Redacted.Redacted,
) {
  yield* Logins.confirm(person, password);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { name } = yield* asked(
        first(
          writer
            .delete(passkeys)
            .where(and(eq(passkeys.id, id), Logins.isOf(passkeys, person)))
            .returning({ name: passkeys.name }),
        ),
      );
      yield* removed(person);
      yield* auditPerson(person, { _tag: "PasskeyRemoved", name });
      yield* tell(person, "passkey_removed");
    }),
  );
});

/** Asks for any passkey of somebody who signs in on a side. */
export const requestPasskey = Effect.fn("SecondSteps.requestPasskey")(function* (realm: Realm) {
  const { url } = yield* Site;
  const request: PasskeyRequest = { challenge: yield* challengeFor("enter", realm), host: url.hostname, allowed: [] };
  return request;
});

/** A passkey that a device has shown, and what is to be written once it has let someone in. */
const examined = Effect.fnUntraced(function* (proof: PasskeyProof, use: Use, subjectFor: (person: Person) => string) {
  const { read } = yield* Database;
  const site = yield* Site;
  const passkey = yield* first(read.select().from(passkeys).where(eq(passkeys.credential, proof.credential)));
  if (passkey === undefined) return Option.none();
  const { adminId: admin, id, userId: user } = passkey;
  const login = Predicate.isNotNull(admin)
    ? yield* Logins.adminBy({ id: admin })
    : Predicate.isNotNull(user)
      ? yield* Logins.userBy({ id: user })
      : Option.none();
  if (Option.isNone(login)) return Option.none();
  const { person } = login.value;
  const shown = yield* WebAuthn.shown(site, passkey, proof);
  if (Option.isNone(shown)) return Option.none();
  const { challenge, counter, isVerified } = shown.value;
  if (!(yield* isExpected(challenge, use, subjectFor(person)))) return Option.none();
  const settle = Effect.gen(function* () {
    const writer = yield* Writer;
    const { now: lastUsedAt } = yield* Office;
    yield* burnChallenge(person, challenge);
    const used = yield* writer
      .update(passkeys)
      .set({ counter, lastUsedAt })
      .where(and(eq(passkeys.id, id), eq(passkeys.counter, passkey.counter)))
      .returning({ id: passkeys.id });
    // It was removed in the meantime, or its counter says something else by now.
    return Array.isReadonlyArrayEmpty(used) ? yield* refuse("passkey_refused") : undefined;
  });
  return Option.some({ isVerified, login: login.value, settle });
});

/** Whose passkey it is that somebody signs in with, and nothing else. */
export const ownerOfPasskey = Effect.fn("SecondSteps.ownerOfPasskey")(function* (realm: Realm, proof: PasskeyProof) {
  const found = yield* inquiry(examined(proof, "enter", Logins.realmOf));
  if (Option.isNone(found) || Logins.realmOf(found.value.login.person) !== realm)
    return yield* refuse("passkey_refused");
  // A device that has not made sure who holds it is only one of two things.
  return found.value.isVerified ? found.value : yield* refuse("passkey_alone");
});

/** Whoever guesses codes knows the password already. */
const guesses: Limits.Limit = { limit: 10, window: "1 hour" };

const checkCode = Effect.fnUntraced(function* (login: Logins.Login, code: string) {
  const { person, totpSecret } = login;
  yield* Limits.allow(["code", person.id], guesses);
  if (/^\d{6}$/.test(code)) {
    const vault = yield* Vault;
    const isRight =
      Predicate.isNotNull(totpSecret) &&
      (yield* Totp.isValid(yield* vault.open("totp", totpSecret), Redacted.make(code)));
    if (!isRight) return yield* failed(login, "totp_wrong");
    const settle = Effect.filterOrElse(
      Logins.burn(person, "totp", code, lifeOfCode),
      (isFirst) => isFirst,
      () => refuse("totp_wrong"),
    );
    return { settle };
  }
  const { read } = yield* Database;
  const its = and(eq(recoveryCodes.digest, yield* digestOfCode(person, code)), Logins.isOf(recoveryCodes, person));
  if ((yield* inquiry(read.$count(recoveryCodes, its))) === 0) return yield* failed(login, "totp_wrong");
  const settle = Effect.gen(function* () {
    const writer = yield* Writer;
    const used = yield* writer.delete(recoveryCodes).where(its).returning();
    if (Array.isReadonlyArrayEmpty(used)) return yield* refuse("totp_wrong");
    yield* auditPerson(person, { _tag: "RecoveryCodeUsed" });
    return yield* tell(person, "recovery_code_used");
  });
  return { settle };
});

const checkPasskey = Effect.fnUntraced(function* (login: Logins.Login, proof: PasskeyProof) {
  const found = yield* inquiry(examined(proof, "prove", ({ id }) => id));
  return Option.isSome(found) && found.value.login.person.id === login.person.id
    ? { settle: found.value.settle }
    : yield* failed(login, "passkey_refused");
});

/**
 * What someone who knows the password still has to show, or, if they have
 * shown it, what is to be written once they are let in.
 */
export const check = Effect.fn("SecondSteps.check")(function* (
  login: Logins.Login,
  { code, passkey }: Pick<SignIn, "code" | "passkey">,
) {
  if (!Logins.isTwoStep(login)) return { _tag: "Shown", settle: Effect.void } as const;
  if (passkey !== undefined) return { _tag: "Shown", ...(yield* checkPasskey(login, passkey)) } as const;
  if (Predicate.isNotNull(code)) {
    return { _tag: "Shown", ...(yield* checkCode(login, Redacted.value(code))) } as const;
  }
  const { passkeys: allowed, person, totpSecret } = login;
  const { url } = yield* Site;
  const request: PasskeyRequest | null = Array.isReadonlyArrayEmpty(allowed)
    ? null
    : { challenge: yield* challengeFor("prove", person.id), host: url.hostname, allowed };
  return { _tag: "SecondStep", hasAuthenticator: Predicate.isNotNull(totpSecret), passkey: request } as const;
});

/** What someone can show besides the password. */
export const view = Effect.fn("SecondSteps.view")(function* (person: Person) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { id, name, createdAt, lastUsedAt } = passkeys;
  const { codesLeft } = yield* known(
    first(read.select({ codesLeft: count() }).from(recoveryCodes).where(Logins.isOf(recoveryCodes, person))),
  );
  return {
    passkeys: yield* read
      .select({ id, name, createdAt, lastUsedAt })
      .from(passkeys)
      .where(Logins.isOf(passkeys, person))
      .orderBy(passkeys.id),
    codesLeft,
    isDemanded: isDemanded(settings, Logins.realmOf(person)),
  };
});
