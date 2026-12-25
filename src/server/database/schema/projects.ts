/** Work for customers, with its tasks, the time that was worked, and what was said and kept about it. */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import type {
  AdminId,
  BillableId,
  ContactId,
  CustomerId,
  InvoiceId,
  ProductId,
  ProjectFileId,
  ProjectId,
  ProjectMessageId,
  ProjectTaskId,
  ServiceId,
  TaskListId,
  TicketId,
  TimeEntryId,
} from "#domain/Ids";
import {
  ProjectParts,
  type ProjectStatusId,
  ProjectTerms,
  type ProjectWay,
  TaskAnswer,
  TaskInput,
  TaskListItem,
} from "#domain/Projects";
import { TranslatedNotes } from "#domain/Translated";
import { type Hue, ProjectMeaning } from "#domain/Vocabulary";

import { day, id, instant, json } from "../columns.ts";
import { searchable } from "../Search.ts";
import { products } from "./catalog.ts";
import { contacts, customers } from "./customers.ts";
import { billables, invoices, services } from "./sales.ts";
import { tickets } from "./support.ts";
import { admins, storeOf } from "./system.ts";

/** Whether staff or the customer have made an entry of a project, and as whom for the customer, if it was a contact. */
const fromCustomer = () => ({
  isStaff: boolean().notNull(),
  contactId: uuid()
    .$type<ContactId>()
    .references(() => contacts.id, { onDelete: "set null" }),
});

export const projectMeaning = pgEnum("project_meaning", ProjectMeaning.literals);

/** How a project stands. Those that wsctl gives by itself have words for names, and always exist. */
export const projectStatuses = snakeCase.table(
  "project_statuses",
  {
    id: text()
      .$type<ProjectStatusId>()
      .primaryKey()
      .default(sql`uuidv7()`),
    name: json(TranslatedNotes).notNull(),
    hue: text().$type<Hue>(),
    meaning: projectMeaning().notNull(),
    position: integer().notNull().default(0),
  },
  (t) => [
    check("project_statuses_name", sql`${t.id} in ('open', 'done') or ${t.name} <> '{}'`),
    check(
      "project_statuses_meaning",
      sql`case ${t.id} when 'open' then ${t.meaning} = 'open' when 'done' then ${t.meaning} = 'done' else true end`,
    ),
  ],
);

/** Work for a customer, or for one that is not known yet. */
export const projects = snakeCase.table(
  "projects",
  {
    id: id<ProjectId>(),
    title: text().notNull(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    status: text()
      .$type<ProjectStatusId>()
      .notNull()
      .default("open")
      .references(() => projectStatuses.id),
    startsOn: day()
      .notNull()
      .default(sql`current_date`),
    dueOn: day(),
    /** What its customer pays, and how many hours are agreed on. */
    terms: json(ProjectTerms).notNull().default({ _tag: "Hours", rate: null }),
    hours: doublePrecision(),
    /** What a price for all of it was billed as. If that is deleted, it can be billed again. */
    billableId: uuid()
      .$type<BillableId>()
      .references(() => billables.id, { onDelete: "set null" }),
    /** The list that it has begun with. */
    taskListId: uuid()
      .$type<TaskListId>()
      .references((): AnyPgColumn => taskLists.id, { onDelete: "set null" }),
    /** What of the customer it is about. */
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "set null" }),
    /** Where the customer sees how far the work is. */
    draft: text(),
    /** What the customer sees of it. Without it, that is what the operator shows them of all projects. */
    shown: json(ProjectParts),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    /** A price is in the currency of whoever pays it. */
    check(
      "projects_priced",
      sql`${t.customerId} is not null or ${t.terms} ->> '_tag' = 'Free' or ${t.terms} = '{"_tag": "Hours", "rate": null}'`,
    ),
    check("projects_due", sql`${t.dueOn} is null or ${t.dueOn} >= ${t.startsOn}`),
    index().on(t.customerId, t.id),
    index().on(t.assigneeId),
    index().on(t.serviceId),
    index().on(t.billableId),
    index().on(t.taskListId),
    index().on(t.status),
    index("projects_searchable").using("gin", sql`${searchable.project(t)} gin_trgm_ops`),
  ],
);

/** Who gets a mail about everything that happens to a project, and sees it for that. */
export const projectWatchers = snakeCase.table(
  "project_watchers",
  {
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    /** What was done before that is no news. */
    since: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.adminId] }), index().on(t.adminId)],
);

