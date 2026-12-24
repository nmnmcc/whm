/**
 * Who is signed in. A session is known by a random token, which the browser
 * keeps in a cookie and of which only the digest is stored. It ends by itself
 * when it has not been used for a while, and after some time in any case. The
 * operator says how long that is.
 *
 * A session of a person says which account they have chosen, and nothing about
 * what they may do there. That is looked up each time, so that whoever is let
 * out of an account is out at once.
 *
 * An administrator who acts for a customer has a session of that customer
 * besides their own. It names the administrator, and so does the log.
 */
import { and, asc, desc, eq, getTableColumns, gt, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted, Struct } from "effect";
import { Base64 } from "effect/encoding";

import { type CustomerSession, Realm, type StaffSession, type UserSession } from "#domain/Access";
import type { CustomerId, PortraitId, SessionId, UserId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import { Person } from "#domain/Person";
import type { SessionView } from "#domain/Sessions";
import type { Settings } from "#domain/Settings";
import type { Membership } from "#domain/Users";
import { ContactPermission } from "#domain/Vocabulary";

import { Actor, asThemselves, columns } from "./Actor.ts";
import { Arrival, hasSeen } from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import { Account, asked, auditAccount, auditPerson, first, Office, office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as SignIns from "./SignIns.ts";

const { admins, apiKeys, contacts, customers, passkeys, portraits, projects, roles, sessions, users } = tables;

type Session = typeof sessions.$inferSelect;
type Seat = Pick<typeof sessions.$inferInsert, "adminId" | "customerId" | "keyId" | "userId">;

/** For how long it is not written down that a session is still used. */
const untold = Duration.minutes(5);

/** Whoever asked for something since then is taken to be still there. */
export const lately = Effect.map(DateTime.now, DateTime.subtractDuration(Duration.minutes(15)));

type Lifetimes = Pick<Settings, "customerIdleHours" | "customerSessionDays" | "staffIdleMinutes" | "staffSessionHours">;

/** How long a session lasts without being used, and at all. */
export const lifetimeOf = (realm: Realm, settings: Lifetimes) =>
  realm === "staff"
    ? { unused: Duration.minutes(settings.staffIdleMinutes), total: Duration.hours(settings.staffSessionHours) }
    : { unused: Duration.hours(settings.customerIdleHours), total: Duration.days(settings.customerSessionDays) };

const realmOf = ({ adminId }: Seat): Realm => (Predicate.isNullish(adminId) ? "customer" : "staff");

/** When a session ends if it is not used after a moment. */
const endOf = (realm: Realm, settings: Lifetimes, createdAt: DateTime.Utc, seenAt: DateTime.Utc) => {
  const { total, unused } = lifetimeOf(realm, settings);
  return DateTime.min(DateTime.addDuration(seenAt, unused), DateTime.addDuration(createdAt, total));
};

/** Whether a session has not come to its end. One that a program began has none after that of the key. */
const lasts = (now: DateTime.Utc) =>
  and(
    gt(sessions.expiresAt, now),
    sql`not exists (select from ${apiKeys} where ${and(eq(apiKeys.id, sessions.keyId), lte(apiKeys.expiresAt, now))})`,
  );

/** What somebody has shown who gets a session: all that is asked for, all but the second step, or nothing but a link. */
type Shown = "all" | "first" | "link";

const start = Effect.fnUntraced(function* (seat: Seat, shown: Shown) {
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const how = { confirmedAt: shown === "all" ? now : null, isByLink: shown === "link" };
  const { ip } = columns(yield* Actor);
  const { device } = yield* Arrival;
  const { digest, token } = yield* Tokens.make;
  const expiresAt = endOf(realmOf(seat), settings, now, now);
  yield* writer
    .insert(sessions)
    .values({ ...seat, ...how, digest, ip, device, createdAt: now, seenAt: now, expiresAt });
  return token;
});

/** The open accounts that someone gets into: their own, and those in which they are a contact. */
const isIn = (userId: UserId | typeof users.id): SQL | undefined =>
  and(
    ne(customers.status, "closed"),
    or(
      eq(customers.ownerId, userId),
      sql`exists (select from ${contacts} where ${contacts.customerId} = ${customers.id} and ${contacts.userId} = ${userId})`,
    ),
  );

/** The accounts that someone can choose from, in the order of their names. */
export const memberships = Effect.fn("Sessions.memberships")(function* (userId: UserId) {
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: customers.id, name: customers.name, company: customers.company, ownerId: customers.ownerId })
    .from(customers)
    .where(isIn(userId))
    .orderBy(asc(customers.name), asc(customers.id));
  return Array.map(found, ({ ownerId, ...account }): Membership => ({ ...account, isOwner: ownerId === userId }));
});

