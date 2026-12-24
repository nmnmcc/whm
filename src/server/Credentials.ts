/**
 * With what people come in, and what they change about that: their password,
 * their address, and the links that are sent to them.
 */
import { and, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { DateTime, Duration, Effect, Option, Predicate, Redacted } from "effect";

import { NotFound } from "#domain/Errors";
import type { ContactId, UserId } from "#domain/Ids";
import type { SecondStepsRemoval } from "#domain/LettingIn";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Actor, system } from "./Actor.ts";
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
import { audit, auditPerson, first, inquiry, Office, operation } from "./Operation.ts";
import * as PhonePins from "./PhonePins.ts";
import * as SecondSteps from "./SecondSteps.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";
import * as Site from "./Site.ts";

type UserPerson = Extract<Person, { readonly _tag: "User" }>;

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

/** Voids the links that were sent to someone, and what they have begun to sign in. */
export const voidLinks = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), inArray(tokens.purpose, ["reset", "verify"])));
  yield* SignIns.endAll(person);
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

type Purpose = "invite" | "keep" | "reset" | "verify";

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
  purpose: "keep" | "reset" | "verify",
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

type Token = typeof tokens.$inferSelect;

const isValid = (digest: Uint8Array, purpose: Token["purpose"], now: DateTime.Utc) =>
  and(eq(tokens.digest, digest), eq(tokens.purpose, purpose), gt(tokens.expiresAt, now));

/** Whose a token is. */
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

/** Whose link it is that was sent by mail, and until when it is good. */
export const linkOf = Effect.fn("Credentials.linkOf")(function* (token: Redacted.Redacted, purpose: "keep" | "reset") {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const link = yield* first(
    read
      .select()
      .from(tokens)
      .where(isValid(digest, purpose, now)),
  );
  if (link === undefined) return yield* refuse("link_expired");
  return { login: yield* holderOf(link), expiresAt: link.expiresAt };
});

/** Uses up the token of a link. Answers whose it is. */
const take = Effect.fnUntraced(function* (token: Redacted.Redacted, purpose: "keep" | "reset" | "verify") {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const taken = writer
    .delete(tokens)
    .where(isValid(digest, purpose, now))
    .returning();
  return yield* holderOf(yield* first(taken));
});

/** Uses up a link with which someone chooses a password. */
export const takeLink = (token: Redacted.Redacted) => Effect.asVoid(take(token, "reset"));

/** Notes that the address of someone is theirs. */
export const markVerified = Effect.fnUntraced(function* (id: UserId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer
    .update(users)
    .set({ verifiedAt: now })
    .where(and(eq(users.id, id), isNull(users.verifiedAt)));
  yield* GuestTickets.claim(id);
});

/**
 * Makes an address that of whoever has just chosen a password with a link or a
 * code that was sent there. Whoever signed up with it before may be somebody else, so
 * nothing else that they set up lets anybody in any more. A second step cannot
 * be taken away with a link alone. Who has one may still be somebody else, and
 * shows that the address is theirs once they are signed in.
 */
export const claim = Effect.fnUntraced(function* (login: Login) {
  const { person, verifiedAt } = login;
  if (person._tag === "Admin" || Predicate.isNotNull(verifiedAt) || Logins.isTwoStep(login)) return;
  const writer = yield* Writer;
  yield* writer.delete(identities).where(eq(identities.userId, person.id));
  yield* writer.delete(consents).where(eq(consents.userId, person.id));
  yield* markVerified(person.id);
});

/** Asks someone to show that the address is theirs. */
export const sendVerification = Effect.fn("Credentials.sendVerification")(function* (person: Person) {
  const link = yield* makeLink(person, "verify", Duration.hours(24));
  yield* mail({ _tag: "Person", person }, { _tag: "VerifyEmail", link });
});

/** Whether someone has shown that the address is theirs with which they sign in. */
export const isVerified = (id: UserId) =>
  Effect.map(Logins.byPerson({ _tag: "User", id }), ({ verifiedAt }) => Predicate.isNotNull(verifiedAt));

const requests: Limits.Limit = { limit: 5, window: "1 hour" };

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

/** For how long somebody can keep their second steps after staff were asked to take them away. */
const grace = Duration.hours(24);

/** Tells someone that their second steps end, and how they keep them. */
const endSecondSteps = Effect.fnUntraced(function* (person: UserPerson) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const until = DateTime.addDuration(now, grace);
  yield* writer.update(users).set({ secondStepsEndAt: until }).where(eq(users.id, person.id));
  const link = yield* makeLink(person, "keep", grace);
  yield* mail({ _tag: "Person", person }, { _tag: "SecondStepsEnding", until, link });
});

/** Takes them away. Whoever is signed in may not be who has asked for that, and is signed out. */
const dropSecondSteps = Effect.fnUntraced(function* (person: UserPerson) {
  yield* SecondSteps.removeAll(person);
  yield* Sessions.endAll(person);
});

const isDue = (now: DateTime.Utc) => lte(users.secondStepsEndAt, now);

/** Takes the second steps away of all whose day is over. */
export const endDue = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { now } = yield* Office;
      return yield* read.select({ id: users.id }).from(users).where(isDue(now));
    }),
  );
  const end = Effect.fnUntraced(function* (id: UserId) {
    const writer = yield* Writer;
    const { now } = yield* Office;
    const taken = yield* first(
      writer
        .update(users)
        .set({ secondStepsEndAt: null })
        .where(and(eq(users.id, id), isDue(now)))
        .returning({ id: users.id }),
    );
    // They may have kept them in the meantime.
    if (taken !== undefined) yield* dropSecondSteps({ _tag: "User", id });
  });
  yield* Effect.forEach(due, ({ id }) => operation(end(id)), { discard: true });
}).pipe(Effect.provideService(Actor, system), Effect.withSpan("Credentials.endDue"));

/** Whose second steps the link from a mail keeps, if they still can be kept. */
export const keepLink = Effect.fn("Credentials.keepLink")((token: Redacted.Redacted) =>
  linkOf(token, "keep").pipe(
    Effect.map(({ expiresAt: endsAt, login: { email } }) => ({ email, endsAt })),
    Effect.catchTag("Refused", () => Effect.succeed(null)),
  ),
);

/** Keeps them. */
export const keepByLink = Effect.fn("Credentials.keepByLink")(function* (token: Redacted.Redacted) {
  const { person } = yield* take(token, "keep");
  yield* SecondSteps.keep(person);
});

/**
 * Takes the second steps of someone away who says that they have lost them.
 * Whoever knows the PIN for the phone has seen it in the account, so that it is
 * done at once. Anybody else may only pretend to be them. It is done a day
 * later then, and they are told how to keep them until then.
 */
export const removeSecondSteps = Effect.fn("Credentials.removeSecondSteps")(function* (
  person: UserPerson,
  { pin, reason }: SecondStepsRemoval,
) {
  // That it was compared stays in the log, whether or not it is right.
  if (pin !== null && !(yield* operation(PhonePins.compare(person.id, pin)))) return yield* refuse("phone_pin_wrong");
  return yield* operation(
    Effect.gen(function* () {
      if (!Logins.isTwoStep(yield* Logins.byPerson(person))) return yield* refuse("second_step_missing");
      yield* auditPerson(person, { _tag: "SecondStepsEnding", reason });
      return yield* pin === null ? endSecondSteps(person) : dropSecondSteps(person);
    }),
  );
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
