/**
 * The administrators, their roles, and the keys of the programs that act for
 * them. Whoever manages the staff cannot give out, take over or change more
 * permissions than they have themselves.
 */
import { and, desc, eq, gt, inArray, isNull, lte, max, ne, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Redacted, String, Struct } from "effect";

import type { StaffSession } from "#domain/Access";
import { addDays, ofInstant } from "#domain/CalendarDate";
import { Forbidden, NotFound, Unauthorized } from "#domain/Errors";
import type { AdminId, ApiKeyId, DepartmentId, LetInId, RoleId, SessionId } from "#domain/Ids";
import { common, covers, grants, type Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import {
  type AdminInput,
  type ApiKeyInput,
  type KeyReplacement,
  keyStateAt,
  type OwnProfile,
  type RoleInput,
  soon,
  toldDays,
} from "#domain/Staff";

import { Actor, type ActorKind } from "./Actor.ts";
import * as Blocks from "./Blocks.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailAdmin } from "./Jobs.ts";
import * as KeyUses from "./KeyUses.ts";
import { refuse } from "./Ledger.ts";
import * as LettingIn from "./LettingIn.ts";
import * as Logins from "./Logins.ts";
import { asked, audit, first, known, Office, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import * as Tokens from "./security/Tokens.ts";
import { staffColumns } from "./Sessions.ts";
import * as Sessions from "./Sessions.ts";

const { activities, adminDepartments, admins, apiKeys, roles } = tables;

const personOf = (id: AdminId): Person => ({ _tag: "Admin", id });

const adminWith = Effect.fnUntraced(function* (id: AdminId) {
  const { read } = yield* Database;
  return yield* read.query.admins.findFirst({ where: { id }, with: { role: true } });
});

/** What an administrator may do, or the program that acts for them. */
const ownOf = (actor: Extract<ActorKind, { readonly _tag: "Admin" }>, permissions: ReadonlyArray<Permission>) =>
  actor.program === null ? permissions : common(permissions, actor.program.permissions);

/** The administrator who acts, with what they may do and what does not wait for them. Nobody else has anything of their own here. */
export const self = Effect.gen(function* () {
  const actor = yield* Actor;
  if (actor._tag !== "Admin") return yield* new NotFound();
  const { role, roleId } = yield* asked(adminWith(actor.id));
  return { id: actor.id, roleId, permissions: ownOf(actor, role.permissions), leavesOut: role.leavesOut };
});

/** Tells of each permission whether whoever acts has it. What wsctl does by itself, it does for nobody who may not. */
export const permitted = Effect.gen(function* () {
  const actor = yield* Actor;
  if (actor._tag === "System") return () => true;
  const { permissions } = yield* self;
  return (needed: Permission) => grants(permissions, needed);
});

/** Goes on only if whoever acts has all of these permissions themselves. */
export const requireOwn = Effect.fnUntraced(function* (permissions: ReadonlyArray<Permission>) {
  const actor = yield* Actor;
  if (actor._tag !== "Admin") return undefined;
  const { role } = yield* known(adminWith(actor.id));
  return covers(ownOf(actor, role.permissions), permissions) ? undefined : yield* refuse("permission_not_yours");
});

/** An administrator whom the one who acts may manage. */
const managed = Effect.fnUntraced(function* (id: AdminId) {
  const admin = yield* asked(adminWith(id));
  yield* requireOwn(admin.role.permissions);
  return admin;
});

const roleOf = Effect.fnUntraced(function* (id: RoleId) {
  const { read } = yield* Database;
  const role = yield* asked(read.query.roles.findFirst({ where: { id } }));
  yield* requireOwn(role.permissions);
  return role;
});

const roleSaved = (name: string) => audit({ _tag: "RecordSaved", record: "role", name });

export const addRole = Effect.fn("Staff.addRole")(function* (input: RoleInput) {
  const writer = yield* Writer;
  yield* requireOwn(input.permissions);
  const { id } = yield* known(first(writer.insert(roles).values(input).returning()));
  yield* roleSaved(input.name);
  return id;
});

export const editRole = Effect.fn("Staff.editRole")(function* (id: RoleId, input: RoleInput) {
  const writer = yield* Writer;
  yield* roleOf(id);
  yield* requireOwn(input.permissions);
  yield* writer.update(roles).set(input).where(eq(roles.id, id));
  yield* roleSaved(input.name);
});

export const removeRole = Effect.fn("Staff.removeRole")(function* (id: RoleId) {
  const writer = yield* Writer;
  const { name } = yield* roleOf(id);
  yield* writer.delete(roles).where(eq(roles.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "role", name });
});

const roleViews = Effect.fnUntraced(function* (id?: RoleId) {
  const { read } = yield* Database;
  const found = yield* read.query.roles.findMany({
    where: id === undefined ? {} : { id },
    orderBy: { name: "asc" },
    with: {
      admins: {
        columns: { id: true, name: true },
        orderBy: { name: "asc" },
        with: { keys: { columns: { id: true } } },
      },
    },
  });
  return Array.map(found, ({ admins: having, ...role }) => ({
    ...role,
    admins: Array.map(having, Struct.pick(["id", "name"])),
    keys: Array.length(Array.flatMap(having, ({ keys }) => keys)),
  }));
});

export const roleList = roleViews();

export const roleBy = Effect.fn("Staff.roleBy")((id: RoleId) => asked(first(roleViews(id))));

const adminSaved = (name: string) => audit({ _tag: "RecordSaved", record: "admin", name });

/** Says whose tickets an administrator is told of. */
const assign = Effect.fnUntraced(function* (adminId: AdminId, departments: ReadonlyArray<DepartmentId>) {
  const writer = yield* Writer;
  yield* writer.delete(adminDepartments).where(eq(adminDepartments.adminId, adminId));
  if (!Array.isReadonlyArrayNonEmpty(departments)) return;
  yield* writer
    .insert(adminDepartments)
    .values(Array.map(Array.dedupe(departments), (departmentId) => ({ adminId, departmentId })));
});

/** Makes an account for a colleague, who gets a link to choose a password. */
export const add = Effect.fn("Staff.add")(function* ({ departments, ...values }: AdminInput) {
  const writer = yield* Writer;
  yield* roleOf(values.roleId);
  const actor = yield* Actor;
  const madeById = actor._tag === "Admin" ? actor.id : null;
  const { id } = yield* known(
    first(
      writer
        .insert(admins)
        .values({ ...values, madeById })
        .returning({ id: admins.id }),
    ),
  );
  yield* assign(id, departments);
  yield* adminSaved(values.name);
  if (!values.disabled) yield* Credentials.invite(personOf(id));
  return id;
});

/** What somebody reads of the account that was made for them. */
export const invited = Effect.fnUntraced(function* (id: AdminId) {
  const { read } = yield* Database;
  const { maker, name, role } = yield* known(
    read.query.admins.findFirst({ where: { id }, with: { role: true, maker: { columns: { name: true } } } }),
  );
  return { name, role: role.name, madeBy: maker?.name ?? null };
});

/** Has somebody say themselves what they are called. Answers in which language they read. */
export const rename = Effect.fnUntraced(function* (id: AdminId, name: string) {
  const writer = yield* Writer;
  const renamed = writer.update(admins).set({ name }).where(eq(admins.id, id));
  const { language } = yield* known(first(renamed.returning({ language: admins.language })));
  return language;
});

export const edit = Effect.fn("Staff.edit")(function* (id: AdminId, { departments, ...values }: AdminInput) {
  const writer = yield* Writer;
  const before = yield* managed(id);
  yield* roleOf(values.roleId);
  yield* writer.update(admins).set(values).where(eq(admins.id, id));
  yield* assign(id, departments);
  yield* adminSaved(values.name);
  const person = personOf(id);
  const hasMoved = values.email !== before.email;
  if (hasMoved) yield* Credentials.moved(person, before.email, values.email);
  if (values.disabled) yield* Credentials.shutOut(person);
  if (!values.disabled && (hasMoved || before.disabled) && Logins.isInvited(yield* Logins.byPerson(person))) {
    yield* Credentials.invite(person);
  }
});

/** Sends a colleague a link to choose a new password. */
export const sendReset = Effect.fn("Staff.sendReset")(function* (id: AdminId) {
  const { disabled } = yield* managed(id);
  if (disabled) return yield* refuse("account_closed");
  return yield* Credentials.sendReset(personOf(id));
});

/** Everywhere that a colleague is signed in. */
export const sessions = Effect.fn("Staff.sessions")(function* (id: AdminId, here: Redacted.Redacted | null) {
  yield* managed(id);
  return yield* Sessions.list(personOf(id), here);
});

/** Signs a colleague out in one place. */
export const endSession = Effect.fn("Staff.endSession")(function* (id: AdminId, sessionId: SessionId) {
  yield* managed(id);
  yield* Sessions.endOne(personOf(id), sessionId);
});

/** Signs a colleague out everywhere. */
export const endSessions = Effect.fn("Staff.endSessions")(function* (id: AdminId, here: Redacted.Redacted | null) {
  yield* managed(id);
  yield* Sessions.endOthers(personOf(id), here);
});

/**
 * Lets a colleague sign in with the password alone who has lost what they show besides. What is lost may be a device
 * that is signed in, so they are signed out everywhere.
 */
export const removeSecondSteps = Effect.fn("Staff.removeSecondSteps")(function* (id: AdminId) {
  yield* managed(id);
  const person = personOf(id);
  yield* SecondSteps.removeAll(person);
  yield* Sessions.endAll(person);
});

/** The colleagues of somebody who are there and may let them in, whoever was there last first. */
export const helpersOf = Effect.fn("Staff.helpersOf")(function* (id: AdminId) {
  const { read } = yield* Database;
  const since = yield* Sessions.lately;
  const { role } = yield* asked(adminWith(id));
  const present = yield* read
    .select({ name: admins.name, permissions: roles.permissions, seenAt: max(tables.sessions.seenAt) })
    .from(admins)
    .innerJoin(roles, eq(roles.id, admins.roleId))
    .innerJoin(
      tables.sessions,
      and(eq(tables.sessions.adminId, admins.id), isNull(tables.sessions.keyId), gt(tables.sessions.seenAt, since)),
    )
    .where(and(ne(admins.id, id), eq(admins.disabled, false)))
    .groupBy(admins.id, roles.id)
    .orderBy(desc(max(tables.sessions.seenAt)), admins.name);
  return Array.flatMap(present, ({ name, permissions, seenAt }) =>
    seenAt !== null && grants(permissions, "admins.change") && covers(permissions, role.permissions)
      ? [{ name, seenAt }]
      : [],
  );
});

/** The browsers that wait to be let in as a colleague, with what tells whether it is them. */
export const letIns = Effect.fn("Staff.letIns")(function* (id: AdminId) {
  const { read } = yield* Database;
  yield* managed(id);
  const person = personOf(id);
  const waiting = yield* LettingIn.list(person);
  const { passkeys, totpSecret } = yield* Logins.byPerson(person);
  const { createdAt, ip } = activities;
  const before = yield* first(
    read
      .select({ device: sql`${activities.activity} -> 'device'`.mapWith(tables.sessions.device), ip, createdAt })
      .from(activities)
      .where(and(eq(activities.actorId, id), sql`${activities.activity} ->> '_tag' = 'SignedIn'`))
      .orderBy(desc(activities.id))
      .limit(1),
  );
  const { length } = yield* Sessions.list(person, null);
  return Array.map(waiting, (one) => ({
    ...one,
    before: before ?? null,
    secondSteps: passkeys.length + (Predicate.isNull(totpSecret) ? 0 : 1),
    sessions: length,
  }));
});

/** Lets a colleague in whose browser shows a number, or refuses it. Answers whether they were let in. */
export const letIn = Effect.fn("Staff.letIn")(function* (id: AdminId, letInId: LetInId, number: number | null) {
  yield* managed(id);
  return yield* LettingIn.answer(personOf(id), letInId, number);
});

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    orderBy: { name: "asc", id: "asc" },
    with: {
      role: { columns: { name: true } },
      departments: { columns: { id: true } },
      passkeys: { columns: { id: true } },
      portrait: { columns: { id: true } },
    },
  });
  return Array.map(found, ({ departments, passkeys, passwordHash, portrait, role, totpSecret, ...admin }) => ({
    ...admin,
    picture: portrait?.id ?? null,
    role: role.name,
    departments: Array.map(departments, ({ id }) => id),
    hasJoined: Predicate.isNotNull(passwordHash) || Array.isReadonlyArrayNonEmpty(passkeys),
    isTwoStep: Logins.isTwoStep({ passkeys, totpSecret }),
  }));
}).pipe(Effect.withSpan("Staff.list"));