/** Notes that someone comes into an account. */
const come = Effect.fnUntraced(function* (userId: UserId, customerId: CustomerId) {
  const writer = yield* Writer;
  const { now: lastLoginAt } = yield* Office;
  yield* writer.update(customers).set({ lastLoginAt }).where(eq(customers.id, customerId));
  yield* writer
    .update(contacts)
    .set({ lastLoginAt })
    .where(and(eq(contacts.customerId, customerId), eq(contacts.userId, userId)));
});

/**
 * Tells somebody that they, or somebody in their place, signed in with a
 * browser that they have not used before. The first time is no news.
 */
const tellIfNew = Effect.fnUntraced(function* (person: Person, lastLoginAt: DateTime.Utc | null | undefined) {
  const arriving = yield* Arrival;
  if (Predicate.isNullish(lastLoginAt) || hasSeen(arriving, person)) return;
  const { now: at } = yield* Office;
  const { ip } = columns(yield* Actor);
  yield* mail(
    { _tag: "Person", person },
    { _tag: "NewSignIn", realm: Logins.realmOf(person), at, device: arriving.device, ip },
  );
});

const signInUser = Effect.fnUntraced(function* (userId: UserId, customerId: CustomerId | null, shown: Shown) {
  const writer = yield* Writer;
  const { now: lastLoginAt } = yield* Office;
  const { ip: lastLoginIp } = columns(yield* Actor);
  const person: Person = { _tag: "User", id: userId };
  yield* writer.update(users).set({ lastLoginAt, lastLoginIp }).where(eq(users.id, userId));
  if (Predicate.isNotNull(customerId)) yield* come(userId, customerId);
  const { device } = yield* Arrival;
  yield* auditPerson(person, { _tag: "SignedIn", device }, customerId).pipe(asThemselves(person, lastLoginIp));
  return yield* start({ userId, customerId }, shown);
});

/**
 * Signs in someone who has shown who they are. Who has one account only is in
 * it at once. Answers the token of the session. Whoever was let in by a device
 * of theirs has not shown the second step, and is asked for it before they
 * change anything that matters.
 */
export const begin = Effect.fn("Sessions.begin")(function* (person: Person, shown: "all" | "first" = "all") {
  const writer = yield* Writer;
  if (person._tag === "User") {
    const before = yield* first(
      writer.select({ lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, person.id)),
    );
    yield* tellIfNew(person, before?.lastLoginAt);
    const [only, ...others] = yield* memberships(person.id);
    const isAlone = only !== undefined && Array.isReadonlyArrayEmpty(others);
    return yield* signInUser(person.id, isAlone ? only.id : null, shown);
  }
  const { now: lastLoginAt } = yield* Office;
  const { ip } = columns(yield* Actor);
  const { device } = yield* Arrival;
  const before = yield* first(
    writer.select({ lastLoginAt: admins.lastLoginAt }).from(admins).where(eq(admins.id, person.id)),
  );
  yield* tellIfNew(person, before?.lastLoginAt);
  yield* writer.update(admins).set({ lastLoginAt }).where(eq(admins.id, person.id));
  yield* auditPerson(person, { _tag: "SignedIn", device }).pipe(asThemselves(person, ip));
  return yield* start({ adminId: person.id }, shown);
});

/**
 * Lets someone into one account who has shown nothing but a link. They are in
 * that one only, and are not the person before they have shown who they are.
 */
export const beginByLink = Effect.fn("Sessions.beginByLink")((userId: UserId, customerId: CustomerId) =>
  signInUser(userId, customerId, "link"),
);

/** Goes on in one of the accounts that someone gets into. */
export const choose = Effect.fn("Sessions.choose")(function* (
  userId: UserId,
  token: Redacted.Redacted,
  customerId: CustomerId,
) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.id, customerId), isIn(userId))),
    ),
  );
  yield* writer
    .update(sessions)
    .set({ customerId })
    .where(and(eq(sessions.digest, yield* Tokens.digestOf(token)), eq(sessions.userId, userId)));
  yield* come(userId, customerId);
  yield* auditPerson({ _tag: "User", id: userId }, { _tag: "AccountEntered" }, customerId);
});

