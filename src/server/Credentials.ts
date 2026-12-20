/**
 * How people prove who they are. Administrators and those who sign in to the
 * accounts of customers have an address, a password and, if they want, an
 * authenticator, and everything here treats them alike.
 *
 * Hashing a password takes long on purpose, so that it is never done inside
 * of a transaction. A change that depends on a password is made only if the
 * hash is still the one that was checked.
 */
import { and, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted } from "effect";

import type { Realm } from "#domain/Access";
import type { EmailChange, PasswordChange, PasswordReset, SignIn, TotpActivation } from "#domain/Credentials";
import { NotFound } from "#domain/Errors";
import type { AdminId, ContactId, UserId } from "#domain/Ids";
import { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Actor, asThemselves, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { audit, auditPerson, first, inquiry, Office, operation } from "./Operation.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Totp from "./security/Totp.ts";
import { Vault } from "./security/Vault.ts";
import * as Sessions from "./Sessions.ts";
import * as Site from "./Site.ts";

const { admins, contacts, customers, tokens, users } = tables;

/** What is known of someone who signs in. */
interface Login {
  readonly person: Person;
  readonly email: Email;
  readonly passwordHash: string | null;
  readonly totpSecret: Uint8Array | null;
  readonly verifiedAt: DateTime.Utc | null;
  /** Whether they may sign in at all. */
  readonly isOpen: boolean;
}

const secrets = { id: true, email: true, passwordHash: true, totpSecret: true } as const;

type Key<Id> = { readonly email: Email } | { readonly id: Id };

const adminBy = Effect.fnUntraced(function* (where: Key<AdminId>) {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findFirst({ where, columns: { ...secrets, disabled: true } });
  return Option.map(Option.fromUndefinedOr(found), ({ id, disabled, ...rest }): Login => ({
    ...rest,
    person: { _tag: "Admin", id },
    verifiedAt: null,
    isOpen: !disabled,
  }));
});

const userBy = Effect.fnUntraced(function* (where: Key<UserId>) {
  const { read } = yield* Database;
  const found = yield* read.query.users.findFirst({ where, columns: { ...secrets, verifiedAt: true } });
  return Option.map(Option.fromUndefinedOr(found), ({ id, ...rest }): Login => ({
    ...rest,
    person: { _tag: "User", id },
    isOpen: true,
  }));
});

/** Whoever signs in with an address. No two of one realm share one. */
const byEmail = (realm: Realm, email: Email) => (realm === "staff" ? adminBy({ email }) : userBy({ email }));

const byPerson = (person: Person) =>
  Effect.flatMap(
    Person.match(person, { Admin: ({ id }) => adminBy({ id }), User: ({ id }) => userBy({ id }) }),
    Option.match({ onNone: () => new NotFound(), onSome: Effect.succeed }),
  );

/** How someone signs in. */
export const view = (person: Person) =>
  Effect.map(byPerson(person), ({ email, totpSecret }) => ({ email, hasTotp: Predicate.isNotNull(totpSecret) }));

const realmOf = ({ _tag }: Person): Realm => (_tag === "Admin" ? "staff" : "customer");

interface Change {
  readonly passwordHash?: string | undefined;
  readonly totpSecret?: Uint8Array | null | undefined;
}

/** Changes how someone signs in, unless their password has changed since it was checked. Answers whether it did. */
const change = Effect.fnUntraced(function* ({ passwordHash, person }: Login, values: Change) {
  const writer = yield* Writer;
  const isSame = (column: typeof admins.passwordHash | typeof users.passwordHash) =>
    Predicate.isNull(passwordHash) ? isNull(column) : eq(column, passwordHash);
  const changed = yield* Person.match(person, {
    Admin: ({ id }) =>
      Effect.map(
        writer
          .update(admins)
          .set(values)
          .where(and(eq(admins.id, id), isSame(admins.passwordHash)))
          .returning({ id: admins.id }),
        Array.length,
      ),
    User: ({ id }) =>
      Effect.map(
        writer
          .update(users)
          .set(values)
          .where(and(eq(users.id, id), isSame(users.passwordHash)))
          .returning({ id: users.id }),
        Array.length,
      ),
  });
  return changed > 0;
});

const subjectOf = Person.match({
  Admin: ({ id }): Partial<typeof tokens.$inferInsert> => ({ adminId: id }),
  User: ({ id }): Partial<typeof tokens.$inferInsert> => ({ userId: id }),
});

const isFor = Person.match({
  Admin: ({ id }) => eq(tokens.adminId, id),
  User: ({ id }) => eq(tokens.userId, id),
});

const guesses: Limits.Limit = { limit: 10, window: "15 minutes" };
/** Whoever guesses codes knows the password already. */
const guessesOfCodes: Limits.Limit = { limit: 10, window: "1 hour" };
const requests: Limits.Limit = { limit: 5, window: "1 hour" };
/** Many people may share the address of an office or a mobile network. */
const visits: Limits.Limit = { limit: 100, window: "15 minutes" };

/** Takes a code out of use, so that nobody who saw it can use it again. */
const burn = Effect.fnUntraced(function* (person: Person, code: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  // It is remembered for longer than it is valid.
  const expiresAt = DateTime.add(now, { minutes: 3 });
  const burned = yield* writer
    .insert(tokens)
    .values({
      ...subjectOf(person),
      digest: yield* Tokens.digestOf(Redacted.make(`${person.id} ${Redacted.value(code)}`)),
      purpose: "totp",
      expiresAt,
    })
    .onConflictDoUpdate({ target: tokens.digest, set: { expiresAt }, setWhere: lt(tokens.expiresAt, now) })
    .returning();
  return Array.isReadonlyArrayEmpty(burned) ? yield* refuse("totp_wrong") : undefined;
});

/** Checks the code of an authenticator, if the person has one. */
const checkCode = Effect.fnUntraced(function* ({ person, totpSecret }: Login, code: Redacted.Redacted | null) {
  if (Predicate.isNull(totpSecret)) return undefined;
  if (Predicate.isNull(code)) return yield* refuse("totp_required");
  yield* Limits.allow(["code", person.id], guessesOfCodes);
  const vault = yield* Vault;
  const isRight = yield* Totp.isValid(yield* vault.open("totp", totpSecret), code);
  if (!isRight) yield* operation(auditPerson(person, { _tag: "SignInFailed" }));
  return isRight ? undefined : yield* refuse("totp_wrong");
});

/**
 * Signs someone in who knows the password, and the code if there is an
 * authenticator. Answers the token of the session. Neither the answer nor the
 * time it takes tells whether an address belongs to an account.
 */
export const signIn = Effect.fn("Credentials.signIn")(function* (realm: Realm, { email, password, code }: SignIn) {
  const passwords = yield* Passwords;
  const { ip } = columns(yield* Actor);
  const visitor = Limits.visitorOf(ip);
  yield* Limits.allow(["sign-in", visitor], visits);
  yield* Limits.allow(["sign-in", visitor, realm, email], guesses);
  const found = yield* inquiry(byEmail(realm, email));
  const isRight = yield* passwords.verify(
    password,
    Option.flatMap(found, ({ passwordHash }) => Option.fromNullOr(passwordHash)),
  );
  if (Option.isNone(found)) return yield* refuse("credentials_wrong");
  const login = found.value;
  const { person } = login;
  const attempt = Effect.gen(function* () {
    if (!isRight) {
      yield* operation(auditPerson(person, { _tag: "SignInFailed" }));
      return yield* refuse("credentials_wrong");
    }
    if (!login.isOpen) return yield* refuse("account_closed");
    yield* checkCode(login, code);
    const isOutdated = Predicate.isNotNull(login.passwordHash) && (yield* passwords.isOutdated(login.passwordHash));
    const passwordHash = isOutdated ? yield* passwords.hash(password) : (login.passwordHash ?? undefined);
    return yield* operation(
      Effect.gen(function* () {
        if (Predicate.isNotNull(login.totpSecret) && Predicate.isNotNull(code)) yield* burn(person, code);
        if (!(yield* change(login, { passwordHash }))) return yield* refuse("credentials_wrong");
        return yield* Sessions.begin(person);
      }),
    );
  });
  return yield* attempt.pipe(asThemselves(person, ip));
});

/** Has someone who is signed in show that they are not just passing by an unattended screen. */
export const confirm = Effect.fn("Credentials.confirm")(function* (person: Person, password: Redacted.Redacted) {
  const passwords = yield* Passwords;
  yield* Limits.allow(["password", person.id], guesses);
  const login = yield* inquiry(byPerson(person));
  if (yield* passwords.verify(password, Option.fromNullOr(login.passwordHash))) return login;
  return yield* refuse("password_wrong");
});

/** Voids the links that were sent to someone. */
const voidLinks = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(isFor(person), inArray(tokens.purpose, ["reset", "verify"])));
});