/** Changes what administrators say about themselves. */
export const changeProfile = Effect.fn("Staff.changeProfile")(function* (id: AdminId, profile: OwnProfile) {
  const writer = yield* Writer;
  yield* writer.update(admins).set(profile).where(eq(admins.id, id));
  yield* audit({ _tag: "ProfileChanged" });
});

const keepKey = Effect.fnUntraced(function* (
  values: Pick<typeof apiKeys.$inferInsert, "adminId" | "description" | "expiresAt" | "networks" | "permissions">,
) {
  const writer = yield* Writer;
  const { now: createdAt } = yield* Office;
  const { digest, token } = yield* Tokens.makeKey;
  const ending = String.takeRight(4)(Redacted.value(token));
  const { id } = yield* known(
    first(
      writer
        .insert(apiKeys)
        .values({ ...values, createdAt, digest, ending })
        .returning({ id: apiKeys.id }),
    ),
  );
  return { id, key: token };
});

/** Makes a key with which a program acts for an administrator. */
export const addKey = Effect.fn("Staff.addKey")(function* (adminId: AdminId, { days, ...input }: ApiKeyInput) {
  const { now } = yield* Office;
  const made = yield* keepKey({ ...input, adminId, expiresAt: days === null ? null : DateTime.add(now, { days }) });
  yield* audit({ _tag: "RecordSaved", record: "apiKey", name: input.description });
  return made;
});

