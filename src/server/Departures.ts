/**
 * What a colleague works on, and who goes on with it once they leave. They are
 * shut out at once. A job then hands on what they had, one thing after the
 * other, so that nothing among it keeps them from being shut out.
 */
import { and, count, countDistinct, eq, isNull, lte, ne, or } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Struct } from "effect";

import type { AdminId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import type { Departure, Heirs, Leaving } from "#domain/Staff";
import type { QueueKind } from "#domain/Vocabulary";

import { actingAdmin, Actor, inPerson, system } from "./Actor.ts";
import * as Automation from "./Automation.ts";
import * as Colleagues from "./Colleagues.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Filing from "./Filing.ts";
import { handOn } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, Office, operation } from "./Operation.ts";
import * as Projects from "./Projects.ts";
import { stillWorking, worker } from "./ProjectStaff.ts";
import * as Staff from "./Staff.ts";
import * as Todos from "./Todos.ts";
import * as Workbench from "./Workbench.ts";

const { admins, apiKeys, assignments, projects, projectStatuses, projectTasks, tickets, ticketStatuses, todos } =
  tables;

/** The open tickets that somebody takes care of. */
const ticketsOf = (id: AdminId) => and(eq(tickets.assigneeId, id), ne(ticketStatuses.meaning, "done"));

const todosOf = (id: AdminId) => and(eq(todos.assigneeId, id), isNull(todos.doneAt));

/** The open projects that somebody is given, or has something to do in. */
const projectsOf = (id: AdminId) =>
  and(
    ne(projectStatuses.meaning, "done"),
    or(eq(projects.assigneeId, id), and(eq(projectTasks.assigneeId, id), isNull(projectTasks.doneAt))),
  );

/** What a query says that only counts. */
const only = (rows: ReadonlyArray<{ readonly much: number }>): number => rows[0]?.much ?? 0;

const workOf = Effect.fnUntraced(function* (id: AdminId) {
  const { read } = yield* Database;
  const [ofTickets, ofTodos, ofProjects, ofWaiting] = yield* Effect.all([
    read
      .select({ much: count() })
      .from(tickets)
      .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
      .where(ticketsOf(id)),
    read.select({ much: count() }).from(todos).where(todosOf(id)),
    read
      .select({ much: countDistinct(projects.id) })
      .from(projects)
      .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
      .leftJoin(projectTasks, eq(projectTasks.projectId, projects.id))
      .where(projectsOf(id)),
    read
      .select({ much: count() })
      .from(assignments)
      .where(and(eq(assignments.assigneeId, id), yield* Workbench.standsYet)),
  ]);
  return { tickets: only(ofTickets), todos: only(ofTodos), projects: only(ofProjects), waiting: only(ofWaiting) };
});

/** A colleague with what hangs on them. */
export const view = Effect.fn("Departures.view")(function* (id: AdminId) {
  const { read } = yield* Database;
  const [admin] = yield* Staff.adminViews(id);
  const { departure, keys } = yield* asked(
    read.query.admins.findFirst({
      where: { id },
      columns: { departure: true },
      with: { keys: { columns: { id: true } } },
    }),
  );
  return {
    ...(yield* asked(Effect.succeed(admin))),
    work: yield* workOf(id),
    keys: keys.length,
    departure: departure === null ? null : Struct.pick(departure, ["heirs", "removesKeys"]),
  };
});

/** Refuses heirs who are the one that leaves, or who may not see what they would get. */
const requireHeirs = Effect.fnUntraced(function* (id: AdminId, heirs: Heirs) {
  if (Array.contains(Record.values(heirs), id)) return yield* refuse("not_for_assignee");
  const needed: ReadonlyArray<readonly [heir: AdminId | null, kind: QueueKind]> = [
    [heirs.tickets, "Ticket"],
    [heirs.todos, "Todo"],
    // Of what else waits they get what they may see.
    [heirs.waiting, "Todo"],
  ];
  yield* Effect.forEach(needed, ([heir, kind]) => (heir === null ? Effect.void : Colleagues.requireAble(heir, kind)), {
    discard: true,
  });
  return yield* worker(heirs.projects);
});

const removeKeys = Effect.fnUntraced(function* (id: AdminId) {
  const writer = yield* Writer;
  const removed = yield* writer.delete(apiKeys).where(eq(apiKeys.adminId, id)).returning({ name: apiKeys.description });
  yield* Effect.forEach(removed, ({ name }) => audit({ _tag: "RecordDeleted", record: "apiKey", name }), {
    discard: true,
  });
});

