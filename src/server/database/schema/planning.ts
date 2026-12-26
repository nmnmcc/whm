/** What the staff plan and note down among themselves. */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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

import { Repetition } from "#domain/Calendar";
import type { ClockTime } from "#domain/ClockTime";
import type {
  AdminId,
  CalendarEventId,
  CustomerNoteId,
  MentionId,
  ProjectMessageId,
  RoleId,
  SavedViewId,
  ServerId,
  StaffNoteId,
  StaffNoteVersionId,
  TicketReplyId,
  TodoId,
  TodoStepId,
} from "#domain/Ids";
import { Related, Watchable } from "#domain/Matter";
import { ReaderKind } from "#domain/Reader";
import { ViewConditions } from "#domain/SavedViews";
import { HandWork } from "#domain/Todos";
import { QueueKind } from "#domain/Vocabulary";

import { day, id, instant, json } from "../columns.ts";
import { servers } from "./catalog.ts";
import { customerNotes } from "./customers.ts";
import { projectMessages } from "./projects.ts";
import { ticketReplies } from "./support.ts";
import { admins, roles } from "./system.ts";

export const repetition = pgEnum("repetition", Repetition.literals);
export const queueKind = pgEnum("queue_kind", QueueKind.literals);
export const handWork = pgEnum("hand_work", HandWork.literals);
export const noteReader = pgEnum("note_reader", ReaderKind.literals);

export const todos = snakeCase.table(
  "todos",
  {
    id: id<TodoId>(),
    title: text().notNull(),
    text: text().notNull(),
    dueOn: day(),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** The record that it is about. It stays if that is deleted, as somebody still has to do it. */
    about: json(Related),
    /** What wsctl cannot do about a domain. */
    work: handWork(),
    /** Who wrote it down, unless wsctl did. */
    authorId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    doneAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    check("todos_work_of_domain", sql`${t.work} is null or coalesce(${t.about} ->> '_tag', '') = 'Domain'`),
    /** Nothing is written down twice as long as it is not done. */
    uniqueIndex("todos_one_open")
      .on(sql`(${t.about} ->> 'id')`, t.work)
      .where(sql`${t.doneAt} is null`),
    index("todos_about").on(sql`(${t.about} ->> 'id')`),
    index("todos_done")
      .on(t.id)
      .where(sql`${t.doneAt} is not null`),
    index("todos_open")
      .on(t.dueOn)
      .where(sql`${t.doneAt} is null`),
  ],
);

/** Of what a to-do consists. */
export const todoSteps = snakeCase.table(
  "todo_steps",
  {
    id: id<TodoStepId>(),
    todoId: uuid()
      .$type<TodoId>()
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    title: text().notNull(),
    position: integer().notNull(),
    doneAt: instant(),
  },
  (t) => [index().on(t.todoId, t.position)],
);

/**
 * Who looks after something that waits for the staff, and until when they want to have done it. What waits is in tables of
 * many kinds, so this names none of them. Tickets and to-dos say themselves who has them, and to-dos until when.
 */
export const assignments = snakeCase.table(
  "assignments",
  {
    /** The ID of what waits. */
    id: uuid().primaryKey(),
    kind: queueKind().notNull(),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    dueOn: day(),
  },
  (t) => [
    check("assignments_said_once", sql`${t.kind} <> 'Todo' and (${t.kind} <> 'Ticket' or ${t.assigneeId} is null)`),
    index().on(t.assigneeId),
  ],
);

/** An event of the operator, once or again and again. Its times are on the clocks of the operator. */
export const calendarEvents = snakeCase.table(
  "calendar_events",
  {
    id: id<CalendarEventId>(),
    title: text().notNull(),
    text: text().notNull(),
    startsOn: day().notNull(),
    endsOn: day().notNull(),
    startsAt: text().$type<ClockTime>(),
    endsAt: text().$type<ClockTime>(),
    repeats: repetition(),
    until: day(),
    /** The server at which something is done. */
    serverId: uuid()
      .$type<ServerId>()
      .references(() => servers.id, { onDelete: "set null" }),
  },
  (t) => [
    check(
      "calendar_events_end_after_start",
      sql`${t.endsOn} >= ${t.startsOn} and (${t.until} is null or ${t.until} >= ${t.startsOn})
        and (${t.endsAt} is null or (${t.startsAt} is not null and (${t.endsOn} > ${t.startsOn} or ${t.endsAt} > ${t.startsAt})))`,
    ),
    index().on(t.startsOn),
    index().on(t.serverId),
  ],
);

