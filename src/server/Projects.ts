/**
 * Work for customers: projects, their tasks, what staff say and keep about
 * them, and what they are linked to. Staff see the projects that they are
 * given, have a task of, or watch, and with a permission all of them.
 * Customers see their own as far as the operator shows them.
 */
import { and, type AnyColumn, count, eq, inArray, isNotNull, max, or, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Struct } from "effect";

import type { Activity, ProjectChange } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { costOf } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type {
  ActivityId,
  AdminId,
  CustomerId,
  ProjectFileId,
  ProjectId,
  ProjectTaskId,
  TaskListId,
  TicketId,
  InvoiceId,
} from "#domain/Ids";
import { convert } from "#domain/Money";
import { pageOf, size } from "#domain/Page";
import { grants, type Permission } from "#domain/Permission";
import {
  minutesBetween,
  type OwnProjectEntry,
  type OwnProjectView,
  type ProjectEdit,
  type ProjectEntry,
  type ProjectFilter,
  type ProjectInput,
  type ProjectMessageInput,
  type ProjectView,
  type TaskInput,
  type TaskListOfProject,
  type TaskOrder,
} from "#domain/Projects";
import type { ProjectField } from "#domain/Vocabulary";
import { projectStatusName } from "#localization/Statuses";

import { Actor } from "./Actor.ts";
import { type StoredFile, sending } from "./Attachments.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, naming } from "./database/Search.ts";
import { mailAdmin } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Logs from "./Logs.ts";
import * as Mentions from "./Mentions.ts";
import { Account, accountMoney, asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import { self } from "./Staff.ts";

const {
  invoiceItems,
  projectFiles,
  projectInvoices,
  projectMessages,
  projects,
  projectTasks,
  projectTickets,
  projectWatchers,
  taskLists,
  timeEntries,
} = tables;

/** A member of staff who works on projects, with what they may do. */
export interface Member {
  readonly id: AdminId;
  readonly permissions: ReadonlyArray<Permission>;
}

export type Project = typeof projects.$inferSelect;

/** Refuses whatever is done with projects while the operator has them switched off. */
export const switchedOn = Effect.gen(function* () {
  const { settings } = yield* Office;
  return settings.projects ? undefined : yield* refuse("projects_disabled");
});

/** Whether a project is one that someone is given, has a task of, or watches. */
const isMine = ({ assigneeId, id }: Readonly<Record<"assigneeId" | "id", AnyColumn>>, adminId: AdminId) =>
  or(
    eq(assigneeId, adminId),
    sql`exists (select from project_tasks as task where task.project_id = ${id} and task.assignee_id = ${adminId})`,
    sql`exists (select from project_watchers as watcher where watcher.project_id = ${id} and watcher.admin_id = ${adminId})`,
  );

const mine = (adminId: AdminId) => ({ RAW: (project: typeof projects) => given(isMine(project, adminId)) });

export const seenBy = ({ id, permissions }: Member) => (grants(permissions, "projects.all") ? {} : mine(id));

/** The same as a condition on the table of projects. Nothing is said if all of them are seen. */
export const isSeen = Effect.map(self, ({ id, permissions }) =>
  grants(permissions, "projects.all") ? undefined : isMine(projects, id),
);

const colleague = { columns: { id: true, name: true } } as const;
export const state = { columns: { id: true, name: true, hue: true, meaning: true } } as const;

/** Those who work on projects at all, by name. Only they can be given one, or be named in a message. */
const workers = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    orderBy: { name: "asc", id: "asc" },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
  });
  return pipe(
    found,
    Array.filter(({ role }) => grants(role.permissions, "projects")),
    Array.map(Struct.pick(["id", "name"])),
  );
});

export const colleagueList = workers.pipe(Effect.withSpan("Projects.colleagueList"));

/** Someone who works on projects, as a project or a task is given to them. */
export const worker = Effect.fnUntraced(function* (id: AdminId | null) {
  if (id === null) return null;
  return yield* Effect.fromOption(Array.findFirst(yield* workers, (each) => each.id === id)).pipe(
    Effect.mapError(() => new NotFound()),
  );
});

const watchersOf = Effect.fnUntraced(function* (id: ProjectId) {
  const writer = yield* Writer;
  const watching = yield* writer
    .select({ adminId: projectWatchers.adminId })
    .from(projectWatchers)
    .where(eq(projectWatchers.projectId, id));
  return Array.intersection(Array.map(watching, Struct.get("adminId")), Array.map(yield* workers, Struct.get("id")));
});

