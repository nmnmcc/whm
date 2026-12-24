/**
 * Work for customers: projects, their tasks, what staff say and keep about
 * them, and what they are linked to. Staff see the projects that they are
 * given, have a task of, or watch, and with a permission all of them.
 * Customers see their own as far as the operator shows them.
 */
import { and, type AnyColumn, count, eq, inArray, isNotNull, max, or, sql, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Number, Option, Predicate, Record, String, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import type { Activity, ProjectChange } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { costOf, type Worth } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type {
  ActivityId,
  AdminId,
  BillableId,
  CustomerId,
  ProjectFileId,
  ProjectId,
  ProjectMessageId,
  ProjectTaskId,
  ServiceId,
  TaskListId,
  TicketId,
  InvoiceId,
} from "#domain/Ids";
import { convert, type Quoted } from "#domain/Money";
import { pageOf, size } from "#domain/Page";
import { grants, type Permission } from "#domain/Permission";
import {
  EntrySpan,
  laidOut,
  lastDay,
  limitOf,
  type OwnProjectEntry,
  type OwnProjectFilter,
  type OwnProjectMessage,
  type OwnProjectSummary,
  type OwnProjectView,
  type ProjectCosts,
  type ProjectEdit,
  type ProjectEntry,
  type ProjectFee,
  type ProjectFilter,
  type ProjectInput,
  type ProjectMessageInput,
  type ProjectPayer,
  type ProjectParts,
  ProjectTerms,
  type ProjectView,
  type ProjectWay,
  stateOfTask,
  type TaskAnswer,
  type TaskAnswerInput,
  type TaskInput,
  type TaskListOfProject,
  type TaskOrder,
} from "#domain/Projects";
import { ProjectField, type ProjectMeaning, ProjectPart } from "#domain/Vocabulary";
import { workdaysUntil } from "#domain/WorkTime";
import { purchaseName } from "#localization/Purchases";
import { projectStatusName } from "#localization/Statuses";

import { Actor, actingAdmin, contactId } from "./Actor.ts";
import { type StoredFile, sending } from "./Attachments.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, naming } from "./database/Search.ts";
import { mailAdmin, mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Logs from "./Logs.ts";
import * as Mentions from "./Mentions.ts";
import {
  Account,
  accountMoney,
  asked,
  audit,
  first,
  known,
  lockAccounts,
  ofAccount,
  Office,
  officeWording,
  withAccount,
} from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import { stillWorking, worker, workers } from "./ProjectStaff.ts";
import { ofName, ofService, serviceName } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import { self } from "./Staff.ts";
import * as TaskLists from "./TaskLists.ts";
import * as Taxes from "./Taxes.ts";

const {
  invoiceItems,
  projectFiles,
  projectInvoices,
  projectMessages,
  projects,
  projectStatuses,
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
  return yield* asked(
    read.query.customers.findFirst({ where: { id }, columns: { id: true, name: true }, with: { money: true } }),
  );
});

/** What an hour of work usually costs whoever pays in a currency. */
const usualRate = Effect.fnUntraced(function* (currency: Quoted) {
  const { settings } = yield* Office;
  return settings.projectRate === null ? null : yield* Currencies.local(settings.projectRate, currency);
});

/** In what and how much a customer pays for the hours of a project, unless staff say otherwise. */
export const payer = Effect.fn("Projects.payer")(function* (id: CustomerId) {
  yield* switchedOn;
  return yield* Effect.gen(function* () {
    const { currency } = yield* Account;
    return {
      currency: Struct.pick(currency, ["code", "decimals"]),
      rate: yield* usualRate(currency),
      prices: yield* TaskLists.prices(currency.code),
    } satisfies ProjectPayer;
  }).pipe(ofAccount(id));
});

/** The terms of a project for whoever pays it. An hour costs them from then on what it usually does, if nobody says more. */
const termsFor = Effect.fnUntraced(function* (terms: ProjectTerms, currency: Quoted | null) {
  if (terms._tag === "Free") return terms;
  if (terms._tag !== "Hours") return currency === null ? yield* refuse("project_without_customer") : terms;
  return { ...terms, rate: currency === null ? null : (terms.rate ?? (yield* usualRate(currency))) };
});

/** What a project costs somebody else, who may pay in another currency. */
const converted = (terms: ProjectTerms, from: Quoted, to: Quoted): ProjectTerms =>
  ProjectTerms.match(terms, {
    Fixed: (fixed) => ({ ...fixed, amount: convert(fixed.amount, from, to) }),
    Hours: ({ rate, ...hours }) => ({ ...hours, rate: rate === null ? null : convert(rate, from, to) }),
    Free: (free) => free,
    Ordered: (ordered) => ordered,
  });

/** A service of the customer that a project is for. */
const serviceOf = Effect.fnUntraced(function* (customerId: CustomerId | null, id: ServiceId | null) {
  if (id === null) return null;
  if (customerId === null) return yield* new NotFound();
  const { read } = yield* Database;
  return serviceName(yield* asked(read.query.services.findFirst({ ...ofService, where: { id, customerId } })));
});

/** What the fields of a project say, in the operator's words, for the log. */
/** What the customer of a project sees of it, if the operator shows customers their projects at all. */
const shownOf = Effect.fnUntraced(function* ({ shown }: Pick<Project, "shown">) {
  const { settings } = yield* Office;
  return Option.map(
    Option.fromNullishOr(settings.projects ? settings.projectsShown : null),
    (usual): ProjectParts => shown ?? usual,
  );
});

/** Whether the customer of a project sees a part of it. */
const isShown = (project: Pick<Project, "shown">, part: ProjectPart) =>
  Effect.map(shownOf(project), Option.exists(Array.contains(part)));

const described = Effect.fnUntraced(function* (project: Project) {
  const wording = yield* officeWording;
  const [customer, service, status, assignee] = yield* Effect.all([
    customerOf(project.customerId),
    serviceOf(project.customerId, project.serviceId),
    statusOf(project.status),
    worker(project.assigneeId).pipe(Effect.orElseSucceed(() => null)),
  ]);
  const { terms } = project;
  const { vocabulary } = wording.messages;
  const money = (amount: Amount.Amount | null) =>
    amount === null || customer === null ? null : wording.format.money({ amount, currency: customer.money });
  return {
    title: project.title,
    customer: customer?.name ?? null,
    status: projectStatusName(wording, status),
    assignee: assignee?.name ?? null,
    startsOn: wording.format.day(project.startsOn),
    dueOn: project.dueOn === null ? null : wording.format.day(project.dueOn),
    service: service === null ? null : purchaseName(wording, { _tag: "Service", ...service }),
    draft: project.draft,
    terms: vocabulary.projectTerms[terms._tag],
    price: money(terms._tag === "Fixed" ? terms.amount : null),
    rate: money(terms._tag === "Hours" ? terms.rate : null),
    invoicing: terms._tag === "Fixed" ? vocabulary.invoicing[terms.invoicing] : null,
    hours: project.hours === null ? null : wording.format.decimal(project.hours),
    shown: Option.match(yield* shownOf(project), {
      onNone: () => null,
      onSome: (parts) => wording.format.list(Array.map(parts, (part) => vocabulary.projectPart[part])),
    }),
  } satisfies Record<ProjectField, string | null>;
});

/** Writes into the log what has become of a project, field by field, if anything has. */
const recordChanges = Effect.fnUntraced(function* (before: Project, now: Project) {
  const [from, to] = yield* Effect.all([described(before), described(now)]);
  const changes = Array.flatMap(ProjectField.literals, (field): ReadonlyArray<ProjectChange> =>
    from[field] === to[field] ? [] : [{ field, from: from[field], to: to[field] }],
  );
  if (Array.isReadonlyArrayNonEmpty(changes)) yield* record(now, { _tag: "ProjectEdited", ...named(now), changes });
});

/** Bills the price of a project as its terms say, unless it was billed already or waits until the project is done. */
const billPrice = Effect.fnUntraced(function* (project: Project) {
  const { billableId, customerId, id, terms, title } = project;
  if (customerId === null || billableId !== null || terms._tag !== "Fixed") return;
  const { amount, invoicing } = terms;
  if (invoicing === "done" && (yield* statusOf(project.status)).meaning !== "done") return;
  yield* Effect.gen(function* () {
    const writer = yield* Writer;
    const [made] = yield* Renewals.charge(
      [{ description: title, worth: { _tag: "Fixed", amount }, taxable: true }],
      invoicing === "done" ? "now" : invoicing,
    );
    yield* writer.update(projects).set({ billableId: made }).where(eq(projects.id, id));
    yield* record(project, { _tag: "ProjectPriceBilled", ...named(project), amount: yield* accountMoney(amount) });
  }).pipe(withAccount(customerId));
});

/** Begins a project, which those see from then on who it or a task of it is given to. */
const begin = Effect.fnUntraced(function* (
  about: typeof projects.$inferInsert,
  {
    tasks = [],
    ticketId = null,
    watchers = [],
  }: {
    readonly tasks?: ReadonlyArray<Handed>;
    readonly ticketId?: TicketId | null;
    readonly watchers?: ReadonlyArray<AdminId>;
  },
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* known(
    first(
      writer
        .insert(projects)
        .values({ ...about, createdAt: now })
        .returning(),
    ),
  );
  yield* addWatchers(project.id, [...watchers, project.assigneeId]);
  if (ticketId !== null) yield* writer.insert(projectTickets).values({ projectId: project.id, ticketId });
  yield* Effect.forEach(tasks, (task, position) => insertTask(project, task, position), { discard: true });
  yield* record(project, { _tag: "ProjectCreated", ...named(project) });
  return project;
});

/** What a project costs as long as nobody says more: what the task list says with which it begins. */
const listedTerms = Effect.fnUntraced(function* (list: TaskLists.TaskList | null, currency: Quoted | null) {
  const way = list?.way ?? "Hours";
  if (way === "Free") return { _tag: way } satisfies ProjectTerms;
  // Without anybody who pays there is no price.
  if (list === null || way === "Hours" || currency === null) {
    return { _tag: "Hours", rate: null } satisfies ProjectTerms;
  }
  const listed = Array.findFirst(yield* TaskLists.prices(currency.code), ({ taskListId }) => taskListId === list.id);
  if (Option.isNone(listed)) return yield* refuse("project_without_price");
  return { _tag: way, amount: listed.value.price, invoicing: "done" } satisfies ProjectTerms;
});

export const create = Effect.fn("Projects.create")(function* (
  { costs, tasks, ticketId, ...input }: ProjectInput,
  member: Member,
) {
  yield* switchedOn;
  const writer = yield* Writer;
  if (costs !== null && !grants(member.permissions, "projects.bill")) return yield* refuse("costs_of_billing");
  if (input.customerId !== null) yield* lockAccounts([input.customerId]);
  const ticket = ticketId === null ? null : yield* asked(writer.query.tickets.findFirst({ where: { id: ticketId } }));
  if (ticket !== null) yield* sameCustomer(input, ticket.customerId);
  const { taskListId } = input;
  const list =
    taskListId === null ? null : yield* asked(writer.query.taskLists.findFirst({ where: { id: taskListId } }));
  const currency = (yield* customerOf(input.customerId))?.money ?? null;
  yield* statusOf(input.status);
  yield* worker(input.assigneeId);
  // What a ticket is about is what the work that comes from it is about, unless staff say otherwise.
  const serviceId = input.serviceId ?? ticket?.serviceId ?? null;
  yield* serviceOf(input.customerId, serviceId);
  const project = yield* begin(
    {
      ...input,
      serviceId,
      draft: input.draft?.href ?? null,
      terms: yield* termsFor(costs?.terms ?? (yield* listedTerms(list, currency)), currency),
      hours: costs?.hours ?? null,
    },
    {
      tasks: yield* Effect.forEach(tasks, (task) => handed({ ...input, shown: null }, task)),
      ticketId,
      watchers: [member.id],
    },
  );
  yield* billPrice(project);
  return project.id;
});

/** The tasks of a list for a project of somebody who does those that nobody else is given. */
const tasksOf = Effect.fnUntraced(function* (
  list: Pick<TaskLists.TaskList, "tasks">,
  startsOn: CalendarDate.CalendarDate,
  responsible: AdminId | null,
) {
  return yield* Effect.forEach(
    laidOut(list.tasks, startsOn, yield* ReplyTimes.rules),
    Effect.fnUntraced(function* ({ assigneeId, ...task }) {
      const own = yield* stillWorking(assigneeId);
      return { ...task, assigneeId: own ?? responsible, isForCustomer: false, checklist: [] } satisfies Handed;
    }),
  );
});

/**
 * Begins the projects that come with a service which its customer has ordered: one with each task list of its product.
 * They are paid with the order where the list has a price for them. An order that waited for staff again has them already.
 */
export const comeWith = Effect.fn("Projects.comeWith")(function* (serviceId: ServiceId) {
  const { settings, today } = yield* Office;
  const { currency, customer } = yield* Account;
  const { read } = yield* Database;
  const { productId, projects: begun } = yield* known(
    read.query.services.findFirst({
      where: { id: serviceId },
      columns: { productId: true },
      with: { projects: { columns: { id: true }, where: { taskListId: { isNotNull: true } } } },
    }),
  );
  if (!settings.projects || productId === null || Array.isReadonlyArrayNonEmpty(begun)) return;
  const rate = yield* usualRate(currency);
  yield* Effect.forEach(
    yield* TaskLists.ofProduct(productId),
    Effect.fnUntraced(function* (list) {
      const assigneeId = yield* TaskLists.holderOf(list);
      const tasks = yield* tasksOf(list, today, assigneeId);
      const terms = {
        Fixed: { _tag: "Ordered" },
        Hours: { _tag: "Hours", rate },
        Free: { _tag: "Free" },
      } as const satisfies Record<ProjectWay, ProjectTerms>;
      yield* begin(
        {
          title: list.name,
          customerId: customer.id,
          assigneeId,
          serviceId,
          taskListId: list.id,
          startsOn: today,
          dueOn: lastDay(Array.map(tasks, Struct.get("dueOn"))),
          terms: terms[list.way],
        },
        { tasks },
      );
    }),
    { discard: true },
  );
});

/**
 * Work by the hour that a customer has accepted in a ticket: a project, or more hours on the one that such work in this
 * ticket has become, as long as it is open. Hours at another rate are a project of their own, as each is billed at the
 * rate that was accepted for it.
 */
export const agree = Effect.fn("Projects.agree")(function* (
  ticket: { readonly id: TicketId; readonly customerId: CustomerId | null; readonly serviceId: ServiceId | null },
  {
    assigneeId,
    hours,
    rate,
    ...about
  }: Omit<Extract<Worth, { readonly _tag: "Hours" }>, "_tag"> & Pick<ProjectInput, "assigneeId" | "dueOn" | "title">,
) {
  yield* switchedOn;
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { today } = yield* Office;
  const amount = yield* accountMoney(costOf({ _tag: "Hours", hours, rate }));
  const going = yield* read.query.projects.findMany({
    where: {
      customerId: given(ticket.customerId ?? undefined),
      hours: { isNotNull: true },
      state: { meaning: "open" },
      tickets: { id: ticket.id },
    },
    orderBy: { id: "desc" },
  });
  const before = Array.findFirst(going, ({ terms }) => terms._tag === "Hours" && terms.rate === rate);
  if (Option.isSome(before)) {
    const project = before.value;
    yield* writer
      .update(projects)
      .set({
        // Hours have two decimals, which adding them must not blur.
        hours: Number.round((project.hours ?? 0) + hours, 2),
        dueOn: about.dueOn ?? project.dueOn,
      })
      .where(eq(projects.id, project.id));
    return yield* record(project, { _tag: "ProjectAgreed", ...named(project), amount });
  }
  const project = yield* begin(
    {
      ...about,
      ...Struct.pick(ticket, ["customerId", "serviceId"]),
      // Whoever has proposed it need not be somebody who works on projects.
      assigneeId: yield* stillWorking(assigneeId),
      // They may accept only after the day on which it was to be done.
      startsOn: CalendarDate.min(today, about.dueOn ?? today),
      terms: { _tag: "Hours", rate },
      hours,
    },
    { ticketId: ticket.id },
  );
  return yield* record(project, { _tag: "ProjectAgreed", ...named(project), amount });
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
          isNotNull(projects.billableId),
          sql`${projects.terms} ->> '_tag' = 'Ordered'`,
          sql`exists (select from ${projectTickets} where ${projectTickets.projectId} = ${projects.id})`,
          sql`exists (select from ${projectInvoices} where ${projectInvoices.projectId} = ${projects.id})`,
          sql`exists (select from ${timeEntries} where ${timeEntries.projectId} = ${projects.id} and ${timeEntries.billableId} is not null)`,
        ),
      ),
    );
  return Array.isReadonlyArrayNonEmpty(bound);
});

