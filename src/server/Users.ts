/**
 * The people who sign in on the side of customers. They exist apart from the
 * accounts: each account has one of them as its owner, and those as contacts
 * who have followed an invitation.
 */
import { and, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, type Redacted, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { InvitationAnswer, UserEdit, UserEntry, UserFilter, UserProfile, UserView } from "#domain/Users";

import { Actor, asThemselves, columns } from "./Actor.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing } from "./database/Search.ts";
import * as Erasure from "./Erasure.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { asked, audit, auditPerson, first, inquiry, known, Office, operation, withAccount } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import * as SignInLog from "./SignInLog.ts";

const { contacts, customers, tokens, users } = tables;

type Contact = Pick<typeof contacts.$inferSelect, "customerId" | "id" | "name">;
export type Values = Pick<
  typeof users.$inferInsert,
  "email" | "id" | "language" | "name" | "passwordHash" | "verifiedAt"
>;

/** Takes note of someone who will sign in. */
export const add = Effect.fn("Users.add")(function* (values: Values) {
  const writer = yield* Writer;
  const { now: createdAt } = yield* Office;
  const passwordSince = Predicate.isNullish(values.passwordHash) ? null : createdAt;
  const { id } = yield* known(
    first(
      writer
        .insert(users)
        .values({ ...values, passwordSince, createdAt })
        .returning({ id: users.id }),
    ),
  );
  return { _tag: "User", id } as const;
});

/** Changes what people say about themselves. */
export const changeProfile = Effect.fn("Users.changeProfile")(function* (id: UserId, profile: UserProfile) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(users).set(profile).where(eq(users.id, id)).returning({ id: users.id })));
  yield* auditPerson({ _tag: "User", id }, { _tag: "ProfileChanged" });
});

const invitationWith = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const digest = yield* Tokens.digestOf(token);
  return yield* first(
    read
      .select({ contact: contacts, customer: customers })
      .from(tokens)
      .innerJoin(contacts, eq(contacts.id, tokens.contactId))
      .innerJoin(customers, and(eq(customers.id, contacts.customerId), ne(customers.status, "closed")))
      .where(and(eq(tokens.digest, digest), eq(tokens.purpose, "invite"), gt(tokens.expiresAt, now))),
  );
});

/** An invitation that can be followed. */
const validInvitation = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const found = yield* invitationWith(token);
  return found === undefined ? yield* refuse("link_expired") : found;
});

/** What someone is invited to, for whoever has the link, or nothing if it does not work any more. */
export const invitation = Effect.fn("Users.invitation")(function* (token: Redacted.Redacted) {
  const found = yield* invitationWith(token);
  if (found === undefined) return null;
  const { contact, customer } = found;
  return { account: customer.name, company: customer.company, ...Struct.pick(contact, ["email", "language", "name"]) };
});

/** What people say of themselves, for a contact of whom nobody else has said it. */
export const introduced = Effect.fnUntraced(function* (id: UserId) {
  const { read } = yield* Database;
  return yield* known(read.query.users.findFirst({ where: { id }, columns: { name: true, language: true } }));
});

/** Lets someone into the account that they were invited to. The link does not work again. */
const join = Effect.fnUntraced(function* (id: UserId, { customerId, id: contactId, name }: Contact) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const own = Predicate.isNull(name) ? yield* introduced(id) : {};
  yield* withAccount(customerId)(
    Effect.gen(function* () {
      // Of two who follow the link at the same time, only one finds the contact still without a person.
      const joined = yield* writer
        .update(contacts)
        .set({ ...own, userId: id, joinedAt: now })
        .where(and(eq(contacts.id, contactId), isNotNull(contacts.rights), isNull(contacts.userId)))
        .returning({ id: contacts.id });
      if (Array.isReadonlyArrayEmpty(joined)) return yield* refuse("link_expired");
      yield* Credentials.withdrawInvitation(contactId);
      return yield* auditPerson({ _tag: "User", id }, { _tag: "AccountJoined" }, customerId);
    }),
  );
  return customerId;
});

/**
 * Follows an invitation as someone who is signed in, and goes on in that account. If it went to the address with which
 * they sign in, that shows that it is theirs. If not, they must have shown it before: the account would let in whoever
 * reads the mails there.
 */
export const accept = Effect.fn("Users.accept")(function* (
  id: UserId,
  session: Redacted.Redacted,
  invited: Redacted.Redacted,
) {
  const { contact } = yield* validInvitation(invited);
  const person = { _tag: "User", id } as const;
  yield* Credentials.prove(person, contact.email, session);
  yield* Logins.holdProven(person);
  const customerId = yield* join(id, contact);
  const { needsSecondStep } = yield* Sessions.membershipOf(id, customerId);
  // An account that demands a second step waits until they have set one up.
  if (!needsSecondStep) yield* Sessions.choose(id, session, customerId);
});

const answers: Limits.Limit = { limit: 20, window: "1 hour" };

/**
 * Follows an invitation as someone who has not signed in here before. Answers
 * the token of the session. They have shown that the address is theirs to which
 * the invitation went, and sign in with that.
 */