/** Has someone watch a project, such as whoever it or one of its tasks is given to. */
const addWatchers = Effect.fnUntraced(function* (projectId: ProjectId, adminIds: ReadonlyArray<AdminId | null>) {
  const writer = yield* Writer;
  const values = Array.map(Array.filter(adminIds, Predicate.isNotNull), (adminId) => ({ projectId, adminId }));
  if (Array.isReadonlyArrayNonEmpty(values)) {
    yield* writer.insert(projectWatchers).values(values).onConflictDoNothing();
  }
});

/** Writes into the log what has happened to a project, and tells those who watch it unless they did it, or hear of it otherwise. */
export const record = Effect.fnUntraced(function* (
  { customerId, id }: Pick<Project, "id" | "customerId">,
  activity: Activity,
  told: ReadonlyArray<AdminId> = [],
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  yield* audit(activity, customerId);
  const { id: activityId } = yield* known(
    writer.query.activities.findFirst({
      where: { RAW: ({ names }) => naming(names, [id]) },
      orderBy: { id: "desc" },
      columns: { id: true },
    }),
  );
  const others = Array.difference(yield* watchersOf(id), actor._tag === "Admin" ? [...told, actor.id] : told);
  yield* Effect.forEach(
    others,
    (adminId) => mailAdmin(adminId, { _tag: "StaffProjectNews", activityId, projectId: id }),
    {
      discard: true,
    },
  );
});

export const named = (project: Pick<Project, "id" | "title">) => ({ projectId: project.id, project: project.title });

/**
 * A project that a member of staff works on, locked until the operation ends,
 * so that changes to it happen one after the other.
 */
export const locked = Effect.fnUntraced(function* (id: ProjectId, member: Member) {
  yield* switchedOn;
  const writer = yield* Writer;
  const project = yield* asked(first(writer.select().from(projects).where(eq(projects.id, id)).for("update")));
  yield* asked(writer.query.projects.findFirst({ where: { id, ...seenBy(member) }, columns: { id: true } }));
  return project;
});

/** Refuses a change of what someone else has entered to whoever may not edit projects. */
export const ownOrEditor = (member: Member, adminIds: ReadonlyArray<AdminId | null>) =>
  Array.every(adminIds, (adminId) => adminId === member.id) || grants(member.permissions, "projects.edit")
    ? Effect.void
    : refuse("work_of_others");

/** Whether a ticket or an invoice may be linked to a project: they are for the same customer, or for none. */
const sameCustomer = (project: Pick<Project, "customerId">, customerId: CustomerId | null) =>
  project.customerId === customerId ? Effect.void : refuse("project_other_customer");

const statusOf = Effect.fnUntraced(function* (id: Project["status"]) {
  const { read } = yield* Database;
  return yield* asked(read.query.projectStatuses.findFirst({ where: { id }, ...state }));
});

const customerOf = Effect.fnUntraced(function* (id: CustomerId | null) {
  if (id === null) return null;
  const { read } = yield* Database;
  return yield* asked(read.query.customers.findFirst({ where: { id }, columns: { id: true, name: true } }));
});

/** What the fields of a project say, in the operator's words, for the log. */
const described = Effect.fnUntraced(function* (project: Project) {
  const wording = yield* officeWording;
  const [customer, status, assignee] = yield* Effect.all([
    customerOf(project.customerId),
    statusOf(project.status),
    worker(project.assigneeId).pipe(Effect.orElseSucceed(() => null)),
  ]);
  return {
    title: project.title,
    customer: customer?.name ?? null,
    status: projectStatusName(wording, status),
    assignee: assignee?.name ?? null,
    dueOn: project.dueOn === null ? null : wording.format.day(project.dueOn),
  } satisfies Record<ProjectField, string | null>;
});

/** Tasks from a list that the operator keeps, due so many days after today. */
const fromList = Effect.fnUntraced(function* (project: Project, taskListId: TaskListId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const list = yield* asked(writer.query.taskLists.findFirst({ where: { id: taskListId } }));
  const { last } = yield* known(
    first(
      writer
        .select({ last: max(projectTasks.position) })
        .from(projectTasks)
        .where(eq(projectTasks.projectId, project.id)),
    ),
  );
  const position = (last ?? -1) + 1;
  yield* writer.insert(projectTasks).values(
    Array.map(list.tasks, ({ days, title }, index) => ({
      projectId: project.id,
      title,
      position: position + index,
      dueOn: days === null ? null : CalendarDate.addDays(today, days),
    })),
  );
  return list;
});

