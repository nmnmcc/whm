/**
 * How people come in, and what they change about that: their password, their
 * address, and the links that are sent to them.
 */
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { DateTime, Duration, Effect, Option, Predicate, Redacted } from "effect";

import type { Realm } from "#domain/Access";
import type { Confirmation, PasswordReset, SignIn } from "#domain/Credentials";
import { NotFound, Unauthorized } from "#domain/Errors";
import type { ContactId, UserId } from "#domain/Ids";
import type { PasskeyProof } from "#domain/Passkeys";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Actor, asThemselves, columns } from "./Actor.ts";
import * as Blocks from "./Blocks.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as GuestTickets from "./GuestTickets.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import type { Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import * as MailDomains from "./MailDomains.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { audit, auditPerson, first, inquiry, Office, office, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import * as Site from "./Site.ts";

const { consents, contacts, customers, identities, tokens, users } = tables;

/** How someone signs in. */
export const view = (person: Person) =>
  Effect.gen(function* () {
    const { email, passwordHash, totpSince } = yield* Logins.byPerson(person);
    return {
      email,
      hasPassword: Predicate.isNotNull(passwordHash),
      totpSince,
      ...(yield* SecondSteps.view(person)),
    };
  });

/** Refuses strangers who may not sign in from where they are. */
const refuseBlocked = Effect.fnUntraced(function* (realm: Realm, ip: string) {
  if (realm === "customer") return undefined;
  if (!(yield* Blocks.isStaffPlace(ip))) return yield* refuse("sign_in_elsewhere");
  return (yield* Blocks.isKeptOut(ip, "signing in")) ? yield* refuse("sign_in_blocked") : undefined;
});

const guesses: Limits.Limit = { limit: 10, window: "15 minutes" };
const requests: Limits.Limit = { limit: 5, window: "1 hour" };
/** Many people may share the address of an office or a mobile network. */
const visits: Limits.Limit = { limit: 100, window: "15 minutes" };

/** Goes on in the name of someone who has shown who they are, and writes down what that took. */
const enter = <E, R>({ isOpen, person }: Login, settle: Effect.Effect<unknown, E, R>) =>
  isOpen ? operation(Effect.andThen(settle, Sessions.begin(person))) : refuse("account_closed");

/**
 * Signs someone in who knows the password, and has shown what else is asked
 * of them. Answers the token of the session, or what they still have to show.
 * Neither the answer nor the time it takes tells whether an address belongs
 * to someone.
 */
export const signIn = Effect.fn("Credentials.signIn")(function* (realm: Realm, { email, password, ...shown }: SignIn) {
  const passwords = yield* Passwords;
  const { ip } = columns(yield* Actor);
  const visitor = Limits.visitorOf(ip);
  yield* refuseBlocked(realm, ip);
  yield* Limits.allow(["sign-in", visitor], visits);
  yield* Limits.allow(["sign-in", visitor, realm, email], guesses);
  const found = yield* inquiry(Logins.byEmail(realm, email));
  const isRight = yield* passwords.verify(
    password,
    Option.flatMap(found, ({ passwordHash }) => Option.fromNullOr(passwordHash)),
  );
  if (Option.isNone(found)) return yield* refuse("credentials_wrong");
  const login = found.value;
  const { person } = login;
  const attempt = Effect.gen(function* () {
    if (!isRight) {
      yield* operation(Blocks.noteFailure(login));
      return yield* refuse("credentials_wrong");
    }
    if (!login.isOpen) return yield* refuse("account_closed");
    const answer = yield* SecondSteps.check(login, shown);
    if (answer._tag === "SecondStep") return answer;
    const isOutdated = Predicate.isNotNull(login.passwordHash) && (yield* passwords.isOutdated(login.passwordHash));
    const passwordHash = isOutdated ? yield* passwords.hash(password) : (login.passwordHash ?? undefined);
    const token = yield* enter(
      login,
      Effect.gen(function* () {
        yield* answer.settle;
        return (yield* Logins.change(login, { passwordHash })) ? undefined : yield* refuse("credentials_wrong");
      }),
    );
    return { _tag: "Entered", token } as const;
  });
  return yield* attempt.pipe(asThemselves(person, ip));
});

/** Has a browser ask for a passkey, with which someone signs in without telling who they are before. */
export const requestPasskey = Effect.fn("Credentials.requestPasskey")(function* (realm: Realm) {
  const { ip } = columns(yield* Actor);
  yield* refuseBlocked(realm, ip);
  yield* Limits.allow(["sign-in", Limits.visitorOf(ip)], visits);
  return yield* SecondSteps.requestPasskey(realm);
});

/** Signs in whoever has shown a passkey. Answers the token of the session. */
export const signInWithPasskey = Effect.fn("Credentials.signInWithPasskey")(function* (
  realm: Realm,
  proof: PasskeyProof,
) {
  const { ip } = columns(yield* Actor);
  yield* refuseBlocked(realm, ip);
  yield* Limits.allow(["sign-in", Limits.visitorOf(ip)], visits);
  const { login, settle } = yield* SecondSteps.ownerOfPasskey(realm, proof);
  return yield* enter(login, settle).pipe(asThemselves(login.person, ip));
});

/**
 * Has whoever has a session show again that they are not just passing by an
 * unattended screen: with a second step if they have one, or else with the
 * password. Answers what they still have to show.
 */
export const confirm = Effect.fn("Credentials.confirm")(function* (
  realm: Realm,
  token: Redacted.Redacted,
  { code, passkey, password }: Confirmation,
) {
  const passwords = yield* Passwords;
  const { ip } = columns(yield* Actor);
  yield* refuseBlocked(realm, ip);
  const holder = yield* inquiry(Sessions.holderOf(token));
  if (Option.isNone(holder)) return yield* new Unauthorized();
  if (yield* Sessions.isConfirmed(token)) return { _tag: "Confirmed" } as const;
  const person = holder.value;
  const shown = Effect.gen(function* () {
    const login = yield* inquiry(Logins.byPerson(person));
    if (!Logins.isTwoStep(login)) {
      if (Predicate.isNull(login.passwordHash)) return { _tag: "Nothing" } as const;
      if (password === undefined) return { _tag: "Password" } as const;
      yield* Limits.allow(["password", person.id], guesses);
      if (!(yield* passwords.verify(password, Option.some(login.passwordHash)))) {
        yield* operation(Blocks.noteFailure(login));
        return yield* refuse("password_wrong");
      }
    }
    const answer = yield* SecondSteps.check(login, {
      code: code ?? null,
      ...(passkey === undefined ? {} : { passkey }),
    });
    if (answer._tag === "SecondStep") return answer;
    yield* operation(
      Effect.gen(function* () {
        yield* answer.settle;
        yield* Sessions.confirm(token);
        return yield* auditPerson(person, { _tag: "PersonConfirmed" });
      }),
    );
    return { _tag: "Confirmed" } as const;
  });
  return yield* shown.pipe(asThemselves(person, ip));
});

/** Voids the links that were sent to someone. */
const voidLinks = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), inArray(tokens.purpose, ["reset", "verify"])));
});