export const answer = Effect.fn("Users.answer")(function* ({ password, token, ...profile }: InvitationAnswer) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["invitation", Limits.visitorOf(ip)], answers);
  // Strangers do not make wsctl hash passwords without a link.
  yield* inquiry(validInvitation(token));
  const passwordHash = yield* NewPasswords.hash(password, Option.none());
  return yield* operation(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const { contact } = yield* validInvitation(token);
      const person = yield* add({ ...profile, email: contact.email, passwordHash, verifiedAt: now });
      yield* join(person.id, contact).pipe(asThemselves(person, ip));
      return yield* Sessions.begin(person, ["mail"]);
    }),
  );
});

/** Goes out of an account that belongs to somebody else. Its owner can invite them again. */
export const leave = Effect.fn("Users.leave")(function* (id: UserId, customerId: CustomerId) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .delete(contacts)
        .where(and(eq(contacts.customerId, customerId), eq(contacts.userId, id)))
        .returning({ id: contacts.id }),
    ),
  );
  yield* auditPerson({ _tag: "User", id }, { _tag: "AccountLeft" }, customerId);
});

/** Forgets someone who is in no account, not even in one that is closed. */
export const remove = Effect.fn("Users.remove")(function* (id: UserId) {
  const writer = yield* Writer;
  yield* asked(first(writer.select({ id: users.id }).from(users).where(eq(users.id, id))));
  yield* Erasure.forgetUsers([id]);
  // The log keeps that someone was deleted, and not who it was.
  yield* audit({ _tag: "RecordDeleted", record: "user", name: id });
});

/** How long someone is kept who is in no account any more, or has not come into one yet. */
const kept = Duration.days(90);

/** Forgets those who have been in no account for long. */
export const removeIdle = Effect.gen(function* () {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const before = DateTime.subtractDuration(now, kept);
  const idle = yield* writer
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        sql`coalesce(${users.lastLoginAt}, ${users.createdAt}) < ${sql.param(before, users.createdAt)}`,
        sql`not exists (select from ${customers} where ${customers.ownerId} = ${users.id})`,
        sql`not exists (select from ${contacts} where ${contacts.userId} = ${users.id})`,
      ),
    );
  yield* Erasure.forgetUsers(Array.map(idle, Struct.get("id")));
}).pipe(Effect.withSpan("Users.removeIdle"));

/** What tells whether someone shows more than the password. */
const devices = { passkeys: { columns: { id: true } } } as const;

const shown = ({
  passkeys,
  totpSecret,
  verifiedAt,
  ...user
}: typeof users.$inferSelect & { readonly passkeys: ReadonlyArray<unknown> }): UserEntry => ({
  ...Struct.pick(user, ["createdAt", "email", "id", "language", "lastLoginAt", "lastLoginIp", "name"]),
  isVerified: Predicate.isNotNull(verifiedAt),
  isTwoStep: Logins.isTwoStep({ passkeys, totpSecret }),
});

/** The people that match, the newest first. */
export const list = Effect.fn("Users.list")(function* ({ before, search = "" }: UserFilter) {
  const { read } = yield* Database;
  const like = { ilike: containing(search) };
  const found = yield* read.query.users.findMany({
    where: { id: after(before), ...(search === "" ? {} : { OR: [{ name: like }, { email: like }] }) },
    with: devices,
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(Array.map(found, shown));
});

/** Someone, with the open accounts that they get into. */
export const view = Effect.fn("Users.view")(function* (id: UserId) {
  const { read } = yield* Database;
  const { identities, ...user } = yield* asked(
    read.query.users.findFirst({
      where: { id },
      with: {
        passkeys: { columns: { id: true, name: true, createdAt: true }, orderBy: { id: "asc" } },
        identities: { columns: {}, with: { provider: { columns: { name: true } } } },
      },
    }),
  );
  const accounts = yield* Sessions.memberships(id);
  const places = yield* read.query.contacts.findMany({
    where: { userId: id },
    columns: { customerId: true, rights: true },
  });
  const lastEntered = yield* SignInLog.lastEntries(id);
  return {
    ...shown(user),
    ...Struct.pick(user, ["passkeys", "passwordSince", "secondStepsEndAt", "totpSince"]),
    hasPhonePin: Predicate.isNotNull(user.phonePin),
    accounts: Array.map(accounts, (account) => ({
      ...account,
      rights: account.isOwner
        ? null
        : (Option.getOrUndefined(Array.findFirst(places, ({ customerId }) => customerId === account.id))?.rights ??
          null),
      lastEnteredAt: lastEntered(account.id),
    })),
    signInWith: Array.map(identities, ({ provider }) => provider.name),
  } satisfies UserView;
});

/** Changes someone as staff see them. */
export const edit = Effect.fn("Users.edit")(function* (id: UserId, { email, ...profile }: UserEdit) {
  yield* changeProfile(id, profile);
  yield* Credentials.moveUser(id, email);
});

/** Someone whom staff help with signing in. */
export const personOf = Effect.fnUntraced(function* (id: UserId) {
  const { read } = yield* Database;
  const found = yield* read.query.users.findFirst({ where: { id }, columns: { id: true } });
  return yield* Option.match(Option.fromUndefinedOr(found), {
    onNone: () => new NotFound(),
    onSome: () => Effect.succeed({ _tag: "User", id } as const),
  });
});