export const create = Effect.fn("Projects.create")(function* (
  { taskListId, ticketId, ...input }: ProjectInput,
  member: Member,
) {
  yield* switchedOn;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const ticket = ticketId === null ? null : yield* asked(writer.query.tickets.findFirst({ where: { id: ticketId } }));
  if (ticket !== null) yield* sameCustomer(input, ticket.customerId);
  yield* customerOf(input.customerId);
  yield* statusOf(input.status);
  yield* worker(input.assigneeId);
  const project = yield* known(
    first(
      writer
        .insert(projects)
        .values({ ...input, createdAt: now })
        .returning(),
    ),
  );
  yield* addWatchers(project.id, [member.id, input.assigneeId]);
  if (ticket !== null) yield* writer.insert(projectTickets).values({ projectId: project.id, ticketId: ticket.id });
  if (taskListId !== null) yield* fromList(project, taskListId);
  yield* record(project, { _tag: "ProjectCreated", ...named(project) });
  return project.id;
});

/**
 * Work by the hour that a customer has accepted in a ticket: a project, or more of the one that the last such work in this
 * ticket has become, as long as it is open.
 */
export const agree = Effect.fn("Projects.agree")(function* (
  ticket: { readonly id: TicketId; readonly customerId: CustomerId | null },
  {
    assigneeId,
    limit,
    rate,
    ...about
  }: Record<"limit" | "rate", Amount.Amount> & Pick<ProjectInput, "assigneeId" | "dueOn" | "title">,
) {
  yield* switchedOn;
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { now } = yield* Office;
  const before = yield* read.query.projects.findFirst({
    where: {
      customerId: given(ticket.customerId ?? undefined),
      limit: { isNotNull: true },
      state: { meaning: "open" },
      tickets: { id: ticket.id },
    },
    orderBy: { id: "desc" },
  });
  if (before !== undefined) {
    yield* writer
      .update(projects)
      .set({ rate, limit: Amount.sum(before.limit ?? Amount.zero, limit), dueOn: about.dueOn ?? before.dueOn })
      .where(eq(projects.id, before.id));
    return yield* record(before, { _tag: "ProjectAgreed", ...named(before), amount: yield* accountMoney(limit) });
  }
  // Whoever has proposed it need not be somebody who works on projects.
  const own = yield* worker(assigneeId).pipe(
    Effect.map((found) => found?.id ?? null),
    Effect.orElseSucceed(() => null),
  );
  const project = yield* known(
    first(
      writer
        .insert(projects)
        .values({ ...about, customerId: ticket.customerId, assigneeId: own, rate, limit, createdAt: now })
        .returning(),
    ),
  );
  yield* addWatchers(project.id, [own]);
  yield* writer.insert(projectTickets).values({ projectId: project.id, ticketId: ticket.id });
  yield* record(project, { _tag: "ProjectCreated", ...named(project) });
  return yield* record(project, { _tag: "ProjectAgreed", ...named(project), amount: yield* accountMoney(limit) });
});

/** Whether the project has something of its customer that would be another's if it moved. */
const isBound = Effect.fnUntraced(function* (id: ProjectId) {
  const writer = yield* Writer;
  const bound = yield* writer
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.id, id),
        or(
          isNotNull(projects.limit),
          sql`exists (select from ${projectTickets} where ${projectTickets.projectId} = ${projects.id})`,
          sql`exists (select from ${projectInvoices} where ${projectInvoices.projectId} = ${projects.id})`,
          sql`exists (select from ${timeEntries} where ${timeEntries.projectId} = ${projects.id} and ${timeEntries.billableId} is not null)`,
        ),
      ),
    );
  return Array.isReadonlyArrayNonEmpty(bound);
});

export const edit = Effect.fn("Projects.edit")(function* (id: ProjectId, input: ProjectEdit, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  if (input.customerId !== project.customerId && (yield* isBound(id))) return yield* refuse("project_customer_linked");
  yield* customerOf(input.customerId);
  yield* statusOf(input.status);
  yield* worker(input.assigneeId);
  const before = yield* described(project);
  const changed = yield* known(first(writer.update(projects).set(input).where(eq(projects.id, id)).returning()));
  const now = yield* described(changed);
  if (input.assigneeId !== project.assigneeId) yield* addWatchers(id, [input.assigneeId]);
  const changes = Array.flatMap(
    ["title", "customer", "status", "assignee", "dueOn"] as const,
    (field): ReadonlyArray<ProjectChange> =>
      before[field] === now[field] ? [] : [{ field, from: before[field], to: now[field] }],
  );
  return Array.isReadonlyArrayNonEmpty(changes)
    ? yield* record(changed, { _tag: "ProjectEdited", ...named(changed), changes })
    : undefined;
});