/** Shuts someone out: ends their sessions and voids the links that would let them in again. */
export const shutOut = Effect.fn("Credentials.shutOut")(function* (person: Person) {
  yield* Sessions.endAll(person);
  yield* voidLinks(person);
});

/** Changes one's own password, and signs out wherever else one is signed in. */
export const changePassword = Effect.fn("Credentials.changePassword")(function* (
  person: Person,
  password: Redacted.Redacted,
  here: Redacted.Redacted,
) {
  const login = yield* inquiry(Logins.byPerson(person));
  const passwordHash = yield* NewPasswords.hash(password, Option.some(login));
  return yield* operation(
    Effect.gen(function* () {
      if (!(yield* NewPasswords.replace(login, passwordHash))) return yield* refuse("password_wrong");
      yield* voidLinks(person);
      yield* Sessions.endAll(person, here);
      yield* auditPerson(person, { _tag: "PasswordChanged" });
      return yield* SecondSteps.tell(person, "password");
    }),
  );
});

type Purpose = "invite" | "reset" | "verify";

/** A link that is valid once, for as long as its token is kept. */
const linkWith = Effect.fnUntraced(function* (
  subject: Partial<typeof tokens.$inferInsert>,
  purpose: Purpose,
  validFor: Duration.Duration,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { digest, token } = yield* Tokens.make;
  yield* writer.insert(tokens).values({ ...subject, digest, purpose, expiresAt: DateTime.addDuration(now, validFor) });
  return Redacted.make((yield* Site.tokenPage(purpose, token)).href);
});

/** Makes a link for someone. It replaces the one made before. */
const makeLink = Effect.fnUntraced(function* (
  person: Person,
  purpose: "reset" | "verify",
  validFor: Duration.Duration,
) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), eq(tokens.purpose, purpose)));
  return yield* linkWith(Logins.subjectOf(person), purpose, validFor);
});

const invitations: Limits.Limit = { limit: 20, window: "1 hour" };

/** Asks someone for whom an account was made to choose a password. */
export const invite = Effect.fn("Credentials.invite")(function* (person: Person) {
  yield* Limits.allow(["invite", person.id], invitations);
  const link = yield* makeLink(person, "reset", Duration.days(7));
  yield* mail({ _tag: "Person", person }, { _tag: "Invitation", link });
});