/** The terms of a project that is for another customer now. It is worth as much to them, but nothing is without anybody. */
const termsOfNext = Effect.fnUntraced(function* (project: Project, currency: Quoted | null) {
  const { terms } = project;
  const former = (yield* customerOf(project.customerId))?.money ?? null;
  if (former !== null && currency !== null) return converted(terms, former, currency);
  return yield* termsFor(terms, currency);
});

/** The customer of a project, who is locked before the project is. */
const payerOf = Effect.fnUntraced(function* (id: ProjectId, member: Member) {
  const { read } = yield* Database;
  const { customerId } = yield* asked(
    read.query.projects.findFirst({ where: { id, ...seenBy(member) }, columns: { customerId: true } }),
  );
  if (customerId !== null) yield* lockAccounts([customerId]);
  return customerId;
});

export const edit = Effect.fn("Projects.edit")(function* (
  id: ProjectId,
  { draft, ...input }: ProjectEdit,
  member: Member,
) {
  const writer = yield* Writer;
  const former = yield* payerOf(id, member);
  const { customerId = former } = input;
  if (customerId !== null && customerId !== former) yield* lockAccounts([customerId]);
  const project = yield* locked(id, member);
  yield* sameCustomer(project, former);
  const isOthers = customerId !== former;
  if (isOthers && (yield* isBound(id))) return yield* refuse("project_customer_linked");
  const customer = yield* customerOf(customerId);
  const { assigneeId, status: statusId } = { ...project, ...input };
  // The service of one customer is not that of another.
  const { serviceId = isOthers ? null : project.serviceId } = input;
  const status = yield* statusOf(statusId);
  if (assigneeId !== project.assigneeId) yield* worker(assigneeId);
  if (isOthers || serviceId !== project.serviceId) yield* serviceOf(customerId, serviceId);
  const changed = yield* known(
    first(
      writer
        .update(projects)
        .set({
          ...input,
          serviceId,
          ...(draft === undefined ? {} : { draft: draft?.href ?? null }),
          terms: isOthers ? yield* termsOfNext(project, customer?.money ?? null) : project.terms,
        })
        .where(eq(projects.id, id))
        .returning(),
    ),
  );
  if (assigneeId !== project.assigneeId) yield* addWatchers(id, [assigneeId]);
  yield* recordChanges(project, changed);
  const isJustDone = status.meaning === "done" && (yield* statusOf(project.status)).meaning !== "done";
  return isJustDone ? yield* billPrice(changed) : undefined;
});