/**
 * Makes a key that takes the place of another one of the same administrator. It has the same rights and lasts for as
 * long as the other one was made for, which works on for some days, so that no program has to change at a certain moment.
 */
export const replaceKey = Effect.fn("Staff.replaceKey")(function* (
  adminId: AdminId,
  id: ApiKeyId,
  { days }: KeyReplacement,
) {
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const isTheirs = and(eq(apiKeys.id, id), eq(apiKeys.adminId, adminId), isNull(apiKeys.successorId));
  const before = yield* asked(first(writer.select().from(apiKeys).where(isTheirs).for("update")));
  const { createdAt, expiresAt } = before;
  const made = yield* keepKey({
    ...Struct.pick(before, ["adminId", "description", "networks", "permissions"]),
    expiresAt: expiresAt === null ? null : DateTime.addDuration(now, DateTime.distance(createdAt, expiresAt)),
  });
  const last = DateTime.add(now, { days });
  const until = expiresAt === null ? last : DateTime.min(expiresAt, last);
  yield* writer.update(apiKeys).set({ expiresAt: until, successorId: made.id }).where(eq(apiKeys.id, id));
  yield* audit({
    _tag: "ApiKeyReplaced",
    name: before.description,
    until: ofInstant(DateTime.setZone(until, settings.timeZone)),
  });
  return made;
});

