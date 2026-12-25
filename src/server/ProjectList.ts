/** The projects that staff work on, and what is still to be done on them, as far as the one who asks may see them. */
import {
  and,
  count,
  desc,
  eq,
  getColumns,
  inArray,
  isNotNull,
  isNull as isMissing,
  ne,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { Array, Effect, Number, Option, Schema, Struct } from "effect";

import { addDays, type CalendarDate } from "#domain/CalendarDate";
import { type DueBy, reach } from "#domain/DueBy";
import type { AdminId, ProjectId } from "#domain/Ids";
import { size } from "#domain/Page";
import {
  costOfTasks,
  type ProjectCounts,
  type ProjectEntry,
  type ProjectFilter,
  ProjectOrder,
  type ProjectStanding,
  ProjectStatusId,
  type ProjectTaskEntry,
  type ProjectTaskFilter,
  ProjectTaskOrder,
  type RunningTimer,
} from "#domain/Projects";

import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { folded, matching, searchable } from "./database/Search.ts";
import { dayNumber } from "./InvoiceList.ts";
import { first, known, Office } from "./Operation.ts";
import { billedItems, isMine, isSeen, switchedOn, usualRate } from "./Projects.ts";
import { self } from "./Staff.ts";

const {
  admins,
  currencies,
  customerGroups,
  customers,
  invoiceItems,
  projectInvoices,
  projects,
  projectStatuses,
  projectTasks,
  projectTickets,
  tickets,
  timeEntries,
} = tables;

const isStatus = Schema.is(ProjectStatusId);

const goesOn = ne(projectStatuses.meaning, "done");

/** Nothing is late as long as it waits for the customer. */
const isWorkedOn = eq(projectStatuses.meaning, "open");

const standing: Readonly<Record<ProjectStanding, SQL | undefined>> = {
  unfinished: goesOn,
  finished: eq(projectStatuses.meaning, "done"),
  waiting: and(
    goesOn,
    sql`exists (select from ${projectTasks} where ${projectTasks.projectId} = ${projects.id}
      and ${projectTasks.isForCustomer} and ${projectTasks.doneAt} is null)`,
  ),
};

/** Time that has ended, is charged, and is on no billable item yet. */
const canBeBilled = and(isNotNull(timeEntries.minutes), timeEntries.isCharged, isMissing(timeEntries.billableId));

const termsAre = (way: "Fixed" | "Hours") => sql`${projects.terms} ->> '_tag' = ${way}`;

/** Whether the price of a project, or time that was worked on it, is not billed yet. Without a customer nobody pays it. */
const isUnbilled = and(
  isNotNull(projects.customerId),
  or(
    and(termsAre("Fixed"), isMissing(projects.billableId)),
    and(
      termsAre("Hours"),
      sql`exists (select from ${timeEntries} where ${and(eq(timeEntries.projectId, projects.id), canBeBilled)})`,
    ),
  ),
);

const dueBy = (day: SQLWrapper, due: DueBy, today: CalendarDate) => sql`${day} <= ${addDays(today, reach[due])}::date`;

type Asked = Omit<ProjectFilter, "before" | "order">;

/** What a filter asks of projects, with their statuses and customers. */
const meant = Effect.fnUntraced(function* (filter: Asked) {
  yield* switchedOn;
  const { today } = yield* Office;
  const { id: me } = yield* self;
  const { assigneeId, billing, customerId, due, invoiceId, only, search, state, ticketId } = filter;
  const ofTicket = (which: SQL | undefined) =>
    sql`exists (select from ${projectTickets} inner join ${tickets} on ${tickets.id} = ${projectTickets.ticketId}
      where ${and(eq(projectTickets.projectId, projects.id), which)})`;
  return and(
    yield* isSeen,
    state === undefined ? undefined : isStatus(state) ? eq(projects.status, state) : standing[state],
    only === "mine" ? isMine(projects, me) : undefined,
    assigneeId === undefined ? undefined : eq(projects.assigneeId, assigneeId),
    due === undefined ? undefined : and(isWorkedOn, dueBy(projects.dueOn, due, today)),
    billing === "unbilled" ? isUnbilled : undefined,
    customerId === undefined ? undefined : eq(projects.customerId, customerId),
    ticketId === undefined ? undefined : ofTicket(eq(tickets.id, ticketId)),
    invoiceId === undefined
      ? undefined
      : or(
          sql`exists (select from ${projectInvoices} where ${projectInvoices.projectId} = ${projects.id}
            and ${projectInvoices.invoiceId} = ${invoiceId})`,
          sql`exists (select from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoiceId}
            and ${invoiceItems.billableId} in ${billedItems(projects.id)})`,
        ),
    search === undefined
      ? undefined
      : or(
          matching(search, searchable.project(projects)),
          matching(search, searchable.customer(customers)),
          ofTicket(matching(search, searchable.ticket(tickets))),
        ),
  );
});

/** What was worked on something. */
interface Work {
  /** Without timers that run. */
  readonly minutes: number;
  readonly timers: ReadonlyArray<RunningTimer>;
}

/** The work on each task of some projects, or on none of them, with what of it can be billed. */
const workOn = Effect.fnUntraced(function* (ids: ReadonlyArray<ProjectId>) {
  if (Array.isReadonlyArrayEmpty(ids)) return [];
  const { read } = yield* Database;
  const { projectId, taskId } = timeEntries;
  const sum = (which?: SQL) =>
    sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${which ?? sql`true`}), 0)::int`;
  const [worked, running] = yield* Effect.all([
    read
      .select({ projectId, taskId, minutes: sum(), unbilled: sum(canBeBilled) })
      .from(timeEntries)
      .where(inArray(projectId, [...ids]))
      .groupBy(projectId, taskId),
    read
      .select({ projectId, taskId, startedAt: timeEntries.startedAt, admin: { id: admins.id, name: admins.name } })
      .from(timeEntries)
      .leftJoin(admins, eq(admins.id, timeEntries.adminId))
      .where(and(inArray(projectId, [...ids]), isMissing(timeEntries.minutes)))
      .orderBy(timeEntries.startedAt),
  ]);
  return Array.map(worked, (one) => ({
    ...one,
    timers: Array.flatMap(running, ({ admin, startedAt, ...of }) =>
      startedAt !== null && of.projectId === one.projectId && of.taskId === one.taskId ? [{ admin, startedAt }] : [],
    ),
  }));
});

const summed = (work: ReadonlyArray<Work>): Work => ({
  minutes: Number.sumAll(Array.map(work, Struct.get("minutes"))),
  timers: Array.flatMap(work, Struct.get("timers")),
});

/** How many tasks each of some projects has, how many of them are done, and how many wait for the customer. */
const tasksIn = Effect.fnUntraced(function* (ids: ReadonlyArray<ProjectId>) {
  const { read } = yield* Database;
  const counted = Array.isReadonlyArrayNonEmpty(ids)
    ? yield* read
        .select({
          projectId: projectTasks.projectId,
          tasks: count(),
          done: count(projectTasks.doneAt),
          waiting: sql<number>`count(*) filter (where ${projectTasks.isForCustomer} and ${projectTasks.doneAt} is null)::int`,
        })
        .from(projectTasks)
        .where(inArray(projectTasks.projectId, [...ids]))
        .groupBy(projectTasks.projectId)
    : [];
  return (id: ProjectId) =>
    Option.getOrElse(
      Array.findFirst(counted, (each) => each.projectId === id),
      () => ({ tasks: 0, done: 0, waiting: 0 }),
    );
});

/** Later than every day on which something is due. */
const never = sql`1000000`;
const placeOf = (day: SQLWrapper) => sql`coalesce(${dayNumber(day)}, ${never})`;

/** The projects that match, in the order that staff ask for. */
export const list = Effect.fn("ProjectList.list")(function* (filter: ProjectFilter) {
  const { read } = yield* Database;
  const which = yield* meant(filter);
  const order = ordered(ProjectOrder, filter, projects.id, {
    title: projects.title,
    customer: sql`coalesce(${customers.name}, '')`,
    dueOn: placeOf(projects.dueOn),
    begun: null,
  });
  const { entries, next } = order.partOf(
    yield* read
      .select({
        ...Struct.pick(getColumns(projects), ["id", "title", "dueOn", "createdAt", "terms", "billableId"]),
        status: Struct.pick(getColumns(projectStatuses), ["id", "name", "hue", "meaning"]),
        customer: { id: customers.id, name: customers.name },
        group: { name: customerGroups.name, hue: customerGroups.hue },
        money: currencies,
        assignee: { id: admins.id, name: admins.name },
        place: order.place,
      })
      .from(projects)
      .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
      .leftJoin(customers, eq(customers.id, projects.customerId))
      .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
      .leftJoin(currencies, eq(currencies.code, customers.currency))
      .leftJoin(admins, eq(admins.id, projects.assigneeId))
      .where(and(order.where, which))
      .orderBy(...order.orderBy)
      .limit(size + 1),
  );
  const ids = Array.map(entries, Struct.get("id"));
  const [work, tasksOf] = yield* Effect.all([workOn(ids), tasksIn(ids)]);

  /** What of a project is not billed yet, which nobody knows as long as an hour has no price. */
  const unbilledOf = Effect.fnUntraced(function* (
    { billableId, money, terms }: (typeof entries)[number],
    minutes: ReadonlyArray<number>,
  ) {
    if (money === null) return null;
    const currency = Struct.pick(money, ["code", "decimals"]);
    if (terms._tag === "Fixed") return billableId === null ? { amount: terms.amount, currency } : null;
    if (terms._tag !== "Hours" || Number.sumAll(minutes) === 0) return null;
    const rate = terms.rate ?? (yield* usualRate(money));
    return rate === null ? null : { amount: costOfTasks(minutes, rate), currency };
  });

  return {
    next,
    entries: yield* Effect.forEach(entries, (project) =>
      Effect.gen(function* () {
        const own = Array.filter(work, ({ projectId }) => projectId === project.id);
        const { done, tasks, waiting } = tasksOf(project.id);
        const { customer, group, status } = project;
        return {
          ...Struct.pick(project, ["id", "title", "assignee", "dueOn", "createdAt", "status"]),
          ...summed(own),
          customer: customer === null ? null : { ...customer, group },
          progress: { tasks, done },
          isWaiting: status.meaning !== "done" && waiting > 0,
          unbilled: yield* unbilledOf(project, Array.map(own, Struct.get("unbilled"))),
        } satisfies ProjectEntry;
      }),
    ),
  };
});

/** The IDs of the projects that match, the newest first. */
export const idsOf = Effect.fn("ProjectList.idsOf")(function* (filter: Asked, most: number) {
  const { read } = yield* Database;
  return yield* read
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
    .leftJoin(customers, eq(customers.id, projects.customerId))
    .where(yield* meant(filter))
    .orderBy(desc(projects.id))
    .limit(most);
});

type AskedTasks = Omit<ProjectTaskFilter, "before" | "order">;

const isTaskOf = (me: AdminId) => eq(projectTasks.assigneeId, me);

/** What a filter asks of tasks, which are those that are to be done on projects that go on. */
const meantTasks = Effect.fnUntraced(function* ({ due, holder, only, projectId, search }: AskedTasks) {
  yield* switchedOn;
  const { today } = yield* Office;
  const { id: me } = yield* self;
  return and(
    yield* isSeen,
    goesOn,
    isMissing(projectTasks.doneAt),
    only === "mine" ? isTaskOf(me) : undefined,
    holder === undefined ? undefined : holder === "customer" ? eq(projectTasks.isForCustomer, true) : isTaskOf(holder),
    projectId === undefined ? undefined : eq(projectTasks.projectId, projectId),
    due === undefined ? undefined : dueBy(projectTasks.dueOn, due, today),
    search === undefined ? undefined : matching(search, folded(sql`${projectTasks.title} || ' ' || ${projects.title}`)),
  );
});

/** What is still to be done on all projects, that which is due first before the rest. */
export const tasks = Effect.fn("ProjectList.tasks")(function* (filter: ProjectTaskFilter) {
  const { read } = yield* Database;
  const which = yield* meantTasks(filter);
  const order = ordered(ProjectTaskOrder, filter, projectTasks.id, { dueOn: placeOf(projectTasks.dueOn) });
  const { entries, next } = order.partOf(
    yield* read
      .select({
        ...Struct.pick(getColumns(projectTasks), ["id", "title", "isForCustomer", "dueOn"]),
        project: { id: projects.id, title: projects.title },
        assignee: { id: admins.id, name: admins.name },
        place: order.place,
      })
      .from(projectTasks)
      .innerJoin(projects, eq(projects.id, projectTasks.projectId))
      .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
      .leftJoin(admins, eq(admins.id, projectTasks.assigneeId))
      .where(and(order.where, which))
      .orderBy(...order.orderBy)
      .limit(size + 1),
  );
  const work = yield* workOn(Array.dedupe(Array.map(entries, ({ project }) => project.id)));
  return {
    next,
    entries: Array.map(entries, (task): ProjectTaskEntry => ({
      ...task,
      ...summed(Array.filter(work, ({ taskId }) => taskId === task.id)),
    })),
  };
});

/** The tasks that match, with what they are called and the projects that they are part of, the newest first. */
export const matchingTasks = Effect.fn("ProjectList.matchingTasks")(function* (filter: AskedTasks, most: number) {
  const { read } = yield* Database;
  return yield* read
    .select({ id: projectTasks.id, title: projectTasks.title, projectId: projectTasks.projectId })
    .from(projectTasks)
    .innerJoin(projects, eq(projects.id, projectTasks.projectId))
    .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
    .where(yield* meantTasks(filter))
    .orderBy(desc(projectTasks.id))
    .limit(most);
});

const having = (which: SQL | undefined) => sql<number>`(count(*) filter (where ${which ?? sql`true`}))::int`;

/** How many projects and tasks each view has by itself for the one who asks. */
export const counts = Effect.gen(function* () {
  yield* switchedOn;
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { id: me } = yield* self;
  const seen = yield* isSeen;
  const counted: ProjectCounts = yield* Effect.all({
    projects: known(
      first(
        read
          .select({
            unfinished: having(goesOn),
            mine: having(and(goesOn, isMine(projects, me))),
            waiting: having(standing.waiting),
            late: having(and(isWorkedOn, dueBy(projects.dueOn, "late", today))),
            unbilled: having(isUnbilled),
            finished: having(standing.finished),
          })
          .from(projects)
          .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
          .where(seen),
      ),
    ),
    tasks: known(
      first(
        read
          .select({
            all: having(undefined),
            mine: having(isTaskOf(me)),
            late: having(dueBy(projectTasks.dueOn, "late", today)),
            week: having(dueBy(projectTasks.dueOn, "week", today)),
          })
          .from(projectTasks)
          .innerJoin(projects, eq(projects.id, projectTasks.projectId))
          .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
          .where(and(seen, goesOn, isMissing(projectTasks.doneAt))),
      ),
    ),
  });
  return counted;
}).pipe(Effect.withSpan("ProjectList.counts"));