/** Deletes a project with all that it has. Time that was billed keeps it. */
export const remove = Effect.fn("Projects.remove")(function* (id: ProjectId, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  yield* writer.delete(projects).where(eq(projects.id, id));
  yield* audit({ _tag: "ProjectDeleted", ...named(project) }, project.customerId);
});

export const watch = Effect.fn("Projects.watch")(function* (id: ProjectId, watches: boolean, member: Member) {
  const writer = yield* Writer;
  yield* locked(id, member);
  yield* watches
    ? addWatchers(id, [member.id])
    : writer
        .delete(projectWatchers)
        .where(and(eq(projectWatchers.projectId, id), eq(projectWatchers.adminId, member.id)));
});

export const taskOf = Effect.fnUntraced(function* (project: Project, taskId: ProjectTaskId) {
  const writer = yield* Writer;
  return yield* asked(writer.query.projectTasks.findFirst({ where: { id: taskId, projectId: project.id } }));
});

export const addTask = Effect.fn("Projects.addTask")(function* (id: ProjectId, input: TaskInput, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  yield* worker(input.assigneeId);
  const { last } = yield* known(
    first(
      writer
        .select({ last: max(projectTasks.position) })
        .from(projectTasks)
        .where(eq(projectTasks.projectId, id)),
    ),
  );
  const task = yield* known(
    first(
      writer
        .insert(projectTasks)
        .values({ ...input, projectId: id, position: (last ?? -1) + 1 })
        .returning(),
    ),
  );
  yield* addWatchers(id, [input.assigneeId]);
  yield* record(project, { _tag: "TaskAdded", ...named(project), projectTask: task.title });
  return task.id;
});

export const editTask = Effect.fn("Projects.editTask")(function* (
  id: ProjectId,
  taskId: ProjectTaskId,
  input: TaskInput,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const task = yield* taskOf(project, taskId);
  yield* worker(input.assigneeId);
  yield* writer.update(projectTasks).set(input).where(eq(projectTasks.id, taskId));
  if (input.assigneeId !== task.assigneeId) yield* addWatchers(id, [input.assigneeId]);
  yield* record(project, { _tag: "TaskEdited", ...named(project), projectTask: input.title });
});

/** Marks a task as done, or as not done after all. */
export const tick = Effect.fn("Projects.tick")(function* (
  id: ProjectId,
  taskId: ProjectTaskId,
  isDone: boolean,
  member: Member,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* locked(id, member);
  const task = yield* taskOf(project, taskId);
  if ((task.doneAt !== null) === isDone) return;
  yield* writer
    .update(projectTasks)
    .set({ doneAt: isDone ? now : null })
    .where(eq(projectTasks.id, taskId));
  yield* record(project, { _tag: isDone ? "TaskDone" : "TaskReopened", ...named(project), projectTask: task.title });
});

/** Removes a task. The time that was worked on it stays with the project. */
export const removeTask = Effect.fn("Projects.removeTask")(function* (
  id: ProjectId,
  taskId: ProjectTaskId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const task = yield* taskOf(project, taskId);
  yield* writer.delete(projectTasks).where(eq(projectTasks.id, taskId));
  yield* record(project, { _tag: "TaskRemoved", ...named(project), projectTask: task.title });
});

/** Puts the tasks in another order. Those that are not named, such as one that was just added, come after them. */
export const arrange = Effect.fn("Projects.arrange")(function* (id: ProjectId, { tasks }: TaskOrder, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const all = yield* writer
    .select({ id: projectTasks.id })
    .from(projectTasks)
    .where(eq(projectTasks.projectId, id))
    .orderBy(projectTasks.position, projectTasks.id);
  const existing = Array.map(all, Struct.get("id"));
  if (!Array.every(tasks, (task) => Array.contains(existing, task))) return yield* new NotFound();
  const order = [...tasks, ...Array.difference(existing, tasks)];
  yield* Effect.forEach(
    order,
    (taskId, position) => writer.update(projectTasks).set({ position }).where(eq(projectTasks.id, taskId)),
    { discard: true },
  );
  return yield* record(project, { _tag: "TasksArranged", ...named(project) });
});