/** Voids the invitation of a contact. */
export const withdrawInvitation = (id: ContactId) =>
  Writer.use((writer) => writer.delete(tokens).where(eq(tokens.contactId, id)));

/** Asks a contact to come into the account. The link works for whoever follows it first. */
export const inviteContact = Effect.fn("Credentials.inviteContact")(function* ({
  customerId,
  id,
}: Pick<typeof contacts.$inferSelect, "customerId" | "id">) {
  yield* Limits.allow(["invite", customerId], invitations);
  yield* withdrawInvitation(id);
  const link = yield* linkWith({ contactId: id }, "invite", Duration.days(7));
  yield* mail({ _tag: "Contact", id }, { _tag: "AccountInvitation", contactId: id, link });
});

/** Sends someone a link to choose a new password. */
export const sendReset = Effect.fn("Credentials.sendReset")(function* (person: Person) {
  const link = yield* makeLink(person, "reset", Duration.hours(1));
  yield* mail({ _tag: "Person", person }, { _tag: "ResetPassword", link });
  yield* auditPerson(person, { _tag: "PasswordResetRequested" });
});

/** Sends a link to whoever has forgotten the password. The answer does not tell whether there is an account. */
export const requestReset = Effect.fn("Credentials.requestReset")(function* (realm: Realm, email: Email) {
  const { ip } = columns(yield* Actor);
  const { settings } = yield* office;
  if (realm === "staff" && !settings.staffReset) return yield* refuse("reset_closed");
  yield* Limits.allow(["reset", Limits.visitorOf(ip)], visits);
  yield* Limits.allow(["reset", realm, email], requests);
  return yield* operation(
    Effect.gen(function* () {
      const found = yield* Logins.byEmail(realm, email);
      if (Option.isSome(found) && found.value.isOpen) yield* sendReset(found.value.person);
    }),
  );
});

type Token = typeof tokens.$inferSelect;

const isValid = (digest: Uint8Array, purpose: Token["purpose"], now: DateTime.Utc) =>
  and(eq(tokens.digest, digest), eq(tokens.purpose, purpose), gt(tokens.expiresAt, now));

/** Whose a link is. */
const holderOf = Effect.fnUntraced(function* (token: Pick<Token, "adminId" | "userId"> | undefined) {
  const found =
    token === undefined
      ? Option.none()
      : Predicate.isNotNull(token.adminId)
        ? yield* Logins.adminBy({ id: token.adminId })
        : Predicate.isNotNull(token.userId)
          ? yield* Logins.userBy({ id: token.userId })
          : Option.none();
  return yield* Option.match(found, { onNone: () => refuse("link_expired"), onSome: Effect.succeed });
});

/** Uses up the token of a link. Answers whose it is. */
const take = Effect.fnUntraced(function* (token: Redacted.Redacted, purpose: "reset" | "verify") {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const taken = writer
    .delete(tokens)
    .where(isValid(digest, purpose, now))
    .returning();
  return yield* holderOf(yield* first(taken));
});

const markVerified = Effect.fnUntraced(function* (id: UserId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer
    .update(users)
    .set({ verifiedAt: now })
    .where(and(eq(users.id, id), isNull(users.verifiedAt)));
  yield* GuestTickets.claim(id);
});

/**
 * Makes an address that of whoever has just chosen a password with a link that
 * was sent there. Whoever signed up with it before may be somebody else, so
 * nothing else that they set up lets anybody in any more. A second step cannot
 * be taken away with a link alone. Who has one may still be somebody else, and
 * shows that the address is theirs once they are signed in.
 */
const claim = Effect.fnUntraced(function* (login: Login) {
  const { person, verifiedAt } = login;
  if (person._tag === "Admin" || Predicate.isNotNull(verifiedAt) || Logins.isTwoStep(login)) return;
  const writer = yield* Writer;
  yield* writer.delete(identities).where(eq(identities.userId, person.id));
  yield* writer.delete(consents).where(eq(consents.userId, person.id));
  yield* markVerified(person.id);
});

/** Sets the password of whoever got the link. Answers where they can sign in with it. */
export const resetPassword = Effect.fn("Credentials.resetPassword")(function* ({ password, token }: PasswordReset) {
  const { read } = yield* Database;
  const { ip } = columns(yield* Actor);
  const digest = yield* Tokens.digestOf(token);
  // Strangers do not make wsctl hash passwords without a link.
  const holder = yield* inquiry(
    Effect.gen(function* () {
      const { now } = yield* Office;
      return yield* holderOf(
        yield* first(
          read
            .select()
            .from(tokens)
            .where(isValid(digest, "reset", now)),
        ),
      );
    }),
  );
  const passwordHash = yield* NewPasswords.hash(password, Option.some(holder));
  return yield* operation(
    Effect.gen(function* () {
      const login = yield* take(token, "reset");
      const { person } = login;
      if (!(yield* NewPasswords.replace(login, passwordHash))) return yield* refuse("link_expired");
      yield* claim(login);
      yield* shutOut(person);
      yield* auditPerson(person, { _tag: "PasswordChanged" }).pipe(asThemselves(person, ip));
      // Who chooses the first one was asked to by a mail just before.
      if (Predicate.isNotNull(login.passwordHash)) yield* SecondSteps.tell(person, "password");
      return Logins.realmOf(person);
    }),
  );
});

