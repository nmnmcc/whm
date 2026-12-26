/**
 * Who is signed in. A session is known by a random token, which the browser
 * keeps in a cookie and of which only the digest is stored. It ends by itself
 * when it has not been used for a while, and after some time in any case. The
 * operator says how long that is. What a page asks for by itself is no use.
 *
 * A session of a person says which account they have chosen, and nothing about
 * what they may do there. That is looked up each time, so that whoever is let
 * out of an account is out at once.
 *
 * An administrator who is in the account of a customer on an errand has a
 * session there besides their own. It names the administrator, and so does the
 * log. What there is to see and to do is that of the owner, or of the member as
 * whom they see it, and it is over when the errand is.
 */
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { Array, Context, DateTime, Duration, Effect, Option, Predicate, Redacted, Struct } from "effect";
import { Base64 } from "effect/encoding";
import type { IpNetwork } from "effect/net";

import { type CustomerSession, Realm, type StaffSession, type UserSession } from "#domain/Access";
import type { CalendarDate } from "#domain/CalendarDate";
import { permissionsAt } from "#domain/ContactRights";
import { NotFound } from "#domain/Errors";
import type { CustomerId, ErrandId, PortraitId, RoleId, SessionId, UserId } from "#domain/Ids";
import { common, grants } from "#domain/Permission";
import { Person } from "#domain/Person";
import type { SessionView } from "#domain/Sessions";
import type { Settings } from "#domain/Settings";
import type { Membership } from "#domain/Users";
import { ContactPermission, type SignInWay } from "#domain/Vocabulary";

