/**
 * With what people come in, and what they change about that: their password,
 * their address, and the links that are sent to them.
 */
import { and, eq, gt, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted } from "effect";

import type { AddressProof } from "#domain/Credentials";
import { NotFound } from "#domain/Errors";
import type { ContactId, UserId } from "#domain/Ids";
import type { SecondStepsRemoval } from "#domain/LettingIn";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";
import { SignInNotice } from "#domain/Vocabulary";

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
import * as SignInLog from "./SignInLog.ts";
import * as SignIns from "./SignIns.ts";
import * as Site from "./Site.ts";

type UserPerson = Extract<Person, { readonly _tag: "User" }>;

const { consents, contacts, customers, identities, tokens, users } = tables;

/** How someone signs in. */
export const view = (person: Person) =>
  Effect.gen(function* () {
    const login = yield* Logins.byPerson(person);
    const { email, passwordSince, signInNotices: notices, totpSince } = login;
    const ways = Logins.waysIn(login);
    const [only, ...others] = ways;
    return {
      email,
      passwordSince,
      totpSince,
      mailCodes: person._tag === "User" ? Array.contains(ways, "mail") : null,
      onlyWay: only !== undefined && Array.isReadonlyArrayEmpty(others) ? only : null,
      lastUses: yield* SignInLog.lastUses(person),
      notices,
      ...(yield* SecondSteps.view(person)),
    };
  });

/**
 * Voids the links that were made for someone, and what they or others have begun to sign in as them. One into an account
 * that was used says with what somebody came in, and lets nobody in any more.
 */
export const voidLinks = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  const letsIn = or(
    inArray(tokens.purpose, ["phone", "reset", "verify"]),
    and(eq(tokens.purpose, "enter"), isNull(tokens.usedAt)),
  );
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), letsIn));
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
      // Hashing took long, and somebody else may have shown meanwhile that the address is theirs.
      yield* Logins.holdOwn(person);
      yield* NewPasswords.replace(yield* Logins.holdSame(login, "password_wrong"), passwordHash);
      yield* voidLinks(person);
      yield* Sessions.endAll(person, here);
      yield* auditPerson(person, { _tag: "PasswordChanged" });
      return yield* SecondSteps.tell(person, "password");
    }),
  );
});

/** Does without a password from now on, and signs out wherever else one is signed in, as whoever knew it may be there. */
export const removePassword = Effect.fn("Credentials.removePassword")(function* (
  person: Person,
  here: Redacted.Redacted,
) {
  const login = yield* Logins.holdOwn(person);
  if (Predicate.isNull(login.passwordHash)) return;
  yield* Logins.requireOther(login, "password");
  yield* NewPasswords.replace(login, null);
  yield* voidLinks(person);
  yield* Sessions.endAll(person, here);
  yield* auditPerson(person, { _tag: "PasswordRemoved" });
  yield* SecondSteps.tell(person, "password_removed");
});

/**
 * Says whether somebody gets in with a code from a mail. What was begun with
 * one is over then. An address that nobody has proven yet may be that of
 * somebody else, who gets the account with such a code.
 */
export const allowMailCodes = Effect.fn("Credentials.allowMailCodes")(function* (id: UserId, allowed: boolean) {
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id };
  const login = yield* Logins.holdProven(person);
  if (login.mailCodes === allowed) return;
  if (!allowed) yield* Logins.requireOther(login, "mail");
  yield* writer.update(users).set({ mailCodes: allowed }).where(eq(users.id, id));
  yield* voidLinks(person);
  yield* auditPerson(person, { _tag: allowed ? "MailCodesAllowed" : "MailCodesForbidden" });
  yield* SecondSteps.tell(person, allowed ? "mail_codes_on" : "mail_codes_off");
});

/**
 * Chooses whether somebody has mails about something. Whoever got in as
 * somebody else would have them end first, so that a mail tells of that.
 */
