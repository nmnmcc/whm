/**
 * The people who sign in on the side of customers. They exist apart from the
 * accounts: each account has one of them as its owner, and those as contacts
 * who have followed an invitation.
 */
import { and, eq, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { UserEdit, UserEntry, UserFilter, UserProfile, UserView } from "#domain/Users";

import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing } from "./database/Search.ts";
import * as Erasure from "./Erasure.ts";
import * as Logins from "./Logins.ts";
import { asked, audit, auditPerson, first, known, Office, withAccount } from "./Operation.ts";
import * as Payer from "./Payer.ts";
import * as Sessions from "./Sessions.ts";
import * as SignInLog from "./SignInLog.ts";

const { contacts, customers, users } = tables;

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

/** What people say of themselves, for a contact of whom nobody else has said it. */
export const introduced = Effect.fnUntraced(function* (id: UserId) {
  const { read } = yield* Database;
  return yield* known(read.query.users.findFirst({ where: { id }, columns: { name: true, language: true } }));
});

/** Goes out of an account that belongs to somebody else. Its owner can invite them again. */
export const leave = Effect.fn("Users.leave")(function* (id: UserId, customerId: CustomerId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const own = yield* asked(read.query.contacts.findFirst({ where: { customerId, userId: id }, columns: { id: true } }));
  yield* withAccount(customerId)(
    Effect.gen(function* () {
      yield* Payer.release(own.id);
      yield* asked(
        first(
          writer
            .delete(contacts)
            .where(and(eq(contacts.id, own.id), eq(contacts.userId, id)))
            .returning({ id: contacts.id }),
        ),
      );
    }),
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