/** Shuts someone out: ends their sessions and voids the links that would let them in again. */
export const shutOut = Effect.fn("Credentials.shutOut")(function* (person: Person) {
  yield* Sessions.endAll(person);
  yield* voidLinks(person);
});

/** Changes one's own password, and signs out wherever else one is signed in. */
export const changePassword = Effect.fn("Credentials.changePassword")(function* (
  person: Person,
  { current, next }: PasswordChange,
  here: Redacted.Redacted,
) {
  const passwords = yield* Passwords;
  const login = yield* confirm(person, current);
  const passwordHash = yield* passwords.hash(next);
  return yield* operation(
    Effect.gen(function* () {
      if (!(yield* change(login, { passwordHash }))) return yield* refuse("password_wrong");
      yield* voidLinks(person);
      yield* Sessions.endAll(person, here);
      return yield* auditPerson(person, { _tag: "PasswordChanged" });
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
  return (yield* Site.tokenPage(purpose, token)).href;
});

/** Makes a link for someone. It replaces the one made before. */
const makeLink = Effect.fnUntraced(function* (
  person: Person,
  purpose: "reset" | "verify",
  validFor: Duration.Duration,
) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(isFor(person), eq(tokens.purpose, purpose)));
  return yield* linkWith(subjectOf(person), purpose, validFor);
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
  yield* Limits.allow(["reset", Limits.visitorOf(ip)], visits);
  yield* Limits.allow(["reset", realm, email], requests);
  yield* operation(
    Effect.gen(function* () {
      const found = yield* byEmail(realm, email);
      if (Option.isSome(found) && found.value.isOpen) yield* sendReset(found.value.person);
    }),
  );
});

type Token = typeof tokens.$inferSelect;

const isValid = (digest: Uint8Array, purpose: Token["purpose"], now: DateTime.Utc) =>
  and(eq(tokens.digest, digest), eq(tokens.purpose, purpose), gt(tokens.expiresAt, now));

/** Uses up the token of a link. Answers whose it is. */
const take = Effect.fnUntraced(function* (token: Redacted.Redacted, purpose: "reset" | "verify") {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const taken = yield* first(
    writer
      .delete(tokens)
      .where(isValid(digest, purpose, now))
      .returning(),
  );
  const found =
    taken === undefined
      ? Option.none()
      : Predicate.isNotNull(taken.adminId)
        ? yield* adminBy({ id: taken.adminId })
        : Predicate.isNotNull(taken.userId)
          ? yield* userBy({ id: taken.userId })
          : Option.none();
  return yield* Option.match(found, { onNone: () => refuse("link_expired"), onSome: Effect.succeed });
});

const markVerified = Effect.fnUntraced(function* (person: Person) {
  if (person._tag === "Admin") return;
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer
    .update(users)
    .set({ verifiedAt: now })
    .where(and(eq(users.id, person.id), isNull(users.verifiedAt)));
});

/** Sets the password of whoever got the link. Answers where they can sign in with it. */
export const resetPassword = Effect.fn("Credentials.resetPassword")(function* ({ password, token }: PasswordReset) {
  const passwords = yield* Passwords;
  const { read } = yield* Database;
  const { ip } = columns(yield* Actor);
  const digest = yield* Tokens.digestOf(token);
  // Strangers do not make whm hash passwords without a link.
  const isKnown = yield* inquiry(Office.use(({ now }) => read.$count(tokens, isValid(digest, "reset", now))));
  if (isKnown === 0) return yield* refuse("link_expired");
  const passwordHash = yield* passwords.hash(password);
  return yield* operation(
    Effect.gen(function* () {
      const login = yield* take(token, "reset");
      const { person } = login;
      if (!(yield* change(login, { passwordHash }))) return yield* refuse("link_expired");
      // The link has reached the mailbox.
      yield* markVerified(person);
      yield* shutOut(person);
      yield* auditPerson(person, { _tag: "PasswordChanged" }).pipe(asThemselves(person, ip));
      return realmOf(person);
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
  Effect.map(byPerson({ _tag: "User", id }), ({ verifiedAt }) => Predicate.isNotNull(verifiedAt));

/** Sends someone another link to verify the address. */
export const requestVerification = Effect.fn("Credentials.requestVerification")(function* (person: Person) {
  const { verifiedAt } = yield* byPerson(person);
  if (Predicate.isNotNull(verifiedAt)) return;
  yield* Limits.allow(["verify", person.id], requests);
  yield* sendVerification(person);
});

/** Notes that an address is theirs who followed the link sent there. */
export const verifyEmail = Effect.fn("Credentials.verifyEmail")(function* (token: Redacted.Redacted) {
  const { ip } = columns(yield* Actor);
  const { person } = yield* take(token, "verify");
  yield* markVerified(person);
  yield* auditPerson(person, { _tag: "EmailVerified" }).pipe(asThemselves(person, ip));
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
  const { settings } = yield* Office;
  const person: Person = { _tag: "User", id };
  const { email: from, passwordHash } = yield* byPerson(person);
  if (from === to) return;
  yield* writer.update(users).set({ email: to, verifiedAt: null }).where(eq(users.id, id));
  yield* moveAlong(id, from, to);
  yield* moved(person, from, to);
  // Whoever has chosen no password yet needs a link that still works.
  if (Predicate.isNull(passwordHash)) yield* invite(person);
  else if (settings.verifyEmail) yield* sendVerification(person);
});

/** Changes one's own address. */
export const changeEmail = Effect.fn("Credentials.changeEmail")(function* (
  id: UserId,
  { email, password }: EmailChange,
) {
  yield* confirm({ _tag: "User", id }, password);
  yield* operation(moveUser(id, email));
});

/** A new secret for an authenticator. It counts once a code has shown that it arrived there. */
export const proposeTotp = Effect.fn("Credentials.proposeTotp")(function* (person: Person) {
  const { email } = yield* byPerson(person);
  const { settings } = yield* Office;
  const secret = yield* Totp.makeSecret;
  return { secret, uri: Redacted.make(Totp.uri(secret, settings.companyName, email)) };
});

export const enableTotp = Effect.fn("Credentials.enableTotp")(function* (
  person: Person,
  { code, password, secret }: TotpActivation,
) {
  const vault = yield* Vault;
  const login = yield* confirm(person, password);
  if (Predicate.isNotNull(login.totpSecret)) return yield* refuse("totp_already_on");
  if (!(yield* Totp.isValid(secret, code))) return yield* refuse("totp_wrong");
  const totpSecret = yield* vault.seal("totp", secret);
  return yield* operation(
    Effect.gen(function* () {
      yield* burn(person, code);
      if (!(yield* change(login, { totpSecret }))) return yield* refuse("password_wrong");
      return yield* auditPerson(person, { _tag: "TotpEnabled" });
    }),
  );
});

/** Does without the authenticator of someone, such as one who has lost it. */
export const removeTotp = Effect.fn("Credentials.removeTotp")(function* (person: Person) {
  yield* change(yield* byPerson(person), { totpSecret: null });
  yield* auditPerson(person, { _tag: "TotpDisabled" });
});

export const disableTotp = Effect.fn("Credentials.disableTotp")(function* (
  person: Person,
  password: Redacted.Redacted,
) {
  yield* confirm(person, password);
  yield* operation(removeTotp(person));
});

/**
 * Lets an administrator back in who can reach neither the mailbox nor the
 * authenticator. Only whoever runs whm can do that. Answers a link with which
 * they choose a password.
 */
export const recover = Effect.fn("Credentials.recover")(function* (email: Email) {
  const { person } = yield* Effect.flatMap(
    byEmail("staff", email),
    Option.match({ onNone: () => new NotFound(), onSome: Effect.succeed }),
  );
  yield* removeTotp(person);
  return yield* makeLink(person, "reset", Duration.hours(1));
});