/** Lets an administrator act for the customer whose account it is. There they have shown nothing yet. */
export const act = Effect.fn("Sessions.act")(function* ({ id }: Pick<StaffSession, "id">) {
  const { customer } = yield* Account;
  // Nobody is signed in to an account that is closed.
  if (customer.status === "closed") return yield* refuse("account_closed");
  yield* auditAccount({ _tag: "ActingBegun" });
  const actor = yield* Actor;
  const keyId = actor._tag === "Admin" ? (actor.program?.keyId ?? null) : null;
  return yield* start({ adminId: id, customerId: customer.id, keyId }, "first");
});

const isOf = Person.match({
  Admin: ({ id }) => eq(sessions.adminId, id),
  User: ({ id }) => eq(sessions.userId, id),
});

/** For how long nobody is asked again who has shown who they are. */
const trusted = Duration.minutes(10);

/** Whether whoever has the token has shown lately who they are, by signing in or since then. */
export const isConfirmed = Effect.fn("Sessions.isConfirmed")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const since = DateTime.subtractDuration(yield* DateTime.now, trusted);
  const its = and(eq(sessions.digest, yield* Tokens.digestOf(token)), gt(sessions.confirmedAt, since));
  return (yield* Effect.orDie(read.$count(sessions, its))) > 0;
});

/** Who signed in with the session that has the token. An administrator who acts for a customer stays one. */
export const holderOf = Effect.fn("Sessions.holderOf")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({ adminId: sessions.adminId, userId: sessions.userId })
      .from(sessions)
      .where(and(eq(sessions.digest, yield* Tokens.digestOf(token)), lasts(now))),
  );
  return found === undefined
    ? Option.none<Person>()
    : Predicate.isNotNull(found.adminId)
      ? Option.some<Person>({ _tag: "Admin", id: found.adminId })
      : Option.map(Option.fromNullOr(found.userId), (id): Person => ({ _tag: "User", id }));
});

/** Whether whoever has the token has ever shown there all that says who they are, and was not only let in. */
export const isShown = Effect.fn("Sessions.isShown")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const its = and(eq(sessions.digest, yield* Tokens.digestOf(token)), isNotNull(sessions.confirmedAt));
  return (yield* read.$count(sessions, its)) > 0;
});

/** Where somebody has shown who they are and is still signed in, the place used last first. */
export const devicesOf = Effect.fn("Sessions.devicesOf")(function* (person: Person) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read
    .select({ device: sessions.device, seenAt: sessions.seenAt })
    .from(sessions)
    .where(and(isOf(person), isNotNull(sessions.confirmedAt), isNull(sessions.keyId), lasts(now)))
    .orderBy(desc(sessions.seenAt));
});

/** Notes that whoever has the token has shown who they are. */
export const confirm = Effect.fn("Sessions.confirm")(function* (token: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now: confirmedAt } = yield* Office;
  yield* writer
    .update(sessions)
    .set({ confirmedAt, isByLink: false })
    .where(eq(sessions.digest, yield* Tokens.digestOf(token)));
});

/** Signs someone out everywhere, except where they are now, also where they are only half in. Answers in how many places. */
export const endAll = Effect.fn("Sessions.endAll")(function* (person: Person, here?: Redacted.Redacted) {
  const writer = yield* Writer;
  yield* SignIns.endAll(person);
  const kept = here === undefined ? undefined : ne(sessions.digest, yield* Tokens.digestOf(here));
  const ended = yield* writer
    .delete(sessions)
    .where(and(isOf(person), kept))
    .returning({ id: sessions.id });
  return ended.length;
});

/** Ends a session, if there is one. Who stops being an administrator also stops acting for customers. */
const close = Effect.fnUntraced(function* (which: SQL | undefined) {
  const writer = yield* Writer;
  const ended = yield* first(writer.delete(sessions).where(which).returning());
  if (ended === undefined || Predicate.isNull(ended.adminId) || Predicate.isNotNull(ended.customerId)) return ended;
  yield* writer.delete(sessions).where(and(eq(sessions.adminId, ended.adminId), isNotNull(sessions.customerId)));
  return ended;
});

/** Signs out. */
export const end = Effect.fn("Sessions.end")(function* (token: Redacted.Redacted) {
  yield* close(eq(sessions.digest, yield* Tokens.digestOf(token)));
});

/** Everywhere that somebody is signed in, the place used last first. Whoever asks may be in one of them. */
export const list = Effect.fn("Sessions.list")(function* (person: Person, here: Redacted.Redacted | null) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(here ?? Redacted.make(""));
  const found = yield* read
    .select({
      ...Struct.pick(getTableColumns(sessions), ["createdAt", "device", "expiresAt", "id", "ip", "seenAt"]),
      account: { id: customers.id, name: customers.name },
      isHere: sql<boolean>`${eq(sessions.digest, digest)}`,
    })
    .from(sessions)
    .leftJoin(customers, eq(customers.id, sessions.customerId))
    .where(and(isOf(person), lasts(now)))
    .orderBy(desc(sessions.seenAt), desc(sessions.id));
  return found satisfies ReadonlyArray<SessionView>;
});