import { Actor, asThemselves, columns } from "./Actor.ts";
import { Arrival, hasSeen } from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import * as Offered from "./Offered.ts";
import { asked, auditPerson, first, known, Office, office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as SignIns from "./SignIns.ts";

const {
  admins,
  apiKeys,
  contacts,
  customers,
  errands,
  passkeys,
  portraits,
  projects,
  roles,
  sessionAccounts,
  sessions,
  users,
} = tables;

type Session = typeof sessions.$inferSelect;
type Seat = Pick<typeof sessions.$inferInsert, "adminId" | "customerId" | "errandId" | "fromId" | "keyId" | "userId">;

/** For how long it is not written down that a session is still used. The customer reads how long an errand was. */
const untold = ({ errandId }: Pick<Session, "errandId">) => Duration.minutes(errandId === null ? 5 : 1);

/** How long ago whoever asks was there. Unless their browser tells it, they are there now. */
export const Idle = Context.Reference<Duration.Duration>("wsctl/server/Idle", { defaultValue: () => Duration.zero });

/** The account that whoever asks means. If they do not say, it is the one that they chose last. */
export const Named = Context.Reference<CustomerId | "none" | null>("wsctl/server/Named", { defaultValue: () => null });

/**
 * Whether whoever asks does so themselves. Another site can send a browser to any address, and the account that such an
 * address names is shown, but it is none that they have chosen.
 */
export const Chosen = Context.Reference<boolean>("wsctl/server/Chosen", { defaultValue: () => false });

/** Whoever did something since then is taken to be still there. */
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

const after = (moment: PgColumn, duration: Duration.Duration) =>
  sql`${moment} + make_interval(secs => ${Duration.toSeconds(duration)})`;

/** When each session ends that was last used at a moment, as the database says it for the one that it writes. */
const endAfter = (seenAt: DateTime.Utc, { total, unused }: ReturnType<typeof lifetimeOf>) =>
  sql`least(${sql.param(DateTime.addDuration(seenAt, unused), sessions.expiresAt)}, ${after(sessions.createdAt, total)})`;

/** The sessions in which administrators began their errands. */
const origins = alias(sessions, "origins");

/**
 * Whether a session has not come to its end. One that a program began has none after that of the key, and that of an
 * errand none after that in which it was begun.
 */
const lasts = (now: DateTime.Utc) =>
  and(
    gt(sessions.expiresAt, now),
    sql`not exists (select from ${apiKeys} where ${and(eq(apiKeys.id, sessions.keyId), lte(apiKeys.expiresAt, now))})`,
    sql`not exists (select from ${sessions} ${origins} where ${and(eq(origins.id, sessions.fromId), lte(origins.expiresAt, now))})`,
  );

/** Has a session come into an account, where it stays when another one is chosen. */
const enter = Effect.fnUntraced(function* (digest: Uint8Array, customerId: CustomerId) {
  const writer = yield* Writer;
  yield* writer.insert(sessionAccounts).values({ digest, customerId }).onConflictDoNothing();
});

/**
 * Begins a session for somebody who has shown some of what is asked for, or all of it. That of an errand ends at a
 * certain moment, and all others the later the longer they are used.
 */
const start = Effect.fnUntraced(function* (
  seat: Seat,
  ways: ReadonlyArray<SignInWay>,
  endsAt: DateTime.Utc | null = null,
) {
  // Whatever way led here. Staff on an errand have signed in where they may already.
  if (endsAt === null) yield* Blocks.admit(realmOf(seat) === "customer" ? "customers" : "staff");
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const isByLink = Array.contains(ways, "link");
  // An administrator who was let in has no second step any more, while a customer has still to show theirs.
  const isHalf = realmOf(seat) === "customer" && Array.contains(ways, "let_in");
  // Staff in the account of a customer have shown nothing there.
  const isWhole = Array.isReadonlyArrayNonEmpty(ways) && !isByLink && !isHalf;
  const how = { confirmedAt: isWhole ? now : null, isByLink };
  const { ip } = columns(yield* Actor);
  const { device } = yield* Arrival;
  const { digest, token } = yield* Tokens.make;
  const expiresAt = endsAt ?? endOf(realmOf(seat), settings, now, now);
  yield* writer
    .insert(sessions)
    .values({ ...seat, ...how, digest, ip, device, createdAt: now, seenAt: now, expiresAt });
  if (Predicate.isNotNullish(seat.customerId)) yield* enter(digest, seat.customerId);
  return token;
});

/** Whether someone shows more than the password to sign in. */
const isTwoStep = {
  admin: sql<boolean>`(${admins.totpSecret} is not null or exists (select from ${passkeys} where ${passkeys.adminId} = ${admins.id}))`,
  user: sql<boolean>`(${users.totpSecret} is not null or exists (select from ${passkeys} where ${passkeys.userId} = ${users.id}))`,
};

/** Whether the time is not over for which a contact of an account was let in. */
const isLetIn = (today: CalendarDate) =>
  and(eq(contacts.customerId, customers.id), sql`coalesce((${contacts.rights} ->> 'until')::date >= ${today}, true)`);

/** The place that someone has in an account to which they were let in. */
const isPlaceOf = (userId: UserId | typeof users.id | typeof sessions.userId, today: CalendarDate) =>
  and(eq(contacts.userId, userId), isLetIn(today));

/** The open accounts that someone gets into: their own, and those to which they were let in. */
const isIn = (userId: UserId | typeof users.id, today: CalendarDate): SQL | undefined =>
  and(
    ne(customers.status, "closed"),
    or(eq(customers.ownerId, userId), sql`exists (select from ${contacts} where ${isPlaceOf(userId, today)})`),
  );

/** The accounts that someone can choose from, in the order of their names. */
export const memberships = Effect.fn("Sessions.memberships")(function* (userId: UserId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read
    .select({
      account: { id: customers.id, name: customers.name, company: customers.company },
      ownerId: customers.ownerId,
      rights: contacts.rights,
      isTwoStep: isTwoStep.user,
    })
    .from(customers)
    .innerJoin(users, eq(users.id, userId))
    .leftJoin(contacts, isPlaceOf(userId, today))
    .where(isIn(userId, today))
    .orderBy(asc(customers.name), asc(customers.id));
  return Array.map(found, ({ account, ownerId, rights, ...person }): Membership => {
    const isOwner = ownerId === userId;
    return {
      ...account,
      isOwner,
      needsSecondStep: !isOwner && rights?.needsSecondStep === true && !person.isTwoStep,
    };
  });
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
const tellIfNew = Effect.fnUntraced(function* (
  person: Person,
  { knownSince, lastLoginAt }: { readonly knownSince: DateTime.Utc | null; readonly lastLoginAt: DateTime.Utc | null },
) {
  const arriving = yield* Arrival;
  if (Predicate.isNull(lastLoginAt) || hasSeen(arriving, { person, knownSince })) return;
  if (!(yield* Logins.wants(person, "new_browser"))) return;
  const { now: at } = yield* Office;
  const { ip } = columns(yield* Actor);
  yield* mail(
    { _tag: "Person", person },
    { _tag: "NewSignIn", realm: Logins.realmOf(person), at, device: arriving.device, ip },
  );
});

const signInUser = Effect.fnUntraced(function* (
  userId: UserId,
  customerId: CustomerId | null,
  ways: ReadonlyArray<SignInWay>,
) {
  const writer = yield* Writer;
  const { now: lastLoginAt } = yield* Office;
  const { ip: lastLoginIp } = columns(yield* Actor);
  const person: Person = { _tag: "User", id: userId };
  yield* writer.update(users).set({ lastLoginAt, lastLoginIp }).where(eq(users.id, userId));
  if (Predicate.isNotNull(customerId)) yield* come(userId, customerId);
  const { device } = yield* Arrival;
  yield* auditPerson(person, { _tag: "SignedIn", device, ways }, customerId).pipe(asThemselves(person, lastLoginIp));
  return yield* start({ userId, customerId }, ways);
});

/**
 * Signs in someone who has shown who they are, with what is said here. Who has
 * one account only is in it at once. Answers the token of the session. Whoever
 * was let in by a device of theirs has not shown the second step, and is asked
 * for it before they change anything that matters. So is somebody new who has
 * shown nothing, as their account was made with an order.
 */
export const begin = Effect.fn("Sessions.begin")(function* (person: Person, ways: ReadonlyArray<SignInWay>) {
  const writer = yield* Writer;
  if (person._tag === "User") {
    const before = yield* known(
      first(
        writer
          .select({ lastLoginAt: users.lastLoginAt, knownSince: users.knownSince })
          .from(users)
          .where(eq(users.id, person.id)),
      ),
    );
    yield* tellIfNew(person, before);
    const [only, ...others] = yield* memberships(person.id);
    // An account that lets them in only with a second step waits until they have one.
    const isOpen = only !== undefined && Array.isReadonlyArrayEmpty(others) && !only.needsSecondStep;
    return yield* signInUser(person.id, isOpen ? only.id : null, ways);
  }
  const { now: lastLoginAt } = yield* Office;
  const { ip } = columns(yield* Actor);
  const { device } = yield* Arrival;
  const before = yield* known(
    first(
      writer
        .select({ lastLoginAt: admins.lastLoginAt, knownSince: admins.knownSince })
        .from(admins)
        .where(eq(admins.id, person.id)),
    ),
  );
  yield* tellIfNew(person, before);
  yield* writer.update(admins).set({ lastLoginAt }).where(eq(admins.id, person.id));
  yield* auditPerson(person, { _tag: "SignedIn", device, ways }).pipe(asThemselves(person, ip));
  return yield* start({ adminId: person.id }, ways);
});

/**
 * Lets someone into one account who has shown nothing but a link. They are in
 * that one only, and are not the person before they have shown who they are.
 */
export const beginByLink = Effect.fn("Sessions.beginByLink")((userId: UserId, customerId: CustomerId) =>
  signInUser(userId, customerId, ["link"]),
);

/** How somebody gets into an account, which is not there for those who do not. */
export const membershipOf = Effect.fnUntraced(function* (userId: UserId, customerId: CustomerId) {
  const found = Array.findFirst(yield* memberships(userId), ({ id }) => id === customerId);
  return yield* Effect.mapError(Effect.fromOption(found), () => new NotFound());
});

/** Goes on in one of the accounts that someone gets into. */
export const choose = Effect.fn("Sessions.choose")(function* (
  userId: UserId,
  token: Redacted.Redacted,
  customerId: CustomerId,
) {
  const writer = yield* Writer;
  const { needsSecondStep } = yield* membershipOf(userId, customerId);
  if (needsSecondStep) return yield* refuse("second_step_missing");
  const digest = yield* Tokens.digestOf(token);
  yield* writer
    .update(sessions)
    .set({ customerId })
    .where(and(eq(sessions.digest, digest), eq(sessions.userId, userId)));
  yield* enter(digest, customerId);
  yield* come(userId, customerId);
  return yield* auditPerson({ _tag: "User", id: userId }, { _tag: "AccountEntered" }, customerId);
});

/** Notes which account somebody has opened, for the next page that they open without naming one. */
export const opened = Effect.fn("Sessions.opened")(function* (token: Redacted.Redacted, { id }: CustomerSession) {
  if ((yield* Named) !== id || !(yield* Chosen)) return;
  const digest = yield* Tokens.digestOf(token);
  const { transaction } = yield* Database;
  yield* transaction(
    Writer.use((writer) =>
      writer
        .update(sessions)
        .set({ customerId: id })
        .where(and(eq(sessions.digest, digest), ne(sessions.customerId, id))),
    ),
  ).pipe(Effect.orDie);
});

/**
 * Begins the session of an errand, for the administrator who acts. It is a part of being signed in where they began it,
 * which is `here`, and lasts no longer than that. A program has its key instead.
 */
export const beginErrand = Effect.fn("Sessions.beginErrand")(function* (
  { adminId, customerId, id: errandId }: Pick<typeof errands.$inferSelect, "adminId" | "customerId" | "id">,
  endsAt: DateTime.Utc,
  here: Redacted.Redacted,
) {
  const seat = { adminId, customerId, errandId };
  const actor = yield* Actor;
  const keyId = actor._tag === "Admin" ? (actor.program?.keyId ?? null) : null;
  if (Predicate.isNotNull(keyId)) return yield* start({ ...seat, keyId }, [], endsAt);
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  // To begin it is a use of that session, which is not noted with every request otherwise.
  const { id: fromId } = yield* asked(
    first(
      writer
        .update(sessions)
        .set({ seenAt: now, expiresAt: endAfter(now, lifetimeOf("staff", settings)) })
        .where(
          and(
            eq(sessions.digest, yield* Tokens.digestOf(here)),
            eq(sessions.adminId, adminId),
            isNull(sessions.customerId),
            lasts(now),
          ),
        )
        .returning({ id: sessions.id }),
    ),
  );
  // A browser is in one account at a time for whoever is there on an errand, so that the one before is over.
  yield* writer.delete(sessions).where(eq(sessions.fromId, fromId));
  return yield* start({ ...seat, fromId }, [], endsAt);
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

/** Who signed in with the session that has the token. An administrator on an errand stays one. */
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

/**
 * Signs someone out everywhere, except where they are now, also where they are only half in, and takes back what was
 * given to others from there. Answers in how many places.
 */
export const endAll = Effect.fn("Sessions.endAll")(function* (person: Person, here?: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now: knownSince } = yield* Office;
  yield* SignIns.endAll(person);
  // Somebody else may have been in one of the browsers, which would count as theirs otherwise.
  if (person._tag === "Admin") yield* writer.update(admins).set({ knownSince }).where(eq(admins.id, person.id));
  else yield* writer.update(users).set({ knownSince }).where(eq(users.id, person.id));
  yield* Offered.takeBack(person);
  const kept = here === undefined ? undefined : ne(sessions.digest, yield* Tokens.digestOf(here));
  const ended = yield* writer
    .delete(sessions)
    .where(and(isOf(person), kept))
    .returning({ id: sessions.id });
  return ended.length;
});

/** Ends a session, if there is one, and with it those of the errands that an administrator began there. */
const close = (which: SQL | undefined) =>
  Writer.use((writer) => first(writer.delete(sessions).where(which).returning()));

/** Notes until when an errand was, as far as is known. */
const noteErrand = Effect.fnUntraced(function* (id: ErrandId, seenAt: DateTime.Utc) {
  const writer = yield* Writer;
  yield* writer
    .update(errands)
    .set({ seenAt })
    .where(and(eq(errands.id, id), lt(errands.seenAt, seenAt)));
});

/** Signs out, which ends an errand. */
export const end = Effect.fn("Sessions.end")(function* (token: Redacted.Redacted) {
  const { now } = yield* Office;
  const ended = yield* close(eq(sessions.digest, yield* Tokens.digestOf(token)));
  if (ended !== undefined && ended.errandId !== null) yield* noteErrand(ended.errandId, now);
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

/**
 * Notes when a session was last used, every few minutes and not with every request, and gives it more time from then on,
 * unless it is that of an errand. Whatever a browser tells, that moment never goes back, and a session that is over by
 * now stays so.
 */
const prolong = Effect.fnUntraced(function* (session: Session) {
  const now = yield* DateTime.now;
  const seenAt = DateTime.subtractDuration(now, yield* Idle);
  if (DateTime.isGreaterThan(DateTime.addDuration(session.seenAt, untold(session)), seenAt)) return;
  const { settings } = yield* office;
  // Whoever is there on an errand is there as staff as well, where they began it.
  const used = Predicate.isNull(session.fromId)
    ? eq(sessions.digest, session.digest)
    : or(eq(sessions.digest, session.digest), eq(sessions.id, session.fromId));
  const later = endAfter(seenAt, lifetimeOf(realmOf(session), settings));
  const { transaction } = yield* Database;
  yield* transaction(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer
        .update(sessions)
        .set({
          seenAt,
          expiresAt: sql`case when ${sessions.errandId} is null then ${later} else ${sessions.expiresAt} end`,
        })
        .where(and(used, lt(sessions.seenAt, seenAt), lasts(now)));
      if (session.errandId !== null) yield* noteErrand(session.errandId, seenAt);
    }),
  ).pipe(Effect.orDie);
});

/** Who has a session, and the session itself. */
interface Found<A> {
  readonly session: Session;
  /** Where alone it is good, if a program began it whose key is. */
  readonly networks?: ReadonlyArray<IpNetwork.IpNetwork>;
  readonly who: A;
}

/** What a session of an administrator shows of them, besides the permissions of their role. */
export const staffColumns = {
  id: admins.id,
  name: admins.name,
  email: admins.email,
  language: admins.language,
  timeZone: admins.timeZone,
  notices: admins.notices,
  digestHour: admins.digestHour,
  signature: admins.signature,
  afterAnswer: admins.afterAnswer,
  queueLook: admins.queueLook,
  picture: sql<PortraitId | null>`(select ${portraits.id} from ${portraits} where ${portraits.adminId} = ${admins.id})`,
};

/** The role as which somebody looks. */
const looked = alias(roles, "looked");

/**
 * Has an administrator look at everything as a role does, wherever the session is used, or as they do themselves. Looking
 * is all that one does as another role, so the errand that was begun here is over then.
 */
export const lookAs = Effect.fn("Sessions.lookAs")(function* (token: Redacted.Redacted, looksAsId: RoleId | null) {
  const writer = yield* Writer;
  const here = yield* first(
    writer
      .update(sessions)
      .set({ looksAsId })
      .where(eq(sessions.digest, yield* Tokens.digestOf(token)))
      .returning({ id: sessions.id }),
  );
  if (looksAsId === null || here === undefined) return;
  yield* writer.delete(sessions).where(eq(sessions.fromId, here.id));
});

const findStaff = Effect.fn("Sessions.staffOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        session: sessions,
        staff: staffColumns,
        permissions: roles.permissions,
        looked: Struct.pick(getTableColumns(looked), ["id", "name", "permissions"]),
        isTwoStep: isTwoStep.admin,
      })
      .from(sessions)
      .innerJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .innerJoin(roles, eq(roles.id, admins.roleId))
      .leftJoin(looked, eq(looked.id, sessions.looksAsId))
      .where(and(eq(sessions.digest, digest), isNull(sessions.customerId), lasts(now))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<Found<StaffSession>>();
  const { isTwoStep: hasTwoSteps, looked: as, permissions, session, staff } = found;
  const { settings } = yield* office;
  const needsSecondStep = settings.staffSecondStep && !hasTwoSteps;
  return Option.some<Found<StaffSession>>({
    session,
    who: {
      ...staff,
      // Another role never shows more than one may see oneself.
      permissions: as === null ? permissions : common(permissions, as.permissions),
      looksAs: as === null ? null : Struct.pick(as, ["id", "name"]),
      needsSecondStep,
      system: session.device.system,
    },
  });
});

const findUser = Effect.fn("Sessions.userOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const { now, settings, today } = yield* office;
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
          accounts: read.$count(customers, isIn(users.id, today)),
        },
        isTwoStep: isTwoStep.user,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      // Who came in by a link is in the account that it was for, and no more than that.
      .where(and(eq(sessions.digest, digest), lasts(now), eq(sessions.isByLink, false))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<Found<UserSession>>();
  const { isTwoStep: hasTwoSteps, session, user } = found;
  return Option.some<Found<UserSession>>({
    session,
    who: { ...user, needsSecondStep: settings.customerSecondStep && !hasTwoSteps },
  });
});

/** As whom somebody is in an account, and what that one may do there. Only a contact with rights has a person who comes in. */
const placeOf = (
  { id: userId, name }: Pick<typeof users.$inferSelect, "id" | "name">,
  ownerId: UserId | null,
  contact: Pick<typeof contacts.$inferSelect, "grants" | "id" | "rights"> | null,
  now: DateTime.Utc,
) =>
  userId === ownerId
    ? {
        as: { _tag: "Owner", id: userId, name } as const,
        permissions: ContactPermission.literals,
        website: null,
        needsSecondStep: false,
      }
    : contact === null || contact.rights === null
      ? null
      : {
          as: { _tag: "Contact", id: contact.id, userId, name } as const,
          permissions: permissionsAt(contact, now),
          website: contact.rights.website,
          needsSecondStep: contact.rights.needsSecondStep,
        };

const findCustomer = Effect.fn("Sessions.customerOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const { now, settings, today } = yield* office;
  const named = yield* Named;
  if (named === "none") return Option.none<Found<CustomerSession>>();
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
        /** As whom somebody is there, who is somebody else on an errand. */
        user: { id: users.id, name: users.name, language: users.language },
        isTwoStep: isTwoStep.user,
        contact: { id: contacts.id, rights: contacts.rights, grants: contacts.grants },
        errand: { id: errands.id, mayChange: errands.mayChange },
        staff: staffColumns,
        staffPermissions: roles.permissions,
        isTwoStepStaff: isTwoStep.admin,
        key: { networks: apiKeys.networks, permissions: apiKeys.permissions },
      })
      .from(sessions)
      // Nobody is in an account only because they name it. They have come into it before, of which its log knows.
      .innerJoin(
        sessionAccounts,
        and(eq(sessionAccounts.digest, sessions.digest), eq(sessionAccounts.customerId, named ?? sessions.customerId)),
      )
      .innerJoin(customers, and(eq(customers.id, sessionAccounts.customerId), ne(customers.status, "closed")))
      .leftJoin(errands, eq(errands.id, sessions.errandId))
      .leftJoin(
        contacts,
        or(isPlaceOf(sessions.userId, today), and(eq(contacts.id, errands.contactId), isLetIn(today))),
      )
      .leftJoin(
        users,
        sql`${users.id} = coalesce(${sessions.userId}, case when ${errands.asOwner} then ${customers.ownerId} else ${contacts.userId} end)`,
      )
      .leftJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .leftJoin(roles, eq(roles.id, admins.roleId))
      .leftJoin(apiKeys, eq(apiKeys.id, sessions.keyId))
      .where(and(eq(sessions.digest, digest), lasts(now))),
  ).pipe(Effect.orDie);
  // An erased account has no address any more, and nobody gets into it.
  if (found === undefined || found.email === null || found.user === null) return Option.none<Found<CustomerSession>>();
  const { address, contact, customer, email, errand, isTwoStepStaff, key, ownerId, session, staff, user } = found;
  const place = placeOf(user, ownerId, contact, now);
  if (place === null) return Option.none<Found<CustomerSession>>();
  const { needsSecondStep, ...seat } = place;
  const account = {
    ...customer,
    ...seat,
    email,
    region: address?.country ?? null,
    hasProjects: settings.projects && settings.projectsShown !== null && found.projects > 0,
  };
  if (session.adminId === null) {
    // Who has to set up a second step gets into no account before.
    return (settings.customerSecondStep || needsSecondStep) && !found.isTwoStep
      ? Option.none<Found<CustomerSession>>()
      : Option.some<Found<CustomerSession>>({ session, who: { ...account, language: user.language, errand: null } });
  }
  const theirs = found.staffPermissions ?? [];
  // What a program began may no more than its key by now.
  const permissions = key === null ? theirs : common(theirs, key.permissions);
  const mayGo = grants(permissions, "customers.act") && !(settings.staffSecondStep && !isTwoStepStaff);
  if (errand === null || staff === null || !mayGo) return Option.none<Found<CustomerSession>>();
  // The pages are in the language of whoever reads them.
  const { id, language, name } = staff;
  const endsAt = session.expiresAt;
  return Option.some<Found<CustomerSession>>({
    session,
    networks: key?.networks ?? [],
    who: { ...account, language, errand: { ...errand, staff: { id, name }, endsAt } },
  });
});

