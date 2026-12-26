/**
 * The administrators, their roles, and the keys of the programs that act for
 * them. Whoever manages the staff cannot give out, take over or change more
 * permissions than they have themselves.
 */
import { and, desc, eq, gt, inArray, isNull, lte, max, ne, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Redacted, String, Struct } from "effect";

import type { StaffSession } from "#domain/Access";
import { addDays, ofInstant } from "#domain/CalendarDate";
import { Forbidden, NotFound, Unauthorized } from "#domain/Errors";
import type { AdminId, ApiKeyId, DepartmentId, LetInId, RoleId, SessionId } from "#domain/Ids";
import { common, covers, grants, lacking, type Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import type { Replacement } from "#domain/Secrets";
import {
  type AdminInput,
  type ApiKeyInput,
  type Invitations,
  keyStateAt,
  type OwnProfile,
  type RoleInput,
  soon,
  toldDays,
} from "#domain/Staff";
import type { NoticeWays } from "#domain/Vocabulary";

import { actingAdmin, Actor, type ActorKind } from "./Actor.ts";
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

const { activities, adminDepartments, admins, apiKeys, roles, tickets } = tables;

const personOf = (id: AdminId): Person => ({ _tag: "Admin", id });

const adminWith = Effect.fnUntraced(function* (id: AdminId) {
  const { read } = yield* Database;
  return yield* read.query.admins.findFirst({ where: { id }, with: { role: true } });
});

/** What an administrator may do, or the program that acts for them. */
const ownOf = (actor: AdminActor, permissions: ReadonlyArray<Permission>) =>
  actor.program === null ? permissions : common(permissions, actor.program.permissions);

type AdminActor = Extract<ActorKind, { readonly _tag: "Admin" }>;

/** The role as which the administrator looks who acts: their own, unless they look as another. */
const shownRole = Effect.fnUntraced(function* ({ id, looksAsId }: AdminActor) {
  const { read } = yield* Database;
  const { role } = yield* asked(adminWith(id));
  if (looksAsId === null) return role;
  const shown = yield* asked(read.query.roles.findFirst({ where: { id: looksAsId } }));
  return { ...shown, permissions: common(role.permissions, shown.permissions) };
});

/** The administrator who acts, with what they may do and what does not wait for them. Nobody else has anything of their own here. */
export const self = Effect.gen(function* () {
  const actor = yield* Actor;
  if (actor._tag !== "Admin") return yield* new NotFound();
  const { id: roleId, leavesOut, permissions } = yield* shownRole(actor);
  return { id: actor.id, roleId, permissions: ownOf(actor, permissions), leavesOut };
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
  const own = yield* known(shownRole(actor));
  return covers(ownOf(actor, own.permissions), permissions) ? undefined : yield* refuse("permission_not_yours");
});

/** An administrator whom the one who acts may manage. */
export const managed = Effect.fnUntraced(function* (id: AdminId) {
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

/** Ends what administrators ask for and may do by now. */
const settleRequests = Effect.gen(function* () {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const asking = yield* read.query.admins.findMany({
    where: { request: { isNotNull: true } },
    columns: { id: true, request: true },
    with: { role: { columns: { permissions: true } } },
  });
  yield* Effect.forEach(
    asking,
    ({ id, request, role }) => {
      const needs = lacking(role.permissions, request?.needs ?? []);
      return writer
        .update(admins)
        .set({ request: request === null || Array.isReadonlyArrayEmpty(needs) ? null : { ...request, needs } })
        .where(eq(admins.id, id));
    },
    { discard: true },
  );
});

export const editRole = Effect.fn("Staff.editRole")(function* (id: RoleId, input: RoleInput) {
  const writer = yield* Writer;
  yield* roleOf(id);
  yield* requireOwn(input.permissions);
  yield* writer.update(roles).set(input).where(eq(roles.id, id));
  yield* settleRequests;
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

/** Who belongs to which departments, and how many open tickets each has. Whoever was shut out has no part in it. */
export const departmentMembers = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    orderBy: { name: "asc", id: "asc" },
    columns: { id: true, name: true },
    with: { departments: { columns: { id: true } } },
    extras: {
      open: ({ id }) =>
        sql`(select count(*) from ${tickets} where ${tickets.assigneeId} = ${id} and ${isNull(tickets.closedAt)})`.mapWith(
          globalThis.Number,
        ),
    },
  });
  return yield* Effect.forEach(found, ({ departments, id, ...admin }) =>
    Effect.map(Logins.byPerson(personOf(id)), (login) => ({
      ...admin,
      id,
      isInvited: Logins.isInvited(login),
      departments: Array.map(departments, (department) => department.id),
    })),
  );
}).pipe(Effect.withSpan("Staff.departmentMembers"));

/** Has a colleague belong to a department or not. */
export const belong = Effect.fn("Staff.belong")(function* (id: AdminId, departmentId: DepartmentId, belongs: boolean) {
  const writer = yield* Writer;
  const { name } = yield* managed(id);
  if (belongs) {
    yield* writer.insert(adminDepartments).values({ adminId: id, departmentId }).onConflictDoNothing();
  } else {
    yield* writer
      .delete(adminDepartments)
      .where(and(eq(adminDepartments.adminId, id), eq(adminDepartments.departmentId, departmentId)));
  }
  yield* adminSaved(name);
});

/** Makes accounts for some colleagues, who each get a link to join. They are called by their address until then. */
export const invite = Effect.fn("Staff.invite")(function* ({
  days,
  departments,
  emails,
  language,
  roleId,
}: Invitations) {
  const writer = yield* Writer;
  yield* roleOf(roleId);
  const madeById = yield* actingAdmin;
  return yield* Effect.forEach(
    emails,
    Effect.fnUntraced(function* (email) {
      const admin = { name: email, email, language, roleId, madeById, notices: { tickets: "now" } } as const;
      const { id } = yield* known(first(writer.insert(admins).values(admin).returning({ id: admins.id })));
      yield* assign(id, departments);
      yield* adminSaved(email);
      yield* Credentials.invite(personOf(id), Duration.days(days));
      return id;
    }),
  );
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
  yield* writer.update(admins).set({ name }).where(eq(admins.id, id));
});

/** Sends whoever has not joined yet another link to do so. Answers whether they have not. */
const inviteAgain = Effect.fnUntraced(function* (person: Person) {
  const isInvited = Logins.isInvited(yield* Logins.byPerson(person));
  if (isInvited) yield* Credentials.invite(person);
  return isInvited;
});

/** Voids what lets those join whom a colleague has invited, as they may have invited themselves. Others can invite them again. */
export const voidInvitations = Effect.fnUntraced(function* (madeById: AdminId) {
  const { read } = yield* Database;
  const made = yield* read.query.admins.findMany({ columns: { id: true }, where: { madeById } });
  yield* Effect.forEach(
    made,
    Effect.fnUntraced(function* ({ id }) {
      const person = personOf(id);
      if (Logins.isInvited(yield* Logins.byPerson(person))) yield* Credentials.voidLinks(person);
    }),
    { discard: true },
  );
});

export const edit = Effect.fn("Staff.edit")(function* (id: AdminId, { departments, ...values }: AdminInput) {
  const writer = yield* Writer;
  const before = yield* managed(id);
  yield* roleOf(values.roleId);
  yield* writer.update(admins).set(values).where(eq(admins.id, id));
  yield* settleRequests;
  yield* assign(id, departments);
  yield* adminSaved(values.name);
  const person = personOf(id);
  const hasMoved = values.email !== before.email;
  if (hasMoved) yield* Credentials.moved(person, before.email, values.email);
  if (hasMoved && !before.disabled) yield* inviteAgain(person);
});

/** Lets a colleague in again who was shut out. */
export const comeBack = Effect.fn("Staff.comeBack")(function* (id: AdminId) {
  const writer = yield* Writer;
  const { disabled, name } = yield* managed(id);
  if (!disabled) return;
  yield* writer.update(admins).set({ disabled: false }).where(eq(admins.id, id));
  yield* inviteAgain(personOf(id));
  yield* audit({ _tag: "ColleagueReturned", name });
});

/** Sends a colleague a link to choose a new password, or to join if they have not yet. */
export const sendReset = Effect.fn("Staff.sendReset")(function* (id: AdminId) {
  const { disabled } = yield* managed(id);
  if (disabled) return yield* refuse("account_closed");
  const person = personOf(id);
  return yield* (yield* inviteAgain(person)) ? Effect.void : Credentials.sendReset(person);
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

/** The administrators, or one of them. */
export const adminViews = Effect.fn("Staff.adminViews")(function* (id?: AdminId) {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: id === undefined ? {} : { id },
    orderBy: { name: "asc", id: "asc" },
    with: {
      role: { columns: { name: true } },
      departments: { columns: { id: true } },
      passkeys: { columns: { id: true } },
      portrait: { columns: { id: true } },
      links: { columns: { expiresAt: true }, where: { purpose: "reset" } },
    },
  });
  return Array.map(found, ({ departments, links, passkeys, passwordHash, portrait, role, totpSecret, ...admin }) => ({
    ...admin,
    picture: portrait?.id ?? null,
    role: role.name,
    departments: Array.map(departments, Struct.get("id")),
    hasJoined: Predicate.isNotNull(passwordHash) || Array.isReadonlyArrayNonEmpty(passkeys),
    isTwoStep: Logins.isTwoStep({ passkeys, totpSecret }),
    invitedUntil: links[0]?.expiresAt ?? null,
  }));
});

/** Has the administrator who asks see everything as a role does, in the browser with this session. */
export const lookAs = Effect.fn("Staff.lookAs")(function* (roleId: RoleId, here: Redacted.Redacted) {
  const { name } = yield* roleOf(roleId);
  yield* Sessions.lookAs(here, roleId);
  yield* audit({ _tag: "LookedAsRole", name });
});

/** Changes what administrators say about themselves. */
export const changeProfile = Effect.fn("Staff.changeProfile")(function* (id: AdminId, profile: OwnProfile) {
  const writer = yield* Writer;
  yield* writer.update(admins).set(profile).where(eq(admins.id, id));
  yield* audit({ _tag: "ProfileChanged" });
});

/** Changes what an administrator has mails about. Everybody may do that for themselves. */
export const chooseNotices = Effect.fn("Staff.chooseNotices")(function* (
  id: AdminId,
  choose: (notices: NoticeWays) => NoticeWays,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const isOwn = actor._tag === "Admin" && actor.id === id;
  if (!isOwn) yield* requireOwn(["admins.change"]);
  const { name, notices } = yield* isOwn ? asked(adminWith(id)) : managed(id);
  yield* writer
    .update(admins)
    .set({ notices: choose(notices) })
    .where(eq(admins.id, id));
  yield* isOwn ? audit({ _tag: "ProfileChanged" }) : adminSaved(name);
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
  { days }: Replacement,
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
    looksAs: null,
    needsSecondStep: false,
    system: null,
  };
  return { session, program: { keyId: found.id, name: found.name, permissions: found.most } };
});