const noteEnds = Effect.fnUntraced(function* (person: Person, ended: number) {
  const { name } = yield* Logins.byPerson(person);
  yield* auditPerson(person, { _tag: "SessionsEnded", name, sessions: ended });
});

/** Signs somebody out in one place. */
export const endOne = Effect.fn("Sessions.endOne")(function* (person: Person, id: SessionId) {
  yield* asked(close(and(eq(sessions.id, id), isOf(person))));
  yield* noteEnds(person, 1);
});

/** Signs somebody out everywhere, except where they ask for it themselves. */
export const endOthers = Effect.fn("Sessions.endOthers")(function* (person: Person, here: Redacted.Redacted | null) {
  const ended = yield* endAll(person, here ?? undefined);
  if (ended > 0) yield* noteEnds(person, ended);
});

const after = (moment: PgColumn, duration: Duration.Duration) =>
  sql`${moment} + make_interval(secs => ${Duration.toSeconds(duration)})`;

/** Has the sessions that there are end as early as they would if they had begun under the rules as they are now. */
export const shorten = Effect.fn("Sessions.shorten")(function* (settings: Lifetimes) {
  const writer = yield* Writer;
  yield* Effect.forEach(Realm.literals, (realm) => {
    const { total, unused } = lifetimeOf(realm, settings);
    const ends = [sessions.expiresAt, after(sessions.seenAt, unused), after(sessions.createdAt, total)];
    return writer
      .update(sessions)
      .set({ expiresAt: sql`least(${sql.join(ends, sql`, `)})` })
      .where((realm === "staff" ? isNotNull : isNull)(sessions.adminId));
  });
});

/** Notes that a session is used, every few minutes and not with every request, and gives it more time. */
const prolong = Effect.fnUntraced(function* (session: Session, now: DateTime.Utc) {
  if (DateTime.isGreaterThan(DateTime.addDuration(session.seenAt, untold), now)) return;
  const { settings } = yield* office;
  const expiresAt = endOf(realmOf(session), settings, session.createdAt, now);
  const { transaction } = yield* Database;
  yield* transaction(
    Writer.use((writer) =>
      writer.update(sessions).set({ seenAt: now, expiresAt }).where(eq(sessions.digest, session.digest)),
    ),
  ).pipe(Effect.orDie);
});

/** Whether someone shows more than the password to sign in. */
const isTwoStep = {
  admin: sql<boolean>`(${admins.totpSecret} is not null or exists (select from ${passkeys} where ${passkeys.adminId} = ${admins.id}))`,
  user: sql<boolean>`(${users.totpSecret} is not null or exists (select from ${passkeys} where ${passkeys.userId} = ${users.id}))`,
};

/** What a session of an administrator shows of them, besides the permissions of their role. */
export const staffColumns = {
  id: admins.id,
  name: admins.name,
  email: admins.email,
  language: admins.language,
  timeZone: admins.timeZone,
  notices: admins.notices,
  signature: admins.signature,
  afterAnswer: admins.afterAnswer,
  queueLook: admins.queueLook,
  picture: sql<PortraitId | null>`(select ${portraits.id} from ${portraits} where ${portraits.adminId} = ${admins.id})`,
};

const findStaff = Effect.fn("Sessions.staffOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        session: sessions,
        staff: staffColumns,
        permissions: roles.permissions,
        isTwoStep: isTwoStep.admin,
      })
      .from(sessions)
      .innerJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .innerJoin(roles, eq(roles.id, admins.roleId))
      .where(and(eq(sessions.digest, digest), isNull(sessions.customerId), lasts(now))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<StaffSession>();
  yield* prolong(found.session, now);
  const { settings } = yield* office;
  return Option.some<StaffSession>({
    ...found.staff,
    permissions: found.permissions,
    needsSecondStep: settings.staffSecondStep && !found.isTwoStep,
    system: found.session.device.system,
  });
});