/** Something to be done in a project. */
export const projectTasks = snakeCase.table(
  "project_tasks",
  {
    id: id<ProjectTaskId>(),
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** The customer does it, who confirms it or gives it back, and nobody of the staff. */
    isForCustomer: boolean().notNull().default(false),
    checklist: json(TaskInput.fields.checklist).notNull().default([]),
    dueOn: day(),
    position: integer().notNull().default(0),
    doneAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.projectId, t.position),
    index().on(t.assigneeId),
    unique().on(t.id, t.projectId),
    check("project_tasks_holder", sql`not ${t.isForCustomer} or ${t.assigneeId} is null`),
  ],
);

/**
 * Time that somebody worked on a project, perhaps on one of its tasks. It has
 * no end while its timer runs, and each has one timer at most.
 */
export const timeEntries = snakeCase.table(
  "time_entries",
  {
    id: id<TimeEntryId>(),
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** A task of the same project. */
    taskId: uuid().$type<ProjectTaskId>(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** In the time zone of the operator. Time that goes on past midnight belongs to the day on which it began. */
    workedOn: day().notNull(),
    /** Is not known of time that was entered for a day. */
    startedAt: instant(),
    /** Not yet, while the timer runs. */
    minutes: integer(),
    note: text().notNull().default(""),
    isCharged: boolean().notNull().default(true),
    /** What it was billed as. If that is deleted, the time can be billed again. */
    billableId: uuid()
      .$type<BillableId>()
      .references(() => billables.id, { onDelete: "set null" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.projectId, t.workedOn),
    index().on(t.taskId),
    index().on(t.billableId),
    uniqueIndex("time_entries_one_running")
      .on(t.adminId)
      .where(sql`${t.minutes} is null`),
    check("time_entries_some", sql`${t.minutes} > 0`),
    check("time_entries_known", sql`${t.minutes} is not null or ${t.startedAt} is not null`),
    check("time_entries_billable", sql`${t.billableId} is null or (${t.minutes} is not null and ${t.isCharged})`),
    /** Time of a task that is removed stays with the project, as the migration says. */
    foreignKey({
      name: "time_entries_task",
      columns: [t.taskId, t.projectId],
      foreignColumns: [projectTasks.id, projectTasks.projectId],
    }),
  ],
);

/** What staff write to each other about a project, and what they and its customer write to each other. */
export const projectMessages = snakeCase.table(
  "project_messages",
  {
    id: id<ProjectMessageId>(),
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    ...fromCustomer(),
    message: text().notNull(),
    /** What the customer has said of a task with it. */
    answer: json(TaskAnswer),
    toCustomer: boolean().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.projectId, t.id),
    check("project_messages_author", sql`${t.isStaff} or ${t.toCustomer}`),
    check("project_messages_answer", sql`${t.answer} is null or not ${t.isStaff}`),
  ],
);

/** A file of a project. It lies where the files of messages lie. */
export const projectFiles = snakeCase.table(
  "project_files",
  {
    id: id<ProjectFileId>(),
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    ...fromCustomer(),
    /** The message that it came with. Only staff see the files of their notes. */
    messageId: uuid()
      .$type<ProjectMessageId>()
      .references(() => projectMessages.id, { onDelete: "cascade" }),
    /** What the sender called it. */
    name: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    /** A random name, by which its store knows it. */
    storedAs: text().notNull(),
    storeId: storeOf(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.projectId), index().on(t.messageId), unique().on(t.storedAs), index().on(t.storeId)],
);

/** The tickets that a project came from, or that are about it. */
export const projectTickets = snakeCase.table(
  "project_tickets",
  {
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.ticketId] }), index().on(t.ticketId)],
);

/** Invoices that staff count to a project. Those with time of the project on them count by themselves. */
export const projectInvoices = snakeCase.table(
  "project_invoices",
  {
    projectId: uuid()
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.invoiceId] }), index().on(t.invoiceId)],
);

/** Tasks that projects can begin with. */
export const taskLists = snakeCase.table(
  "task_lists",
  {
    id: id<TaskListId>(),
    name: text().notNull(),
    /** Whoever orders it gets a project that begins with the list. */
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id, { onDelete: "set null" }),
    way: text().$type<ProjectWay>().notNull().default("Hours"),
    /** Who is responsible for the projects that begin with it, unless that is whoever has the fewest open ones. */
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    byLoad: boolean().notNull().default(false),
    tasks: json(Schema.Array(TaskListItem)).notNull(),
  },
  (t) => [
    check("task_lists_responsible", sql`not (${t.byLoad} and ${t.assigneeId} is not null)`),
    index().on(t.productId),
    index().on(t.assigneeId),
  ],
);