/** Tells administrators of their keys that end soon and that nothing has replaced, each once. */
export const tellOfKeys = Effect.gen(function* () {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const ending = and(
    eq(apiKeys.isEndTold, false),
    isNull(apiKeys.successorId),
    gt(apiKeys.expiresAt, now),
    lte(apiKeys.expiresAt, DateTime.addDuration(now, soon)),
    inArray(apiKeys.adminId, read.select({ id: admins.id }).from(admins).where(eq(admins.disabled, false))),
  );
  const found = yield* read.select({ id: apiKeys.id }).from(apiKeys).where(ending);
  yield* Effect.forEach(found, ({ id }) =>
    operation(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const [told] = yield* writer
          .update(apiKeys)
          .set({ isEndTold: true })
          .where(and(eq(apiKeys.id, id), ending))
          .returning({ adminId: apiKeys.adminId });
        if (told !== undefined) yield* mailAdmin(told.adminId, { _tag: "StaffKeyEnding", keyId: id });
      }),
    ),
  );
}).pipe(Effect.withSpan("Staff.tellOfKeys"));

/** Withdraws a key, if it belongs to `owner` or, without one, to someone whom the one who acts may manage. */
export const removeKey = Effect.fn("Staff.removeKey")(function* (id: ApiKeyId, owner?: AdminId) {
  const writer = yield* Writer;
  const isOwn = owner === undefined ? undefined : eq(apiKeys.adminId, owner);
  const { adminId, description } = yield* asked(
    first(
      writer
        .delete(apiKeys)
        .where(and(eq(apiKeys.id, id), isOwn))
        .returning(),
    ),
  );
  yield* managed(adminId);
  yield* audit({ _tag: "RecordDeleted", record: "apiKey", name: description });
});