const findUser = Effect.fn("Sessions.userOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        session: sessions,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
          language: users.language,
          secondStepsEndAt: users.secondStepsEndAt,
          isVerified: sql<boolean>`${users.verifiedAt} is not null`,
          accounts: read.$count(customers, isIn(users.id)),
        },
        isTwoStep: isTwoStep.user,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      // Who came in by a link is in the account that it was for, and no more than that.
      .where(and(eq(sessions.digest, digest), lasts(now), eq(sessions.isByLink, false))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<UserSession>();
  yield* prolong(found.session, now);
  const { settings } = yield* office;
  return Option.some<UserSession>({
    ...found.user,
    needsSecondStep: settings.customerSecondStep && !found.isTwoStep,
  });
});

const findCustomer = Effect.fn("Sessions.customerOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        session: sessions,
        ownerId: customers.ownerId,
        projects: read.$count(projects, eq(projects.customerId, customers.id)),
        address: customers.address,
        email: customers.email,
        customer: {
          id: customers.id,
          name: customers.name,
          currency: customers.currency,
          timeZone: customers.timeZone,
          gateway: customers.gateway,
        },
        user: { id: users.id, name: users.name, language: users.language },
        isTwoStep: isTwoStep.user,
        contact: { id: contacts.id, permissions: contacts.permissions },
        staff: staffColumns,
        staffPermissions: roles.permissions,
        isTwoStepStaff: isTwoStep.admin,
      })
      .from(sessions)
      .innerJoin(customers, and(eq(customers.id, sessions.customerId), ne(customers.status, "closed")))
      .leftJoin(users, eq(users.id, sessions.userId))
      .leftJoin(contacts, and(eq(contacts.customerId, customers.id), eq(contacts.userId, sessions.userId)))
      .leftJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .leftJoin(roles, eq(roles.id, admins.roleId))
      .where(and(eq(sessions.digest, digest), lasts(now))),
  ).pipe(Effect.orDie);
  // An erased account has no address any more, and nobody gets into it.
  if (found === undefined || found.email === null) return Option.none<CustomerSession>();
  const { address, contact, customer, email, isTwoStepStaff, ownerId, session, staff, staffPermissions, user } = found;
  yield* prolong(session, now);
  const { settings } = yield* office;
  const account = {
    ...customer,
    email,
    region: address?.country ?? null,
    permissions: ContactPermission.literals,
    hasProjects: settings.projects && settings.projectsShown !== null && found.projects > 0,
  };
  // Who has to set up a second step gets into no account before.
  if (Predicate.isNotNull(staff)) {
    const { id, language, name } = staff;
    return grants(staffPermissions ?? [], "customers.act") && !(settings.staffSecondStep && !isTwoStepStaff)
      ? Option.some<CustomerSession>({ ...account, language, as: { _tag: "Staff", id, name } })
      : Option.none<CustomerSession>();
  }
  if (Predicate.isNull(user) || (settings.customerSecondStep && !found.isTwoStep))
    return Option.none<CustomerSession>();
  const { id: userId, language, name } = user;
  if (userId === ownerId) {
    return Option.some<CustomerSession>({ ...account, language, as: { _tag: "Owner", id: userId, name } });
  }
  // Only a contact with permissions has a person who comes in.
  return contact === null || contact.permissions === null
    ? Option.none()
    : Option.some<CustomerSession>({
        ...account,
        language,
        permissions: contact.permissions,
        as: { _tag: "Contact", id: contact.id, userId, name },
      });
});

const rememberedStaff = remembering<Option.Option<StaffSession>>();
const rememberedUsers = remembering<Option.Option<UserSession>>();
const rememberedCustomers = remembering<Option.Option<CustomerSession>>();

/** The administrator whose session has the token, if they are where staff may be. */
export const staffOf = Effect.fnUntraced(function* (token: Redacted.Redacted, ip: string) {
  if (!(yield* Blocks.isStaffPlace(ip))) return Option.none<StaffSession>();
  const digest = yield* Tokens.digestOf(token);
  return yield* rememberedStaff(Base64.encode(digest), findStaff(digest));
});

/** The person whose session has the token, whether or not they have chosen an account. */
export const userOf = (token: Redacted.Redacted) =>
  Effect.flatMap(Tokens.digestOf(token), (digest) => rememberedUsers(Base64.encode(digest), findUser(digest)));

/** The account in which whoever has the token works, and who that is. An administrator is where staff may be. */
export const customerOf = Effect.fnUntraced(function* (token: Redacted.Redacted, ip: string) {
  const digest = yield* Tokens.digestOf(token);
  const found = yield* rememberedCustomers(Base64.encode(digest), findCustomer(digest));
  const isAway = Option.exists(found, ({ as }) => as._tag === "Staff") && !(yield* Blocks.isStaffPlace(ip));
  return isAway ? Option.none<CustomerSession>() : found;
});