/** What somebody has written down, for themselves or for others. What it says is in its versions. */
export const staffNotes = snakeCase.table(
  "staff_notes",
  {
    id: id<StaffNoteId>(),
    authorId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id),
    reader: noteReader().notNull(),
    /** A role that a note names cannot be deleted, as nobody would read the note any more. */
    roleId: uuid()
      .$type<RoleId>()
      .references(() => roles.id),
    readersChange: boolean().notNull(),
    pinned: boolean().notNull(),
    about: json(Related),
  },
  (t) => [
    check("staff_notes_reader", sql`(${t.reader} = 'Role') = (${t.roleId} is not null)`),
    index().on(t.authorId),
    index("staff_notes_about").on(sql`(${t.about} ->> 'id')`),
  ],
);

/** What a note says and has said. The last version is the one that holds. */
export const staffNoteVersions = snakeCase.table(
  "staff_note_versions",
  {
    id: id<StaffNoteVersionId>(),
    noteId: uuid()
      .$type<StaffNoteId>()
      .notNull()
      .references(() => staffNotes.id, { onDelete: "cascade" }),
    title: text().notNull(),
    text: text().notNull(),
    editorId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id),
    createdAt: instant().notNull(),
  },
  (t) => [index().on(t.noteId, t.id)],
);

/** Who is told of what others do to a record. Whoever watches a ticket or a project stands in a table beside those. */
export const watches = snakeCase.table(
  "watches",
  {
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    about: json(Watchable).notNull(),
    /** What was done before that is no news. */
    since: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [uniqueIndex("watches_once").on(t.adminId, sql`(${t.about} ->> 'id')`)],
);

/** An administrator whom somebody has named with an @: in a note of a ticket, a message of a project, or a note about a customer. */
export const mentions = snakeCase.table(
  "mentions",
  {
    id: id<MentionId>(),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    replyId: uuid()
      .$type<TicketReplyId>()
      .references(() => ticketReplies.id, { onDelete: "cascade" }),
    messageId: uuid()
      .$type<ProjectMessageId>()
      .references(() => projectMessages.id, { onDelete: "cascade" }),
    noteId: uuid()
      .$type<CustomerNoteId>()
      .references(() => customerNotes.id, { onDelete: "cascade" }),
  },
  (t) => [
    check("mentions_one_place", sql`num_nonnulls(${t.replyId}, ${t.messageId}, ${t.noteId}) = 1`),
    unique("mentions_once").on(t.replyId, t.messageId, t.noteId, t.adminId).nullsNotDistinct(),
    index().on(t.adminId, t.id),
    index().on(t.messageId),
    index().on(t.noteId),
  ],
);

/**
 * A list that somebody has narrowed down and kept: for themselves, for a role, or for everyone if it names neither. What
 * it asks may name something that is gone since. Then it finds nothing by that, and keeps nobody from deleting.
 */
export const savedViews = snakeCase.table(
  "saved_views",
  {
    id: id<SavedViewId>(),
    name: text().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    roleId: uuid()
      .$type<RoleId>()
      .references(() => roles.id, { onDelete: "cascade" }),
    conditions: json(ViewConditions).notNull(),
  },
  (t) => [
    check("saved_views_reader", sql`num_nonnulls(${t.adminId}, ${t.roleId}) < 2`),
    index().on(t.adminId),
    index().on(t.roleId),
  ],
);

/** Who gets a mail about what comes into a view, and what was in it when it was last looked through for them. */
export const viewWatches = snakeCase.table(
  "view_watches",
  {
    viewId: uuid()
      .$type<SavedViewId>()
      .notNull()
      .references(() => savedViews.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    /** The IDs of its entries. */
    seen: uuid()
      .array()
      .notNull()
      .default(sql`'{}'`),
    /** Until somebody has looked, nothing in it is new. */
    lookedAt: instant(),
  },
  (t) => [primaryKey({ columns: [t.viewId, t.adminId] }), index().on(t.adminId)],
);