/** Shuts a colleague out, and has their work handed on. */
const shutOut = Effect.fnUntraced(function* (
  { id, name }: Pick<typeof admins.$inferSelect, "id" | "name">,
  { heirs, removesKeys }: Departure,
) {
  const writer = yield* Writer;
  yield* writer
    .update(admins)
    .set({ disabled: true, leavesAt: null, departure: null, calendarId: null })
    .where(eq(admins.id, id));
  yield* Credentials.shutOut({ _tag: "Admin", id });
  yield* Staff.voidInvitations(id);
  if (removesKeys) yield* removeKeys(id);
  yield* handOn({ leaverId: id, heirs, byId: yield* actingAdmin });
  yield* audit({ _tag: "ColleagueLeft", name });
});

/** Shuts a colleague out, or says when that is to happen. */
export const leave = Effect.fn("Departures.leave")(function* (id: AdminId, { at, ...departure }: Leaving) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const admin = yield* Staff.managed(id);
  if (admin.disabled) return yield* refuse("account_closed");
  yield* requireHeirs(id, departure.heirs);
  if (at === null || DateTime.isLessThanOrEqualTo(at, now)) return yield* shutOut(admin, departure);
  yield* writer
    .update(admins)
    .set({ leavesAt: at, departure: { ...departure, byId: yield* actingAdmin } })
    .where(eq(admins.id, id));
  return yield* audit({ _tag: "ColleagueLeaving", name: admin.name, at });
});

/** Has a colleague stay whose departure was planned. */
export const stay = Effect.fn("Departures.stay")(function* (id: AdminId) {
  const writer = yield* Writer;
  const { leavesAt, name } = yield* Staff.managed(id);
  if (leavesAt === null) return;
  yield* writer.update(admins).set({ leavesAt: null, departure: null }).where(eq(admins.id, id));
  yield* audit({ _tag: "ColleagueStays", name });
});

/** Shuts those out whose time has come, in the name of whoever has said so. */
export const leaveOnTime = Effect.gen(function* () {
  const { read } = yield* Database;
  const isDue = lte(admins.leavesAt, yield* DateTime.now);
  const due = yield* read.select({ id: admins.id }).from(admins).where(isDue);
  yield* Effect.forEach(
    due,
    ({ id }) =>
      operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const mine = writer
            .select()
            .from(admins)
            .where(and(eq(admins.id, id), isDue));
          const admin = yield* first(mine.for("update"));
          if (admin === undefined || admin.departure === null) return;
          const { byId, ...departure } = admin.departure;
          yield* Effect.provideService(shutOut(admin, departure), Actor, byId === null ? system : inPerson(byId));
        }),
      ),
    { discard: true },
  );
}).pipe(Effect.withSpan("Departures.leaveOnTime"));

/** Gives what a colleague had to others. An heir who may not have it any more by now gets nothing. */
export const handOver = Effect.fn("Departures.handOver")(
  function* ({ heirs, leaverId }: Omit<Extract<Job, { _tag: "HandOver" }>, "_tag">) {
    const { read } = yield* Database;
    const toTickets = yield* Colleagues.still(heirs.tickets, "Ticket");
    const found = yield* read
      .select({ id: tickets.id })
      .from(tickets)
      .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
      .where(ticketsOf(leaverId));
    yield* Effect.forEach(found, ({ id }) => operation(Filing.passOn(id, leaverId, toTickets)), { discard: true });
    if (toTickets !== null) yield* operation(Automation.passOn(leaverId, toTickets));
    yield* operation(Todos.passOn(leaverId, yield* Colleagues.still(heirs.todos, "Todo")));
    const toProjects = yield* stillWorking(heirs.projects);
    const theirs = yield* read
      .selectDistinct({ id: projects.id })
      .from(projects)
      .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
      .leftJoin(projectTasks, eq(projectTasks.projectId, projects.id))
      .where(projectsOf(leaverId));
    yield* Effect.forEach(theirs, ({ id }) => operation(Projects.passOn(id, leaverId, toProjects)), { discard: true });
    yield* operation(Workbench.passOn(leaverId, heirs.waiting));
  },
  (handed, { byId }) => Effect.provideService(handed, Actor, byId === null ? system : inPerson(byId)),
);
