/** What the staff plan and note down among themselves. */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import { Repetition } from "#domain/Calendar";
import type { ClockTime } from "#domain/ClockTime";
import type {
  AdminId,
  BoardNoteId,
  CalendarEventId,
  CustomerNoteId,
  MentionId,
  ProjectMessageId,
  RoleId,
  TicketReplyId,
  TodoId,
} from "#domain/Ids";
import { Related } from "#domain/Matter";
import { HandWork, TodoStatus, TodoStep } from "#domain/Todos";
import { type Hue, QueueKind } from "#domain/Vocabulary";

import { day, id, instant, json } from "../columns.ts";
import { customerNotes } from "./customers.ts";
import { projectMessages } from "./projects.ts";
import { ticketReplies } from "./support.ts";
import { admins, roles } from "./system.ts";

export const repetition = pgEnum("repetition", Repetition.literals);
export const todoStatus = pgEnum("todo_status", TodoStatus.literals);
export const queueKind = pgEnum("queue_kind", QueueKind.literals);
export const handWork = pgEnum("hand_work", HandWork.literals);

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
    status: todoStatus().notNull().default("new"),
    /** The record that it is about. It stays if that is deleted, as somebody still has to do it. */
    about: json(Related),
    /** What wsctl cannot do about a domain. */
    work: handWork(),
    /** Of what it consists. */
    steps: json(Schema.Array(TodoStep)).notNull().default([]),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    check("todos_work_of_domain", sql`${t.work} is null or coalesce(${t.about} ->> '_tag', '') = 'Domain'`),
    /** Nothing is written down twice as long as it is not done. */
    uniqueIndex("todos_one_open")
      .on(sql`(${t.about} ->> 'id')`, t.work)
      .where(sql`${t.status} <> 'done'`),
    index("todos_about").on(sql`(${t.about} ->> 'id')`),
    index().on(t.status, t.id),
    index("todos_open")
      .on(t.dueOn)
      .where(sql`${t.status} <> 'done'`),
  ],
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
  },
  (t) => [
    check(
      "calendar_events_end_after_start",
      sql`${t.endsOn} >= ${t.startsOn} and (${t.until} is null or ${t.until} >= ${t.startsOn})
        and (${t.endsAt} is null or (${t.startsAt} is not null and (${t.endsOn} > ${t.startsOn} or ${t.endsAt} > ${t.startsAt})))`,
    ),
    index().on(t.startsOn),
  ],
);

/** A note on the board that all the staff share. */
export const boardNotes = snakeCase.table("board_notes", {
  id: id<BoardNoteId>(),
  title: text().notNull(),
  text: text().notNull(),
  hue: text().$type<Hue>(),
  authorId: uuid()
    .$type<AdminId>()
    .references(() => admins.id, { onDelete: "set null" }),
  changedAt: instant().notNull(),
});

/**
 * The roles that a note is for, either to read it or to change it. A role
 * that a note names cannot be deleted, as nobody being named means everyone.
 */
export const boardNoteRoles = snakeCase.table(
  "board_note_roles",
  {
    noteId: uuid()
      .$type<BoardNoteId>()
      .notNull()
      .references(() => boardNotes.id, { onDelete: "cascade" }),
    roleId: uuid()
      .$type<RoleId>()
      .notNull()
      .references(() => roles.id),
    mayChange: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.roleId, t.mayChange] })],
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
    /** Whether they have dealt with it. */
    done: boolean().notNull().default(false),
  },
  (t) => [
    check("mentions_one_place", sql`num_nonnulls(${t.replyId}, ${t.messageId}, ${t.noteId}) = 1`),
    unique("mentions_once").on(t.replyId, t.messageId, t.noteId, t.adminId).nullsNotDistinct(),
    index("mentions_open")
      .on(t.adminId, t.id)
      .where(sql`not ${t.done}`),
    index().on(t.messageId),
    index().on(t.noteId),
  ],
);

/** What an administrator notes down for themselves. */
export const notebooks = snakeCase.table("notebooks", {
  adminId: uuid()
    .$type<AdminId>()
    .primaryKey()
    .references(() => admins.id, { onDelete: "cascade" }),
  text: text().notNull(),
});