/** Finds who has a token. That is remembered for a while, but each time that they use the session counts. */
const finding = <A, R>(find: (digest: Uint8Array) => Effect.Effect<Option.Option<Found<A>>, never, R>) => {
  const remembered = remembering<Option.Option<Found<A>>>();
  return Effect.fnUntraced(function* (token: Redacted.Redacted) {
    const digest = yield* Tokens.digestOf(token);
    const found = yield* remembered(`${Base64.encode(digest)} ${(yield* Named) ?? ""}`, find(digest));
    if (Option.isSome(found)) yield* prolong(found.value.session);
    return found;
  });
};

const staffWith = finding(findStaff);
const userWith = finding(findUser);
const customerWith = finding(findCustomer);

const whoOf = <A>(found: Option.Option<Found<A>>) => Option.map(found, ({ who }) => who);

/** The administrator whose session has the token, if they are where staff may be. */
export const staffOf = Effect.fnUntraced(function* (token: Redacted.Redacted, ip: string) {
  return (yield* Blocks.isStaffPlace(ip)) ? whoOf(yield* staffWith(token)) : Option.none<StaffSession>();
});

/** The person whose session has the token, whether or not they have chosen an account. */
export const userOf = (token: Redacted.Redacted) => Effect.map(userWith(token), whoOf);

/**
 * The account in which whoever has the token works, and who that is. Staff are where staff may be, a program where its key
 * is good, and both are out at the very moment at which their errand is over.
 */
export const customerOf = Effect.fnUntraced(function* (token: Redacted.Redacted, ip: string) {
  const found = yield* customerWith(token);
  if (Option.isNone(found)) return Option.none<CustomerSession>();
  const { networks = [], who } = found.value;
  if (who.errand === null) return Option.some(who);
  const isOver = DateTime.isLessThanOrEqualTo(who.errand.endsAt, yield* DateTime.now);
  return isOver || !(yield* Blocks.isStaffPlace(ip, networks)) ? Option.none<CustomerSession>() : Option.some(who);
});
