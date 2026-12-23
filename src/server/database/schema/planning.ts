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

import { type ClockTime, Repetition } from "#domain/Calendar";
import type {
  AdminId,
  BoardNoteId,
  CalendarEventId,
  CustomerNoteId,
  DomainId,
  MentionId,
  ProjectMessageId,
  RoleId,
  TicketReplyId,
  TodoId,
} from "#domain/Ids";
import { HandWork, TodoStatus } from "#domain/Todos";
import type { Hue } from "#domain/Vocabulary";

import { day, id, instant } from "../columns.ts";
import { customerNotes } from "./customers.ts";
import { projectMessages } from "./projects.ts";
import { domains } from "./sales.ts";
import { ticketReplies } from "./support.ts";
import { admins, roles } from "./system.ts";

export const repetition = pgEnum("repetition", Repetition.literals);
export const todoStatus = pgEnum("todo_status", TodoStatus.literals);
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
    /** What wsctl cannot do about a domain. */
    domainId: uuid()
      .$type<DomainId>()
      .references(() => domains.id, { onDelete: "cascade" }),
    work: handWork(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    check("todos_work_of_domain", sql`(${t.domainId} is null) = (${t.work} is null)`),
    /** Nothing is written down twice as long as it is not done. */
    uniqueIndex("todos_one_open")
      .on(t.domainId, t.work)
      .where(sql`${t.status} <> 'done'`),
    index().on(t.status, t.id),
    index("todos_open")
      .on(t.dueOn)
      .where(sql`${t.status} <> 'done'`),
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