export const chooseNotice = Effect.fn("Credentials.chooseNotice")(function* (
  person: Person,
  notice: SignInNotice,
  isWanted: boolean,
) {
  const { signInNotices } = yield* Logins.holdProven(person);
  if (Array.contains(signInNotices, notice) === isWanted) return;
  const notices = isWanted ? [...signInNotices, notice] : Array.filter(signInNotices, (one) => one !== notice);
  yield* Logins.chooseNotices(person, notices);
  yield* auditPerson(person, { _tag: "SignInNoticesChosen", notices });
  if (!isWanted) yield* SecondSteps.tell(person, "notices");
});

type Purpose = "invite" | "keep" | "reset" | "restore" | "verify";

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
  // Staff have nothing but their passwords by mail.
  const isOfStaff = Predicate.isNotNullish(subject.adminId);
  const { href } = yield* isOfStaff ? Site.staffPasswordPage(token) : Site.tokenPage(purpose, token);
  return Redacted.make(href);
});

/**
 * Makes a link for someone, and says to which address it goes if following it
 * shows that this is theirs. It replaces the one made before.
 */
const makeLink = Effect.fnUntraced(function* (
  person: Person,
  purpose: "keep" | "reset" | "verify",
  validFor: Duration.Duration,
  email: Email | null,
) {
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), eq(tokens.purpose, purpose)));
  return yield* linkWith({ ...Logins.subjectOf(person), email }, purpose, validFor);
});

const invitations: Limits.Limit = { limit: 20, window: "1 hour" };

/** Asks someone for whom an account was made to choose a password. */
export const invite = Effect.fn("Credentials.invite")(function* (person: Person) {
  yield* Limits.allow(["invite", person.id], invitations);
  const { email: address } = yield* Logins.byPerson(person);
  const link = yield* makeLink(person, "reset", Duration.days(7), address);
  yield* mail({ _tag: "PersonAt", person, address }, { _tag: "Invitation", link });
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
  const { email: address } = yield* Logins.byPerson(person);
  const link = yield* makeLink(person, "reset", Duration.hours(1), address);
  yield* mail({ _tag: "PersonAt", person, address }, { _tag: "ResetPassword", link });
  yield* auditPerson(person, { _tag: "PasswordResetRequested" });
});

type Token = typeof tokens.$inferSelect;

const isValid = (digest: Uint8Array, purpose: Token["purpose"], now: DateTime.Utc) =>
  and(eq(tokens.digest, digest), eq(tokens.purpose, purpose), gt(tokens.expiresAt, now));

/** A link that somebody has got by mail for themselves. */
type Sent = "keep" | "reset" | "restore" | "verify";

/** Whose link it is that was sent by mail, until when it is good, and to which address or for which it was sent. */
export const linkOf = Effect.fn("Credentials.linkOf")(function* (token: Redacted.Redacted, purpose: Sent) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const link = yield* first(
    read
      .select()
      .from(tokens)
      .where(isValid(digest, purpose, now)),
  );
  const person = link === undefined ? null : Logins.subjectIn(link);
  if (link === undefined || person === null) return yield* refuse("link_expired");
  return { login: yield* Logins.byPerson(person), expiresAt: link.expiresAt, email: link.email };
});

/**
 * Uses up the token of a link. Answers the same as `linkOf`. Until the operation is over, nobody else changes with what
 * the person signs in. Whoever wants to waits for them, and then for their links, so this comes in the same order.
 */
export const take = Effect.fnUntraced(function* (token: Redacted.Redacted, purpose: Sent) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { login: before } = yield* linkOf(token, purpose);
  const login = yield* Logins.hold(before.person);
  const digest = yield* Tokens.digestOf(token);
  const link = yield* first(
    writer
      .delete(tokens)
      .where(isValid(digest, purpose, now))
      .returning(),
  );
  return link === undefined ? yield* refuse("link_expired") : { login, expiresAt: link.expiresAt, email: link.email };
});