/** Asks someone to show that the address is theirs. */
export const sendVerification = Effect.fn("Credentials.sendVerification")(function* (person: Person) {
  const link = yield* makeLink(person, "verify", Duration.hours(24));
  yield* mail({ _tag: "Person", person }, { _tag: "VerifyEmail", link });
});

/** Whether someone has shown that the address is theirs with which they sign in. */
export const isVerified = (id: UserId) =>
  Effect.map(Logins.byPerson({ _tag: "User", id }), ({ verifiedAt }) => Predicate.isNotNull(verifiedAt));

/** Sends someone another link to verify the address. */
export const requestVerification = Effect.fn("Credentials.requestVerification")(function* (person: Person) {
  const { verifiedAt } = yield* Logins.byPerson(person);
  if (Predicate.isNotNull(verifiedAt)) return;
  yield* Limits.allow(["verify", person.id], requests);
  yield* sendVerification(person);
});

/**
 * Notes that the address of someone is theirs, who is signed in and has the
 * link that was sent there. The link alone shows only that it is somebody's:
 * whoever reads the mails there may have never signed up here.
 */
export const verifyEmail = Effect.fn("Credentials.verifyEmail")(function* (id: UserId, token: Redacted.Redacted) {
  const { person } = yield* take(token, "verify");
  if (person.id !== id) return yield* refuse("link_expired");
  yield* markVerified(id);
  return yield* auditPerson(person, { _tag: "EmailVerified" });
});

/**
 * Follows a change of someone's address: links sent to the old one are void,
 * and whoever reads it learns of the change.
 */
export const moved = Effect.fn("Credentials.moved")(function* (person: Person, from: Email, to: Email) {
  yield* voidLinks(person);
  yield* mail({ _tag: "Former", person, address: from }, { _tag: "EmailChanged", email: to });
  yield* auditPerson(person, { _tag: "EmailChanged", email: to });
});

/**
 * The accounts and contacts of someone who has moved, as far as they had the
 * same address. Mails about them would go on to the old one otherwise.
 */
const moveAlong = Effect.fnUntraced(function* (userId: UserId, from: Email, to: Email) {
  const writer = yield* Writer;
  const accounts = yield* writer
    .update(customers)
    .set({ email: to })
    .where(and(eq(customers.ownerId, userId), eq(customers.email, from)))
    .returning({ id: customers.id });
  yield* Effect.forEach(accounts, ({ id }) => audit({ _tag: "EmailChanged", email: to }, id));
  // Where somebody else has the new address already, the contact keeps the old one.
  const isFree = sql`not exists (select from ${contacts} other where other.customer_id = ${contacts.customerId} and other.email = ${to})`;
  yield* writer
    .update(contacts)
    .set({ email: to })
    .where(and(eq(contacts.userId, userId), eq(contacts.email, from), isFree));
});

/** Gives someone another address to sign in with. Nobody has shown yet that it is theirs. */
export const moveUser = Effect.fn("Credentials.moveUser")(function* (id: UserId, to: Email) {
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id };
  const { email: from, passwordHash } = yield* Logins.byPerson(person);
  if (from === to) return;
  yield* writer.update(users).set({ email: to, verifiedAt: null }).where(eq(users.id, id));
  yield* moveAlong(id, from, to);
  yield* moved(person, from, to);
  // Whoever has chosen no password yet needs a link that still works.
  if (Predicate.isNull(passwordHash)) yield* invite(person);
  else yield* sendVerification(person);
});

/** Changes one's own address. */
export const changeEmail = Effect.fn("Credentials.changeEmail")(function* (id: UserId, email: Email) {
  yield* MailDomains.admit(email);
  yield* operation(moveUser(id, email));
});

/**
 * Lets an administrator back in who can reach neither the mailbox nor what
 * they show besides the password. Only whoever runs wsctl can do that. Answers a link with which
 * they choose a password.
 */
export const recover = Effect.fn("Credentials.recover")(function* (email: Email) {
  const { person } = yield* Effect.flatMap(
    Logins.byEmail("staff", email),
    Option.match({ onNone: () => new NotFound(), onSome: Effect.succeed }),
  );
  yield* SecondSteps.removeAll(person);
  return yield* makeLink(person, "reset", Duration.hours(1));
});