/** Says what a project costs its customer. A price is billed at once, unless it waits until the project is done. */
export const setCosts = Effect.fn("Projects.setCosts")(function* (
  id: ProjectId,
  { hours, terms }: ProjectCosts,
  member: Member,
) {
  const writer = yield* Writer;
  const customerId = yield* payerOf(id, member);
  const project = yield* locked(id, member);
  yield* sameCustomer(project, customerId);
  const customer = yield* customerOf(customerId);
  const changed = yield* known(
    first(
      writer
        .update(projects)
        .set({ terms: yield* termsFor(terms, customer?.money ?? null), hours })
        .where(eq(projects.id, id))
        .returning(),
    ),
  );
  yield* recordChanges(project, changed);
  yield* billPrice(changed);
});

/** Says whether the customer of a project sees a part of it. The tasks stay in sight as long as one waits for them. */
export const show = Effect.fn("Projects.show")(function* (
  id: ProjectId,
  part: ProjectPart,
  shows: boolean,
  member: Member,
) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const project = yield* locked(id, member);
  if (project.customerId === null) return yield* refuse("project_without_customer");
  if (part === "tasks" && !shows) {
    const waiting = yield* writer.query.projectTasks.findFirst({
      where: { projectId: id, isForCustomer: true, doneAt: { isNull: true } },
      columns: { id: true },
    });
    if (waiting !== undefined) return yield* refuse("task_waiting");
  }
  const so = project.shown ?? settings.projectsShown ?? [];
  const shown = Array.filter(ProjectPart.literals, (each) => (each === part ? shows : Array.contains(so, each)));
  yield* writer.update(projects).set({ shown }).where(eq(projects.id, id));
  return yield* recordChanges(project, { ...project, shown });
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

/** Whom a task is given to. The customer only gets one that they can see. */
const holderOf = Effect.fnUntraced(function* (
  { customerId, shown }: Pick<Project, "customerId" | "shown">,
  { assigneeId }: Pick<TaskInput, "assigneeId">,
) {
  if (assigneeId !== "customer") {
    yield* worker(assigneeId);
    return { assigneeId, isForCustomer: false };
  }
  if (customerId === null || !(yield* isShown({ shown }, "tasks"))) return yield* refuse("task_unseen");
  return { assigneeId: null, isForCustomer: true };
});

/** A task and whom it is given to, which may be the customer. */
type Handed = Omit<TaskInput, "assigneeId"> & Effect.Success<ReturnType<typeof holderOf>>;

const handed = (project: Pick<Project, "customerId" | "shown">, task: TaskInput) =>
  Effect.map(holderOf(project, task), (holder): Handed => ({ ...task, ...holder }));

/** Tells the customer that a task waits for them. */
const askCustomer = ({ customerId }: Project, taskId: ProjectTaskId) =>
  customerId === null ? Effect.void : mailCustomer(customerId, { _tag: "TaskWaiting", taskId });

const insertTask = Effect.fnUntraced(function* (project: Project, input: Handed, position: number) {
  const writer = yield* Writer;
  const task = yield* known(
    first(
      writer
        .insert(projectTasks)
        .values({ ...input, projectId: project.id, position })
        .returning(),
    ),
  );
  yield* addWatchers(project.id, [task.assigneeId]);
  if (task.isForCustomer) yield* askCustomer(project, task.id);
  return task;
});

/** The place behind all tasks that a project has. */
const nextPosition = Effect.fnUntraced(function* (projectId: ProjectId) {
  const writer = yield* Writer;
  const { last } = yield* known(
    first(
      writer
        .select({ last: max(projectTasks.position) })
        .from(projectTasks)
        .where(eq(projectTasks.projectId, projectId)),
    ),
  );
  return (last ?? -1) + 1;
});

export const addTask = Effect.fn("Projects.addTask")(function* (id: ProjectId, input: TaskInput, member: Member) {
  const project = yield* locked(id, member);
  const task = yield* insertTask(project, yield* handed(project, input), yield* nextPosition(id));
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
  const holder = yield* holderOf(project, input);
  yield* writer
    .update(projectTasks)
    .set({ ...input, ...holder })
    .where(eq(projectTasks.id, taskId));
  if (holder.assigneeId !== task.assigneeId) yield* addWatchers(id, [holder.assigneeId]);
  if (holder.isForCustomer && !task.isForCustomer && task.doneAt === null) yield* askCustomer(project, taskId);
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
  if (task.isForCustomer && !isDone) yield* askCustomer(project, taskId);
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

/** Takes the tasks of a list, due so many working days after the project begins, or after today if it has begun. */
export const takeList = Effect.fn("Projects.takeList")(function* (
  id: ProjectId,
  taskListId: TaskListId,
  member: Member,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const project = yield* locked(id, member);
  const list = yield* asked(writer.query.taskLists.findFirst({ where: { id: taskListId } }));
  const position = yield* nextPosition(id);
  const tasks = yield* tasksOf(list, CalendarDate.max(project.startsOn, today), project.assigneeId);
  yield* Effect.forEach(tasks, (task, index) => insertTask(project, task, position + index), { discard: true });
  yield* record(project, { _tag: "TaskListTaken", ...named(project), list: list.name });
});

/** Keeps the tasks of a project as a list for others, with their days as many working days after its beginning as they are. */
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
  const time = yield* ReplyTimes.rules;
  const listId = yield* known(
    first(
      writer
        .insert(taskLists)
        .values({
          name,
          tasks: Array.map(tasks, ({ assigneeId, dueOn, title }) => ({
            title,
            days: dueOn === null ? null : workdaysUntil(time, project.startsOn, dueOn),
            assigneeId: assigneeId === project.assigneeId ? null : assigneeId,
          })),
        })
        .returning({ id: taskLists.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "taskList", name });
  return listId.id;
});

/** Keeps what somebody writes about a project, and as whom they do so. */
const keep = Effect.fnUntraced(function* (
  { id: projectId }: Project,
  written: Pick<typeof projectMessages.$inferInsert, "answer" | "isStaff" | "message" | "toCustomer">,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id } = yield* known(
    first(
      writer
        .insert(projectMessages)
        .values({
          ...written,
          projectId,
          adminId: yield* actingAdmin,
          contactId: contactId(yield* Actor),
          createdAt: now,
        })
        .returning({ id: projectMessages.id }),
    ),
  );
  return id;
});

/** Puts files into a project, for the staff or for the customer, by themselves or with a message. */
const enclose = Effect.fnUntraced(function* (
  project: Project,
  files: ReadonlyArray<StoredFile>,
  { isStaff, messageId = null }: { readonly isStaff: boolean; readonly messageId?: ProjectMessageId | null },
) {
  if (!Array.isReadonlyArrayNonEmpty(files)) return;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const who = { isStaff, messageId, adminId: yield* actingAdmin, contactId: contactId(yield* Actor) };
  yield* writer
    .insert(projectFiles)
    .values(Array.map(files, (file) => ({ ...file, ...who, projectId: project.id, createdAt: now })));
  const { format } = yield* officeWording;
  yield* record(project, {
    _tag: "ProjectFileAdded",
    ...named(project),
    file: format.list(Array.map(files, Struct.get("name"))),
  });
});

export const post = Effect.fn("Projects.post")(function* (
  id: ProjectId,
  { message, toCustomer }: ProjectMessageInput,
  files: ReadonlyArray<StoredFile>,
  member: Member,
) {
  const project = yield* locked(id, member);
  const { customerId } = project;
  if (toCustomer && customerId === null) return yield* refuse("project_without_customer");
  const messageId = yield* keep(project, { isStaff: true, message, toCustomer });
  yield* enclose(project, files, { isStaff: true, messageId });
  if (toCustomer && customerId !== null && (yield* isShown(project, "messages"))) {
    yield* mailCustomer(customerId, { _tag: "ProjectMessage", messageId });
  }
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
  yield* enclose(yield* locked(id, member), files, { isStaff: true });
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

/** What the time that was worked on projects, and their prices, were billed as. */
const billedItems = (projectId: SQLWrapper) =>
  sql`(select ${timeEntries.billableId} from ${timeEntries} where ${timeEntries.projectId} = ${projectId}
    union select ${projects.billableId} from ${projects} where ${projects.id} = ${projectId})`;

/** The invoices with the price or time of a project on them. */
const billedIn = (id: ProjectId) =>
  Effect.map(Database, ({ read }) =>
    read
      .select({ id: invoiceItems.invoiceId })
      .from(invoiceItems)
      .where(inArray(invoiceItems.billableId, billedItems(sql`${id}::uuid`))),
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
                { billable: { lines: { invoiceId } } },
                { time: { billable: { lines: { invoiceId } } } },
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

type Entry = typeof timeEntries.$inferSelect;

/** Minutes of time that has ended. */
export const minutesOf = (entries: ReadonlyArray<Pick<Entry, "minutes">>): number =>
  Number.sumAll(Array.map(entries, ({ minutes }) => minutes ?? 0));

/** When somebody has worked, as it is shown. */
const spanOf = ({ minutes, startedAt, workedOn }: Entry): EntrySpan => {
  if (startedAt === null) return EntrySpan.cases.Day.make({ day: workedOn, minutes: minutes ?? 0 });
  return minutes === null
    ? EntrySpan.cases.Running.make({ startedAt })
    : EntrySpan.cases.Clock.make({ startedAt, endedAt: DateTime.add(startedAt, { minutes }) });
};

/** When an account gets its next invoice, and which taxes it pays. */
const payment = Effect.gen(function* () {
  const { taxes } = yield* Taxes.ofAccount((yield* Account).customer);
  return { taxes, nextInvoiceOn: yield* Outlook.nextInvoiceOn };
});

/** What falls on each entry of what it was billed as, together with others of its task. */
const billedAs = (
  time: ReadonlyArray<Entry & { readonly billable: { readonly id: BillableId; readonly worth: Worth } | null }>,
) => {
  const billed = Array.flatMap(time, ({ billable: item, id, minutes }) =>
    item === null ? [] : [{ id, item, minutes: minutes ?? 0 }],
  );
  return Record.fromEntries(
    Array.flatMap(Record.values(Array.groupBy(billed, ({ item }): string => item.id)), (together) => {
      const { id: billableId, worth } = together[0].item;
      const amounts = Amount.allocate(costOf(worth), Array.map(together, Struct.get("minutes")));
      return Array.zipWith(together, amounts, ({ id }, amount) => [id, { billableId, amount }] as const);
    }),
  );
};

const billable = { columns: { id: true, worth: true } } as const;
const latest = { workedOn: "desc", startedAt: "desc", id: "desc" } as const;

/** What was billed on some projects so far, and for how much time. */
export const billedOf = Effect.fnUntraced(function* (ids: ReadonlyArray<ProjectId>) {
  const { read } = yield* Database;
  const found = yield* read.query.projects.findMany({
    where: { id: { in: [...ids] } },
    columns: { id: true },
    with: { billable, time: { where: { billableId: { isNotNull: true } }, with: { billable } } },
  });
  return (id: ProjectId) => {
    const own = Array.filter(found, (project) => project.id === id);
    const time = Array.flatMap(own, (project) => project.time);
    const billables = Array.flatMap([...own, ...time], (each) => Array.fromNullishOr(each.billable));
    // The time of a task is one item, however often somebody worked on it.
    const items = Array.dedupeWith(billables, (one, other) => one.id === other.id);
    return {
      billed: Amount.sumAll(Array.map(items, ({ worth }) => costOf(worth))),
      items: items.length,
      minutes: minutesOf(time),
    };
  };
});

const ofAuthor = { admin: { columns: { name: true } }, contact: { columns: { name: true } } } as const;

interface Entered {
  readonly isStaff: boolean;
  readonly admin: { readonly name: string } | null;
  readonly contact: { readonly name: string | null } | null;
}

/** Who has made an entry of a project. The account itself is its owner. */
const authorOf = (
  { admin, contact, isStaff }: Entered,
  customer: { readonly name: string } | null,
): Pick<ProjectView["messages"][number], "isStaff" | "name"> => ({
  isStaff,
  name: (isStaff ? admin : (contact ?? customer))?.name ?? null,
});

const writtenBy =
  (customer: { readonly name: string } | null) => (message: Entered & typeof projectMessages.$inferSelect) => ({
    ...Struct.pick(message, ["id", "message", "answer", "createdAt"]),
    ...authorOf(message, customer),
  });

const addedBy = (customer: { readonly name: string } | null) => (file: Entered & typeof projectFiles.$inferSelect) => ({
  ...Struct.pick(file, ["id", "name", "size", "createdAt"]),
  by: authorOf(file, customer),
});

export const view = Effect.fn("Projects.view")(function* (id: ProjectId, member: Member) {
  yield* switchedOn;
  const { read } = yield* Database;
  const project = yield* asked(
    read.query.projects.findFirst({
      where: { id, ...seenBy(member) },
      with: {
        customer: { ...ofName, with: { ...ofName.with, money: true } },
        assignee: colleague,
        service: ofService,
        state,
        watchers: { ...colleague, orderBy: { name: "asc" } },
        tasks: { orderBy: { position: "asc", id: "asc" }, with: { assignee: colleague } },
        time: { orderBy: latest, with: { admin: colleague, billable } },
        messages: { orderBy: { id: "desc" }, with: ofAuthor },
        files: { orderBy: { id: "desc" }, with: { ...ofAuthor, message: { columns: { toCustomer: true } } } },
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
  const { customer, terms } = project;
  const money = customer === null ? null : customer.money;
  const currency = money === null ? null : Struct.pick(money, ["code", "decimals"]);
  const { billed: worth, items } = (yield* billedOf([id]))(id);
  const shares = billedAs(project.time);
  return {
    id,
    title: project.title,
    customer: customer === null ? null : Struct.pick(customer, ["id", "name", "group"]),
    assignee: project.assignee,
    status: project.state,
    startsOn: project.startsOn,
    dueOn: project.dueOn,
    service: project.service === null ? null : serviceName(project.service),
    draft: project.draft,
    shown: customer === null ? null : Option.getOrNull(yield* shownOf(project)),
    progress: {
      tasks: project.tasks.length,
      done: Array.filter(project.tasks, (task) => task.doneAt !== null).length,
    },
    createdAt: project.createdAt,
    watchers: project.watchers,
    tasks: Array.map(project.tasks, (task) => ({
      ...Struct.pick(task, ["id", "title", "assignee", "isForCustomer", "checklist", "dueOn", "doneAt"]),
      minutes: minutesOf(Array.filter(project.time, (entry) => entry.taskId === task.id)),
    })),
    time: Array.map(project.time, (entry) => ({
      ...Struct.pick(entry, ["id", "admin", "taskId", "note", "isCharged"]),
      span: spanOf(entry),
      billed: Option.getOrNull(Record.get(shares, entry.id)),
    })),
    messages: Array.map(project.messages, (message) => ({
      ...writtenBy(customer)(message),
      toCustomer: message.toCustomer,
      files: Array.map(
        Array.filter(project.files, (file) => file.messageId === message.id),
        Struct.pick(["id", "name", "size"]),
      ),
    })),
    files: Array.map(project.files, (file) => ({
      ...addedBy(customer)(file),
      adminId: file.adminId,
      isNote: file.message?.toCustomer === false,
    })),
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
    costs: { terms, hours: project.hours },
    billing:
      customer === null || money === null || currency === null
        ? null
        : {
            currency,
            rate: (terms._tag === "Hours" ? terms.rate : null) ?? (yield* usualRate(money)),
            billed: worth,
            items,
            isPriceBilled: project.billableId !== null,
            ...(yield* ofAccount(customer.id)(payment)),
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

/** What a customer sees of a project. There are none for them if the operator shows no projects. */
const partsFor = (project: Pick<Project, "shown">) =>
  Effect.flatMap(
    shownOf(project),
    Option.match({ onNone: () => Effect.fail(new NotFound()), onSome: (parts) => Effect.succeed(parts) }),
  );

/** Goes on only if the operator shows customers their projects. */
const shownToCustomers = Effect.asVoid(partsFor({ shown: null }));

/** Whether a project goes on, which then comes before those that are done. */
const goesOn = (status: AnyColumn) =>
  sql`(select ${projectStatuses.meaning} = 'open' from ${projectStatuses} where ${projectStatuses.id} = ${status})`;

const lastSeen = alias(projects, "last_seen");

/** What a customer reads of a project in the list of theirs and on its page. */
const ofOwn = {
  state,
  assignee: { columns: { name: true } },
  service: ofService,
  tasks: { orderBy: { position: "asc", id: "asc" }, with: { assignee: { columns: { name: true } } } },
} as const;

/** The same of some projects as the customer reads it. */
const ownEntries = Effect.fnUntraced(function* (ids: ReadonlyArray<ProjectId>) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const billed = yield* billedOf(ids);
  const { settings } = yield* Office;
  const money = yield* asked(
    read.query.currencies.findFirst({ where: { code: customer.currency }, columns: { code: true, decimals: true } }),
  );
  const feeOf = ({ hours, id, terms }: Project): ProjectFee | null => {
    const fee = {
      currency: money,
      price: ProjectTerms.match(terms, {
        Fixed: ({ amount }) => amount,
        Hours: () => null,
        Free: () => Amount.zero,
        // What they have ordered says what it costs.
        Ordered: () => null,
      }),
      rate: terms._tag === "Hours" ? terms.rate : null,
      limit: limitOf({ hours, terms }),
      ...Struct.pick(billed(id), ["billed", "minutes"]),
    };
    return fee.price === null && fee.rate === null && fee.billed === Amount.zero ? null : fee;
  };
  return (project: OwnProject): OwnProjectEntry => ({
    ...Struct.pick(project, ["id", "title", "startsOn", "dueOn"]),
    assignee: project.assignee?.name ?? null,
    service: project.service === null ? null : serviceName(project.service),
    status: project.state,
    progress: {
      tasks: project.tasks.length,
      done: Array.filter(project.tasks, (task) => task.doneAt !== null).length,
    },
    waiting: Array.contains(project.shown ?? settings.projectsShown ?? [], "tasks")
      ? Array.map(
          Array.filter(project.tasks, (task) => task.isForCustomer && task.doneAt === null),
          Struct.pick(["id", "title", "dueOn"]),
        )
      : [],
    fee: feeOf(project),
  });
});

const findOwn = Effect.fnUntraced(function* ({ before, state: meaning }: OwnProjectFilter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.projects.findMany({
    where: {
      customerId: customer.id,
      ...(meaning === undefined ? {} : { state: { meaning } }),
      ...(before === undefined
        ? {}
        : {
            RAW: ({ id, status }) =>
              sql`(${goesOn(status)}, ${id}) < (select ${goesOn(lastSeen.status)}, ${lastSeen.id} from ${projects} as "last_seen" where ${lastSeen.id} = ${before})`,
          }),
    },
    with: ofOwn,
    orderBy: ({ id, status }, { desc }) => [desc(goesOn(status)), desc(id)],
    limit: size + 1,
  });
});
type OwnProject = Effect.Success<ReturnType<typeof findOwn>>[number];

/** The projects of the account: those that go on, then those that are done, each the newest first. */
export const ownList = Effect.fn("Projects.ownList")(function* (filter: OwnProjectFilter) {
  yield* shownToCustomers;
  const found = yield* findOwn(filter);
  return pageOf(Array.map(found, yield* ownEntries(Array.map(found, Struct.get("id")))));
});

/** How many projects of the account go on, and how many are done. */
export const ownSummary = Effect.gen(function* () {
  yield* shownToCustomers;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const counted = yield* read
    .select({ meaning: projectStatuses.meaning, projects: count() })
    .from(projects)
    .innerJoin(projectStatuses, eq(projectStatuses.id, projects.status))
    .where(eq(projects.customerId, customer.id))
    .groupBy(projectStatuses.meaning);
  const of = (meaning: ProjectMeaning) =>
    Option.match(
      Array.findFirst(counted, (each) => each.meaning === meaning),
      { onNone: () => 0, onSome: (each) => each.projects },
    );
  return { open: of("open"), done: of("done") } satisfies OwnProjectSummary;
}).pipe(Effect.withSpan("Projects.ownSummary"));

/** Files that a customer may see: all but those of the notes of staff. */
const forCustomer = { OR: [{ messageId: { isNull: true as const } }, { message: { toCustomer: true } }] };

/** A project of the account. Tickets are only named to whoever may read them. */
export const ownView = Effect.fn("Projects.ownView")(function* (id: ProjectId, session: CustomerSession) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { files, messages, tickets, time, ...project } = yield* asked(
    read.query.projects.findFirst({
      where: { id, customerId: customer.id },
      with: {
        ...ofOwn,
        time: {
          where: { minutes: { isNotNull: true } },
          orderBy: latest,
          with: { admin: { columns: { name: true } }, task: { columns: { title: true } } },
        },
        files: { where: forCustomer, orderBy: { id: "desc" }, with: ofAuthor },
        messages: { where: { toCustomer: true }, orderBy: { id: "asc" }, with: ofAuthor },
        tickets: {
          where: { customerId: customer.id },
          columns: { number: true, subject: true, createdAt: true },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
  const parts = yield* partsFor(project);
  const shows = (part: ProjectPart) => Array.contains(parts, part);
  return {
    ...(yield* ownEntries([id]))(project),
    draft: project.draft,
    tasks: shows("tasks")
      ? Array.map(project.tasks, (task) => ({
          ...Struct.pick(task, ["id", "title", "isForCustomer", "checklist", "dueOn"]),
          assignee: task.assignee?.name ?? null,
          state: stateOfTask({ ...task, minutes: minutesOf(Array.filter(time, (entry) => entry.taskId === task.id)) }),
        }))
      : null,
    time: shows("time")
      ? Array.map(time, ({ admin, id: entryId, minutes, task, workedOn }) => ({
          id: entryId,
          name: admin?.name ?? null,
          task: task?.title ?? null,
          day: workedOn,
          minutes: minutes ?? 0,
        }))
      : null,
    files: shows("files") ? Array.map(files, addedBy(customer)) : null,
    messages: shows("messages") ? Array.map(messages, writtenBy(customer)) : null,
    tickets: mayAccess(session, "support")
      ? Array.map(tickets, ({ createdAt, number, subject }) => ({
          number,
          subject,
          openedOn: CalendarDate.ofInstant(DateTime.setZone(createdAt, settings.timeZone)),
        }))
      : [],
  } satisfies OwnProjectView;
});

/** A file of one of the customer's projects, if they are shown its files. */
export const ownFile = Effect.fn("Projects.ownFile")(function* (id: ProjectId, fileId: ProjectFileId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const file = yield* asked(
    read.query.projectFiles.findFirst({
      where: { id: fileId, project: { id, customerId: customer.id }, ...forCustomer },
      with: { project: { columns: { shown: true } } },
    }),
  );
  return (yield* isShown(file.project, "files")) ? yield* sending(file) : yield* new NotFound();
});

/** A project of the account, locked until the operation ends, if its customer is shown these parts of it. */
const ownLocked = Effect.fnUntraced(function* (id: ProjectId, needed: ReadonlyArray<ProjectPart>) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const isOwn = and(eq(projects.id, id), eq(projects.customerId, customer.id));
  const project = yield* asked(first(writer.select().from(projects).where(isOwn).for("update")));
  const parts = yield* partsFor(project);
  return Array.every(needed, (part) => Array.contains(parts, part)) ? project : yield* new NotFound();
});

/** Writes to the staff about a project of the account, with files that are the project's from then on. */
export const write = Effect.fn("Projects.write")(function* (
  id: ProjectId,
  { message }: OwnProjectMessage,
  files: ReadonlyArray<StoredFile>,
) {
  const project = yield* ownLocked(id, Array.isReadonlyArrayNonEmpty(files) ? ["messages", "files"] : ["messages"]);
  const messageId = yield* keep(project, { isStaff: false, message, toCustomer: true });
  yield* enclose(project, files, { isStaff: false, messageId });
  yield* record(project, { _tag: "ProjectAnswered", ...named(project) });
});

/** Adds files of the customer to a project of the account. */
export const giveFiles = Effect.fn("Projects.giveFiles")(function* (id: ProjectId, files: ReadonlyArray<StoredFile>) {
  yield* enclose(yield* ownLocked(id, ["files"]), files, { isStaff: false });
});

/**
 * Confirms a task that waits for the customer, or gives it back to whoever the project is given to. What was ticked and
 * written then is a message of the project, and the customer gets it by mail.
 */
export const answerTask = Effect.fn("Projects.answerTask")(function* (
  id: ProjectId,
  taskId: ProjectTaskId,
  { isConfirmed, note, ticked, wishedFor }: TaskAnswerInput,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* ownLocked(id, ["tasks"]);
  const task = yield* taskOf(project, taskId);
  if (!task.isForCustomer || task.doneAt !== null) return yield* refuse("task_answered");
  yield* writer
    .update(projectTasks)
    .set(isConfirmed ? { doneAt: now } : { isForCustomer: false, assigneeId: project.assigneeId })
    .where(eq(projectTasks.id, taskId));
  const answer: TaskAnswer = {
    task: task.title,
    isConfirmed,
    checklist: Array.map(task.checklist, (text) => ({ text, isTicked: Array.contains(ticked, text) })),
    wishedFor,
  };
  const messageId = yield* keep(project, { isStaff: false, message: String.trim(note), toCustomer: true, answer });
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag: "TaskAnswered", messageId });
  return yield* record(project, {
    _tag: isConfirmed ? "TaskConfirmed" : "TaskReturned",
    ...named(project),
    projectTask: task.title,
  });
});