/**
 * Notes that the address of someone is theirs, as they have just shown that
 * they read the mails there. Every way of showing that ends here. Whoever
 * signed up with the address may have been somebody else. So everybody is
 * signed out, except where it was shown by somebody who is signed in, and links
 * from before are void. Without a session nobody has shown either that they set
 * up what else is there, so nothing of that lets anybody in any more.
 */
export const prove = Effect.fn("Credentials.prove")(function* (
  person: Person,
  email: Email,
  here: Redacted.Redacted | null,
) {
  if (person._tag === "Admin") return;
  const { id } = person;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const proven = yield* first(
    writer
      .update(users)
      .set({ verifiedAt: now, ...(here === null ? { ...Logins.withoutPassword, phonePin: null } : {}) })
      .where(and(eq(users.id, id), eq(users.email, email), isNull(users.verifiedAt)))
      .returning({ id: users.id }),
  );
  if (proven === undefined) return;
  if (here === null) {
    yield* writer.delete(identities).where(eq(identities.userId, id));
    yield* writer.delete(consents).where(eq(consents.userId, id));
  }
  yield* GuestTickets.claim(id);
  yield* voidLinks(person);
  yield* Sessions.endAll(person, here ?? undefined);
});

/** Asks someone to show that an address is theirs: that with which they sign in, or another with which they want to. */
export const sendVerification = Effect.fn("Credentials.sendVerification")(function* (person: Person, address: Email) {
  const link = yield* makeLink(person, "verify", Duration.hours(24), address);
  yield* mail({ _tag: "PersonAt", person, address }, { _tag: "VerifyEmail", link });
});

/** Whether someone has shown that the address is theirs with which they sign in. */
export const isVerified = (id: UserId) =>
  Effect.map(Logins.byPerson({ _tag: "User", id }), ({ verifiedAt }) => Predicate.isNotNull(verifiedAt));

/** Sends someone another link to verify the address. */
export const requestVerification = Effect.fn("Credentials.requestVerification")(function* (person: Person) {
  const { email, verifiedAt } = yield* Logins.byPerson(person);
  if (Predicate.isNotNull(verifiedAt)) return;
  yield* Limits.allowShared("verify", email, person.id, Limits.mailsToAddress);
  yield* sendVerification(person, email);
});

/** Each time with another address, somebody could write to many strangers. */
const changes: Limits.Limit = { limit: 5, window: "1 hour" };

/** Asks for another address to sign in with. The one of now stays until the link was followed that goes there. */
export const changeEmail = Effect.fn("Credentials.changeEmail")(function* (id: UserId, email: Email) {
  const person: Person = { _tag: "User", id };
  const { email: current } = yield* inquiry(Logins.byPerson(person));
  if (email === current) return yield* operation(requestVerification(person));
  yield* Limits.allow(["change email", id], changes);
  yield* Limits.allowShared("verify", email, id, Limits.mailsToAddress);
  yield* MailDomains.admit(email);
  return yield* operation(
    Effect.andThen(sendVerification(person, email), auditPerson(person, { _tag: "EmailChangeRequested", email })),
  );
});

/** For how long a change of an address can be taken back by whoever reads the mails at the one before. */
const regret = Duration.days(7);

/** What a link does that was sent to an address, for whoever is signed in and has asked for it. */
export const verificationLink = Effect.fn("Credentials.verificationLink")(
  function* (id: UserId, token: Redacted.Redacted) {
    const { read } = yield* Database;
    const { now } = yield* Office;
    const { email: to, login } = yield* linkOf(token, "verify");
    if (login.person.id !== id || Predicate.isNull(to)) return null;
    const accounts = yield* read
      .selectDistinct({ email: customers.email })
      .from(customers)
      .where(and(eq(customers.ownerId, id), ne(customers.status, "closed")))
      .orderBy(customers.email);
    const { email: from, verifiedAt } = login;
    const proof: AddressProof = {
      from,
      to,
      accounts: Array.getSomes(Array.map(accounts, ({ email }) => Option.fromNullOr(email))),
      returnableUntil: from === to || Predicate.isNull(verifiedAt) ? null : DateTime.addDuration(now, regret),
    };
    return proof;
  },
  Effect.catchTag("Refused", () => Effect.succeed(null)),
);