/** Adds the tasks of a list that the operator keeps. */
export const takeList = Effect.fn("Projects.takeList")(function* (
  id: ProjectId,
  taskListId: TaskListId,
  member: Member,
) {
  const project = yield* locked(id, member);
  const list = yield* fromList(project, taskListId);
  yield* record(project, { _tag: "TaskListTaken", ...named(project), list: list.name });
});

/** Keeps the tasks of a project as a list for others, with their days as far after its beginning as they are. */
export const keepList = Effect.fn("Projects.keepList")(function* (
  id: ProjectId,
  { name }: TaskListOfProject,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const tasks = yield* writer.query.projectTasks.findMany({
    where: { projectId: id },
    orderBy: { position: "asc", id: "asc" },
  });
  if (!Array.isReadonlyArrayNonEmpty(tasks)) return yield* refuse("project_without_tasks");
  const { settings } = yield* Office;
  const begun = CalendarDate.ofInstant(DateTime.setZone(project.createdAt, settings.timeZone));
  const listId = yield* known(
    first(
      writer
        .insert(taskLists)
        .values({
          name,
          tasks: Array.map(tasks, ({ dueOn, title }) => ({
            title,
            days: dueOn === null ? null : Math.max(0, CalendarDate.daysUntil(begun, dueOn)),
          })),
        })
        .returning({ id: taskLists.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "taskList", name });
  return listId.id;
});

export const post = Effect.fn("Projects.post")(function* (
  id: ProjectId,
  { message, toCustomer }: ProjectMessageInput,
  member: Member,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* locked(id, member);
  if (toCustomer && project.customerId === null) return yield* refuse("project_without_customer");
  const { id: messageId } = yield* known(
    first(
      writer
        .insert(projectMessages)
        .values({ projectId: id, adminId: member.id, message, toCustomer, createdAt: now })
        .returning({ id: projectMessages.id }),
    ),
  );
  const mentioned = yield* Mentions.tell(
    { _tag: "StaffProjectMention", messageId },
    message,
    Array.filter(yield* workers, (each) => each.id !== member.id),
  );
  yield* addWatchers(id, mentioned);
  yield* record(project, { _tag: toCustomer ? "ProjectMessaged" : "ProjectNoted", ...named(project) }, mentioned);
  return messageId;
});

export const addFiles = Effect.fn("Projects.addFiles")(function* (
  id: ProjectId,
  files: ReadonlyArray<StoredFile>,
  member: Member,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* locked(id, member);
  if (!Array.isReadonlyArrayNonEmpty(files)) return;
  yield* writer
    .insert(projectFiles)
    .values(Array.map(files, (file) => ({ ...file, projectId: id, adminId: member.id, createdAt: now })));
  const { format } = yield* officeWording;
  yield* record(project, {
    _tag: "ProjectFileAdded",
    ...named(project),
    file: format.list(Array.map(files, Struct.get("name"))),
  });
});

const fileOf = Effect.fnUntraced(function* (projectId: ProjectId, fileId: ProjectFileId) {
  const { read } = yield* Database;
  return yield* asked(read.query.projectFiles.findFirst({ where: { id: fileId, projectId } }));
});

export const removeFile = Effect.fn("Projects.removeFile")(function* (
  id: ProjectId,
  fileId: ProjectFileId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const file = yield* fileOf(id, fileId);
  yield* ownOrEditor(member, [file.adminId]);
  yield* writer.delete(projectFiles).where(eq(projectFiles.id, fileId));
  yield* record(project, { _tag: "ProjectFileRemoved", ...named(project), file: file.name });
});

export const download = Effect.fn("Projects.download")(function* (
  id: ProjectId,
  fileId: ProjectFileId,
  member: Member,
) {
  yield* switchedOn;
  const { read } = yield* Database;
  yield* asked(read.query.projects.findFirst({ where: { id, ...seenBy(member) }, columns: { id: true } }));
  return yield* sending(yield* fileOf(id, fileId));
});

export const linkTicket = Effect.fn("Projects.linkTicket")(function* (
  id: ProjectId,
  ticketId: TicketId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const ticket = yield* asked(writer.query.tickets.findFirst({ where: { id: ticketId } }));
  yield* sameCustomer(project, ticket.customerId);
  yield* writer.insert(projectTickets).values({ projectId: id, ticketId }).onConflictDoNothing();
  yield* record(project, { _tag: "ProjectTicketLinked", ...named(project), ticket: ticket.number });
});

export const unlinkTicket = Effect.fn("Projects.unlinkTicket")(function* (
  id: ProjectId,
  ticketId: TicketId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const ticket = yield* asked(writer.query.tickets.findFirst({ where: { id: ticketId } }));
  yield* asked(
    first(
      writer
        .delete(projectTickets)
        .where(and(eq(projectTickets.projectId, id), eq(projectTickets.ticketId, ticketId)))
        .returning(),
    ),
  );
  yield* record(project, { _tag: "ProjectTicketUnlinked", ...named(project), ticket: ticket.number });
});

const invoiceNumberOf = (invoice: { readonly id: InvoiceId; readonly number: string | null }) =>
  invoice.number ?? `(${invoice.id})`;

export const linkInvoice = Effect.fn("Projects.linkInvoice")(function* (
  id: ProjectId,
  invoiceId: InvoiceId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const invoice = yield* asked(writer.query.invoices.findFirst({ where: { id: invoiceId } }));
  yield* sameCustomer(project, invoice.customerId);
  yield* writer.insert(projectInvoices).values({ projectId: id, invoiceId }).onConflictDoNothing();
  yield* record(project, { _tag: "ProjectInvoiceLinked", ...named(project), invoice: invoiceNumberOf(invoice) });
});

export const unlinkInvoice = Effect.fn("Projects.unlinkInvoice")(function* (
  id: ProjectId,
  invoiceId: InvoiceId,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const invoice = yield* asked(writer.query.invoices.findFirst({ where: { id: invoiceId } }));
  yield* asked(
    first(
      writer
        .delete(projectInvoices)
        .where(and(eq(projectInvoices.projectId, id), eq(projectInvoices.invoiceId, invoiceId)))
        .returning(),
    ),
  );
  yield* record(project, { _tag: "ProjectInvoiceUnlinked", ...named(project), invoice: invoiceNumberOf(invoice) });
});

/** How many tasks each of some projects has, and how many of them are done. */
const progressOf = Effect.fnUntraced(function* (ids: ReadonlyArray<ProjectId>) {
  const { read } = yield* Database;
  const counted = Array.isReadonlyArrayNonEmpty(ids)
    ? yield* read
        .select({ projectId: projectTasks.projectId, tasks: count(), done: count(projectTasks.doneAt) })
        .from(projectTasks)
        .where(inArray(projectTasks.projectId, ids))
        .groupBy(projectTasks.projectId)
    : [];
  return (id: ProjectId) =>
    Option.match(
      Array.findFirst(counted, (each) => each.projectId === id),
      { onNone: () => ({ tasks: 0, done: 0 }), onSome: ({ done, tasks }) => ({ tasks, done }) },
    );
});

/** The invoices with time of a project on them. */
const billedIn = (id: ProjectId) =>
  Effect.map(Database, ({ read }) =>
    read
      .select({ id: invoiceItems.invoiceId })
      .from(invoiceItems)
      .innerJoin(timeEntries, eq(timeEntries.billableId, invoiceItems.billableId))
      .where(eq(timeEntries.projectId, id)),
  );

export const list = Effect.fn("Projects.list")(function* (
  { before, customerId, invoiceId, only, search, state: meaning, ticketId }: ProjectFilter,
  member: Member,
) {
  yield* switchedOn;
  const { read } = yield* Database;
  const like = { ilike: containing(search ?? "") };
  const found = yield* read.query.projects.findMany({
    where: {
      AND: [
        seenBy(member),
        only === "mine" ? mine(member.id) : {},
        { id: after(before), customerId: given(customerId) },
        meaning === undefined ? {} : { state: { meaning } },
        search === undefined || search === "" ? {} : { OR: [{ title: like }, { tickets: { number: like } }] },
        ticketId === undefined ? {} : { tickets: { id: ticketId } },
        invoiceId === undefined
          ? {}
          : {
              OR: [
                { invoices: { id: invoiceId } },
                {
                  time: {
                    RAW: (entry) =>
                      sql`${entry.billableId} in (select ${invoiceItems.billableId} from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoiceId})`,
                  },
                },
              ],
            },
      ],
    },
    with: { customer: ofName, assignee: colleague, state },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const progress = yield* progressOf(Array.map(found, Struct.get("id")));
  return pageOf(
    Array.map(found, ({ assignee, createdAt, customer, dueOn, id, state: status, title }): ProjectEntry => ({
      id,
      title,
      customer,
      assignee,
      status,
      dueOn,
      progress: progress(id),
      createdAt,
    })),
  );
});

/** Minutes of time that has ended. */
export const minutesOf = (entries: ReadonlyArray<Pick<typeof timeEntries.$inferSelect, "startedAt" | "endedAt">>) =>
  Array.reduce(entries, 0, (sum, { endedAt, startedAt }) =>
    endedAt === null ? sum : sum + minutesBetween(startedAt, endedAt),
  );

/** What the time that was worked on a project has been billed as so far. */
export const billedFor = Effect.fnUntraced(function* (id: ProjectId) {
  const { read } = yield* Database;
  const own = read
    .select({ id: timeEntries.billableId })
    .from(timeEntries)
    .where(and(eq(timeEntries.projectId, id), isNotNull(timeEntries.billableId)));
  const found = yield* read.query.billables.findMany({
    where: { RAW: (billable) => inArray(billable.id, own) },
    columns: { worth: true },
  });
  return Amount.sumAll(Array.map(found, ({ worth }) => costOf(worth)));
});

export const view = Effect.fn("Projects.view")(function* (id: ProjectId, member: Member) {
  yield* switchedOn;
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const project = yield* asked(
    read.query.projects.findFirst({
      where: { id, ...seenBy(member) },
      with: {
        customer: { ...ofName, with: { ...ofName.with, money: true } },
        assignee: colleague,
        state,
        watchers: { ...colleague, orderBy: { name: "asc" } },
        tasks: { orderBy: { position: "asc", id: "asc" }, with: { assignee: colleague } },
        time: { orderBy: { startedAt: "desc", id: "desc" }, with: { admin: colleague } },
        messages: { orderBy: { id: "desc" }, with: { admin: colleague } },
        files: { orderBy: { id: "desc" }, with: { admin: colleague } },
        tickets: { columns: { id: true, number: true, subject: true }, with: { state }, orderBy: { id: "desc" } },
      },
    }),
  );
  const billed = yield* billedIn(id);
  const invoices = grants(member.permissions, "billing")
    ? yield* read.query.invoices.findMany({
        where: {
          OR: [
            { RAW: (invoice) => inArray(invoice.id, billed) },
            {
              RAW: (invoice) =>
                inArray(
                  invoice.id,
                  read
                    .select({ id: projectInvoices.invoiceId })
                    .from(projectInvoices)
                    .where(eq(projectInvoices.projectId, id)),
                ),
            },
          ],
        },
        columns: { id: true, number: true, status: true, issuedOn: true, total: true },
        orderBy: { issuedOn: "desc", id: "desc" },
      })
    : null;
  const linked = yield* read
    .select({ id: projectInvoices.invoiceId })
    .from(projectInvoices)
    .where(eq(projectInvoices.projectId, id));
  const { customer } = project;
  const [operator] = yield* Currencies.list;
  const money = customer === null ? null : customer.money;
  const currency = money === null ? null : { code: money.code, decimals: money.decimals };
  const usual =
    money === null || settings.projectRate === null || operator === undefined
      ? null
      : convert(settings.projectRate, operator, money);
  return {
    id,
    title: project.title,
    customer: customer === null ? null : Struct.pick(customer, ["id", "name", "group"]),
    assignee: project.assignee,
    status: project.state,
    dueOn: project.dueOn,
    progress: {
      tasks: project.tasks.length,
      done: Array.filter(project.tasks, (task) => task.doneAt !== null).length,
    },
    createdAt: project.createdAt,
    watchers: project.watchers,
    tasks: Array.map(project.tasks, (task) => ({
      ...Struct.pick(task, ["id", "title", "assignee", "dueOn", "doneAt"]),
      minutes: minutesOf(Array.filter(project.time, (entry) => entry.taskId === task.id)),
    })),
    time: Array.map(project.time, (entry) => ({
      ...Struct.pick(entry, ["id", "admin", "taskId", "startedAt", "endedAt", "billableId"]),
    })),
    messages: Array.map(project.messages, ({ admin, createdAt, id: messageId, message, toCustomer }) => ({
      id: messageId,
      author: admin,
      message,
      toCustomer,
      createdAt,
    })),
    files: Array.map(project.files, (file) => Struct.pick(file, ["id", "name", "size", "admin", "createdAt"])),
    tickets: grants(member.permissions, "support")
      ? Array.map(project.tickets, ({ state: status, ...ticket }) => ({ ...ticket, status }))
      : null,
    invoices:
      invoices === null || currency === null
        ? null
        : Array.map(invoices, ({ total, ...invoice }) => ({
            ...invoice,
            total: { amount: total, currency },
            isLinked: Array.some(linked, (each) => each.id === invoice.id),
          })),
    billing:
      currency === null
        ? null
        : {
            currency,
            rate: project.rate ?? usual,
            agreed: project.limit === null ? null : { limit: project.limit, billed: yield* billedFor(id) },
          },
  } satisfies ProjectView;
});

/** What has happened to a project, the latest first. */
export const log = Effect.fn("Projects.log")(function* (id: ProjectId, member: Member, before?: ActivityId) {
  yield* switchedOn;
  const { read } = yield* Database;
  yield* asked(read.query.projects.findFirst({ where: { id, ...seenBy(member) }, columns: { id: true } }));
  const found = yield* read.query.activities.findMany({
    ...Logs.entry,
    where: { id: after(before), RAW: ({ names }) => naming(names, [id]) },
    limit: size + 1,
  });
  return pageOf(Array.map(found, Logs.entryOf));
});

/** Whether customers see their projects at all: only if the operator keeps projects and shows them. */
const shownParts = Effect.gen(function* () {
  const { settings } = yield* Office;
  return settings.projects && settings.projectsShown !== null ? settings.projectsShown : yield* new NotFound();
});

/** The projects of the account, the newest first. */
export const ownList = Effect.fn("Projects.ownList")(function* (before?: ProjectId) {
  yield* shownParts;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.projects.findMany({
    where: { customerId: customer.id, id: after(before) },
    with: { state },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const progress = yield* progressOf(Array.map(found, Struct.get("id")));
  return pageOf(
    Array.map(found, ({ createdAt, dueOn, id, state: status, title }): OwnProjectEntry => ({
      id,
      title,
      status,
      dueOn,
      progress: progress(id),
      createdAt,
    })),
  );
});

export const ownView = Effect.fn("Projects.ownView")(function* (id: ProjectId) {
  const parts = yield* shownParts;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const shows = (part: (typeof parts)[number]) => Array.contains(parts, part);
  const project = yield* asked(
    read.query.projects.findFirst({
      where: { id, customerId: customer.id },
      with: {
        state,
        tasks: { orderBy: { position: "asc", id: "asc" } },
        time: {
          where: { endedAt: { isNotNull: true } },
          orderBy: { startedAt: "desc", id: "desc" },
          with: { admin: { columns: { name: true } }, task: { columns: { title: true } } },
        },
        files: { orderBy: { id: "desc" } },
        messages: {
          where: { toCustomer: true },
          orderBy: { id: "desc" },
          with: { admin: { columns: { name: true } } },
        },
      },
    }),
  );
  return {
    id,
    title: project.title,
    status: project.state,
    dueOn: project.dueOn,
    progress: {
      tasks: project.tasks.length,
      done: Array.filter(project.tasks, (task) => task.doneAt !== null).length,
    },
    createdAt: project.createdAt,
    tasks: shows("tasks")
      ? Array.map(project.tasks, (task) => Struct.pick(task, ["id", "title", "dueOn", "doneAt"]))
      : null,
    time: shows("time")
      ? Array.flatMap(project.time, ({ admin, endedAt, id: entryId, startedAt, task }) =>
          endedAt === null
            ? []
            : [{ id: entryId, name: admin?.name ?? null, task: task?.title ?? null, startedAt, endedAt }],
        )
      : null,
    files: shows("files")
      ? Array.map(project.files, (file) => Struct.pick(file, ["id", "name", "size", "createdAt"]))
      : null,
    messages: shows("messages")
      ? Array.map(project.messages, ({ admin, createdAt, id: messageId, message }) => ({
          id: messageId,
          name: admin?.name ?? null,
          message,
          createdAt,
        }))
      : null,
  } satisfies OwnProjectView;
});

/** A file of one of the customer's projects, if the operator shows them files. */
export const ownFile = Effect.fn("Projects.ownFile")(function* (id: ProjectId, fileId: ProjectFileId) {
  const parts = yield* shownParts;
  if (!Array.contains(parts, "files")) return yield* new NotFound();
  const { read } = yield* Database;
  const { customer } = yield* Account;
  yield* asked(read.query.projects.findFirst({ where: { id, customerId: customer.id }, columns: { id: true } }));
  return yield* sending(yield* fileOf(id, fileId));
});