/** The keys of an administrator, or of all. */
export const keyList = Effect.fn("Staff.keyList")(function* (adminId?: AdminId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.apiKeys.findMany({
    where: adminId === undefined ? {} : { adminId },
    // The first to end comes first, and those without an end last.
    orderBy: { expiresAt: "asc", id: "asc" },
    columns: { digest: false, adminId: false, isEndTold: false },
    with: {
      admin: { columns: { id: true, name: true } },
      days: { columns: { keyId: false }, orderBy: { day: "desc" }, limit: toldDays },
    },
  });
  const told = Array.makeBy(toldDays, (index) => addDays(today, index + 1 - toldDays));
  return Array.map(found, ({ days, successorId, ...key }) => ({
    ...key,
    isReplaced: successorId !== null,
    lastUse: pipe(
      Array.head(days),
      Option.map(({ lastAt, lastFrom, lastStatus }) => ({ at: lastAt, from: lastFrom, status: lastStatus })),
      Option.getOrNull,
    ),
    days: Array.map(told, (day) =>
      pipe(
        Array.findFirst(days, (one) => one.day === day),
        Option.map(Struct.pick(["calls", "day", "refused", "took"])),
        Option.getOrElse(() => ({ day, calls: 0, refused: 0, took: 0 })),
      ),
    ),
  }));
});

/**
 * The administrator for whom a program acts that has the key, if it may be
 * used from where the program runs. It never may more than they may at the
 * time, whatever the key says. Whoever has a key learns why it does not work.
 */
export const ofKey = Effect.fn("Staff.ofKey")(function* (key: Redacted.Redacted, ip: string) {
  if (!Tokens.isWholeKey(key)) return yield* new Unauthorized({ why: "malformed" });
  const { read } = yield* Database;
  const digest = yield* Tokens.digestOf(key);
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        id: apiKeys.id,
        name: apiKeys.description,
        most: apiKeys.permissions,
        networks: apiKeys.networks,
        expiresAt: apiKeys.expiresAt,
        staff: staffColumns,
        permissions: roles.permissions,
      })
      .from(apiKeys)
      .innerJoin(admins, and(eq(admins.id, apiKeys.adminId), eq(admins.disabled, false)))
      .innerJoin(roles, eq(roles.id, admins.roleId))
      .where(eq(apiKeys.digest, digest)),
  ).pipe(Effect.orDie);
  if (found === undefined) return yield* new Unauthorized();
  yield* KeyUses.show(found.id);
  if (keyStateAt(now, found.expiresAt) === "expired") return yield* new Unauthorized({ why: "expired" });
  if (!(yield* Blocks.isStaffPlace(ip, found.networks))) return yield* new Forbidden({ why: "network" });
  const session: StaffSession = {
    ...found.staff,
    permissions: common(found.permissions, found.most),
    needsSecondStep: false,
    system: null,
  };
  return { session, program: { keyId: found.id, name: found.name, permissions: found.most } };
});