/** The links with which someone can take changes of their address back. */
const isReturn = (person: Person) => and(Logins.isOf(tokens, person), eq(tokens.purpose, "restore"));

/** Tells whoever reads the mails at an address that someone does not sign in with it any more. */
const tellOfMove = (person: Person, from: Email, to: Email) =>
  mail({ _tag: "PersonAt", person, address: from }, { _tag: "EmailChanged", email: to });

/** Lets someone be reached as a contact at the address with which they sign in, as before. Only the owner could change that. */
const moveContacts = Effect.fnUntraced(function* (userId: UserId, from: Email, to: Email) {
  const writer = yield* Writer;
  // Where somebody else has the new address already, the contact keeps the old one.
  const isFree = sql`not exists (select from ${contacts} other where other.customer_id = ${contacts.customerId} and other.email = ${to})`;
  yield* writer
    .update(contacts)
    .set({ email: to })
    .where(and(eq(contacts.userId, userId), eq(contacts.email, from), isFree));
});

/** Has someone sign in with another address, which they have shown to be theirs. */
const replaceEmail = Effect.fnUntraced(function* (id: UserId, { email: from, person, verifiedAt }: Login, to: Email) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer.update(users).set({ email: to, verifiedAt: now }).where(eq(users.id, id));
  yield* moveContacts(id, from, to);
  yield* voidLinks(person);
  // They may be back at an address from which they came.
  yield* writer.delete(tokens).where(and(isReturn(person), eq(tokens.email, to)));
  yield* GuestTickets.claim(id);
  yield* auditPerson(person, { _tag: "EmailChanged", email: to });
  // Whoever reads the mails at an address that was never shown to be theirs may be a stranger, who gets no way in.
  if (Predicate.isNull(verifiedAt)) return yield* tellOfMove(person, from, to);
  const link = yield* linkWith({ userId: id, email: from }, "restore", regret);
  const until = DateTime.addDuration(now, regret);
  return yield* mail({ _tag: "PersonAt", person, address: from }, { _tag: "EmailReplaced", email: to, until, link });
});

/**
 * Follows the link that was sent to an address. It shows that this address is
 * that of somebody, and the session that it is theirs: whoever reads the mails
 * there may have never signed up here, or have the address that somebody else
 * mistyped. If it is another than before, they sign in with that one from now on.
 */
export const verifyEmail = Effect.fn("Credentials.verifyEmail")(function* (
  id: UserId,
  here: Redacted.Redacted,
  token: Redacted.Redacted,
) {
  const { email: to, login } = yield* take(token, "verify");
  const { email: from, person } = login;
  if (person.id !== id || Predicate.isNull(to)) return yield* refuse("link_expired");
  return yield* from === to
    ? Effect.andThen(prove(person, to, here), auditPerson(person, { _tag: "EmailVerified" }))
    : Effect.asVoid(replaceEmail(id, login, to));
});

/** What a link takes back that was sent to the address before, if it still can. */
export const returnLink = Effect.fn("Credentials.returnLink")((token: Redacted.Redacted) =>
  linkOf(token, "restore").pipe(
    Effect.map(({ email, expiresAt: until, login }) =>
      Predicate.isNull(email) ? null : { email, current: login.email, until },
    ),
    Effect.catchTag("Refused", () => Effect.succeed(null)),
  ),
);

/**
 * Takes the change of an address back. Whoever made it may have been somebody
 * else, who then has had a week to settle in. So nobody stays signed in,
 * nobody knows the password or the PIN for the phone any more, and what lets
 * people in is gone if it was added since. What was there before stays: the
 * address alone gets nobody past a second step that it would not have before.
 */
export const restoreEmail = Effect.fn("Credentials.restoreEmail")(function* (token: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { email: to, expiresAt, login } = yield* take(token, "restore");
  const { email: from, person } = login;
  if (person._tag === "Admin" || Predicate.isNull(to)) return yield* refuse("link_expired");
  const { id } = person;
  const since = DateTime.subtractDuration(expiresAt, regret);
  yield* SecondSteps.removeSince(person, since);
  yield* writer.delete(identities).where(and(eq(identities.userId, id), gte(identities.createdAt, since)));
  yield* writer.delete(consents).where(and(eq(consents.userId, id), gte(consents.createdAt, since)));
  yield* writer
    .update(users)
    .set({
      email: to,
      verifiedAt: now,
      ...Logins.withoutPassword,
      phonePin: null,
      mailCodes: true,
      signInNotices: SignInNotice.literals,
    })
    .where(eq(users.id, id));
  yield* moveContacts(id, from, to);
  // The addresses that came after this one may be those of whoever made the change.
  yield* writer.delete(tokens).where(and(isReturn(person), gte(tokens.expiresAt, expiresAt)));
  yield* shutOut(person);
  yield* tellOfMove(person, from, to);
  yield* auditPerson(person, { _tag: "EmailRestored", email: to });
  return { person, email: to };
});

/**
 * Follows a change of someone's address by staff: links sent to the old one are
 * void, and whoever reads it learns of the change.
 */
export const moved = Effect.fn("Credentials.moved")(function* (person: Person, from: Email, to: Email) {
  const writer = yield* Writer;
  yield* voidLinks(person);
  yield* writer.delete(tokens).where(isReturn(person));
  yield* tellOfMove(person, from, to);
  yield* auditPerson(person, { _tag: "EmailChanged", email: to });
});

/** The accounts of someone, as far as they had the same address: what is wrong in one place is so in all of them. */
const moveAccounts = Effect.fnUntraced(function* (userId: UserId, from: Email, to: Email) {
  const writer = yield* Writer;
  const accounts = yield* writer
    .update(customers)
    .set({ email: to })
    .where(and(eq(customers.ownerId, userId), eq(customers.email, from)))
    .returning({ id: customers.id });
  yield* Effect.forEach(accounts, ({ id }) => audit({ _tag: "EmailChanged", email: to }, id));
});

/** Gives someone another address to sign in with, as staff do. Nobody has shown yet that it is theirs. */
export const moveUser = Effect.fn("Credentials.moveUser")(function* (id: UserId, to: Email) {
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id };
  const login = yield* Logins.byPerson(person);
  const { email: from } = login;
  if (from === to) return;
  yield* writer.update(users).set({ email: to, verifiedAt: null, mailCodes: true }).where(eq(users.id, id));
  yield* moveAccounts(id, from, to);
  yield* moveContacts(id, from, to);
  yield* moved(person, from, to);
  if (Logins.isInvited(login)) yield* invite(person);
  else yield* sendVerification(person, to);
});

/** For how long somebody can keep their second steps after staff were asked to take them away. */
const grace = Duration.hours(24);

/** Tells someone that their second steps end, and how they keep them. */
const endSecondSteps = Effect.fnUntraced(function* (person: UserPerson) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const until = DateTime.addDuration(now, grace);
  yield* writer.update(users).set({ secondStepsEndAt: until }).where(eq(users.id, person.id));
  const { email: address } = yield* Logins.byPerson(person);
  const link = yield* makeLink(person, "keep", grace, null);
  yield* mail({ _tag: "PersonAt", person, address }, { _tag: "SecondStepsEnding", until, link });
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
  const { login } = yield* take(token, "keep");
  yield* SecondSteps.keep(login.person);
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
  // That it was compared stays in the log, whether or not it is right. A code from a mail is not enough.
  if (pin !== null && (yield* operation(PhonePins.compare(person.id, pin))) !== "pin") {
    return yield* refuse("phone_pin_wrong");
  }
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
  return yield* makeLink(person, "reset", Duration.hours(1), email);
});
