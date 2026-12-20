/** Conversations with customers, and what is published for them. */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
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
import { Schema } from "effect";

import type {
  AdminId,
  AnnouncementId,
  ArticleId,
  AttachmentId,
  CannedReplyId,
  CategoryId,
  ContactId,
  CustomerId,
  DepartmentId,
  NetworkIssueId,
  ServerId,
  ServiceId,
  TicketId,
  TicketReplyId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { TicketNumber } from "#domain/Support";
import { Email } from "#domain/Text";
import { TranslatedBody, TranslatedLine, TranslatedNotes } from "#domain/Translated";
import { IssueKind, IssueStatus, type Notation, Priority, ReplyAuthor, TicketStatus } from "#domain/Vocabulary";

import { id, instant, json } from "../columns.ts";
import { servers } from "./catalog.ts";
import { contacts, customers } from "./customers.ts";
import { services } from "./sales.ts";
import { admins } from "./system.ts";

export const issueKind = pgEnum("issue_kind", IssueKind.literals);
export const issueStatus = pgEnum("issue_status", IssueStatus.literals);
export const priority = pgEnum("priority", Priority.literals);
export const replyAuthor = pgEnum("reply_author", ReplyAuthor.literals);
export const ticketStatus = pgEnum("ticket_status", TicketStatus.literals);

/** Receives tickets, also those that arrive as mail to its address. */
export const departments = snakeCase.table(
  "departments",
  {
    id: id<DepartmentId>(),
    name: json(TranslatedLine).notNull(),
    email: text().$type<Email>(),
    description: json(TranslatedNotes).notNull().default({}),
    customersOnly: boolean().notNull().default(true),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex("departments_email_taken").on(t.email),
    check("departments_email_lower", sql`${t.email} = lower(${t.email})`),
  ],
);

export const adminDepartments = snakeCase.table(
  "admin_departments",
  {
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    departmentId: uuid()
      .$type<DepartmentId>()
      .notNull()
      .references(() => departments.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.departmentId] })],
);

/** A conversation opened by a customer, a contact, or a guest of whom only name and address are known. */
export const tickets = snakeCase.table(
  "tickets",
  {
    id: id<TicketId>(),
    /** The number people see. */
    number: text().$type<TicketNumber>().notNull(),
    /** Lets a guest read the ticket. Customers sign in instead. */
    accessKey: text(),
    departmentId: uuid()
      .$type<DepartmentId>()
      .notNull()
      .references(() => departments.id),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "set null" }),
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "set null" }),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    guestName: text(),
    guestEmail: text().$type<Email>(),
    copies: json(Schema.Array(Email)).notNull(),
    /** The language the requester writes in. */
    language: text().$type<Language>().notNull(),
    subject: text().notNull(),
    status: ticketStatus().notNull().default("open"),
    priority: priority().notNull().default("medium"),
    flagged: boolean().notNull().default(false),
    lastReplyAt: instant().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique().on(t.number),
    index().on(t.customerId, t.lastReplyAt),
    index().on(t.guestEmail),
    index("tickets_open")
      .on(t.status, t.lastReplyAt)
      .where(sql`${t.status} <> 'closed'`),
    check(
      "tickets_requester",
      sql`case when ${t.customerId} is null
        then num_nulls(${t.guestName}, ${t.guestEmail}, ${t.accessKey}) = 0 and num_nonnulls(${t.contactId}, ${t.serviceId}) = 0
        else num_nonnulls(${t.guestName}, ${t.guestEmail}, ${t.accessKey}) = 0 end`,
    ),
  ],
);

/** A ticket that has become a part of another one. Its number and its key lead there. */
export const ticketAliases = snakeCase.table(
  "ticket_aliases",
  {
    /** The ID that the ticket had. */
    id: uuid().$type<TicketId>().primaryKey(),
    number: text().$type<TicketNumber>().notNull(),
    /** Only of the guest who has the other ticket now. */
    accessKey: text(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (t) => [unique().on(t.number), index().on(t.ticketId)],
);

/** One message of a ticket. Who wrote it is the administrator or contact it names, or else the requester. */
export const ticketReplies = snakeCase.table(
  "ticket_replies",
  {
    id: id<TicketReplyId>(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    author: replyAuthor().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "set null" }),
    /** The address of someone who wrote by mail because they get copies, if it was not the requester. */
    sender: text().$type<Email>(),
    message: text().notNull(),
    notation: text().$type<Notation>().notNull().default("markdown"),
    /** A note among staff. */
    internal: boolean().notNull().default(false),
    rating: integer(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    /** When staff changed what it says. */
    editedAt: instant(),
  },
  (t) => [
    index().on(t.ticketId, t.id),
    check(
      "ticket_replies_author",
      sql`case ${t.author}
        when 'staff' then num_nonnulls(${t.contactId}, ${t.sender}) = 0
        when 'customer' then num_nonnulls(${t.adminId}, ${t.sender}) = 0
        else num_nonnulls(${t.adminId}, ${t.contactId}) = 0 end`,
    ),
    check("ticket_replies_internal", sql`not ${t.internal} or ${t.author} = 'staff'`),
    check("ticket_replies_rating", sql`${t.rating} is null or (${t.author} = 'staff' and ${t.rating} between 1 and 5)`),
  ],
);

/** A file sent with a message. */
export const attachments = snakeCase.table(
  "attachments",
  {
    id: id<AttachmentId>(),
    replyId: uuid()
      .$type<TicketReplyId>()
      .notNull()
      .references(() => ticketReplies.id, { onDelete: "cascade" }),
    /** What the sender called it. */
    name: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    /** A random name in the directory of attachments. */
    storedAs: text().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.replyId), unique().on(t.storedAs)],
);

/** An answer staff can insert. */
export const cannedReplies = snakeCase.table("canned_replies", {
  id: id<CannedReplyId>(),
  name: text().notNull(),
  message: text().notNull(),
});

export const announcements = snakeCase.table("announcements", {
  id: id<AnnouncementId>(),
  title: json(TranslatedLine).notNull(),
  body: json(TranslatedBody).notNull(),
  published: boolean().notNull().default(false),
  publishedAt: instant()
    .notNull()
    .default(sql`now()`),
});

/** A section of the knowledge base. */
export const categories = snakeCase.table(
  "categories",
  {
    id: id<CategoryId>(),
    parentId: uuid()
      .$type<CategoryId>()
      .references((): AnyPgColumn => categories.id, { onDelete: "cascade" }),
    name: json(TranslatedLine).notNull(),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [index().on(t.parentId)],
);

export const articles = snakeCase.table(
  "articles",
  {
    id: id<ArticleId>(),
    categoryId: uuid()
      .$type<CategoryId>()
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    title: json(TranslatedLine).notNull(),
    body: json(TranslatedBody).notNull(),
    /** The title and the body in every language, in the form in which texts are compared when someone searches. */
    searchable: text().notNull(),
    views: bigint({ mode: "number" }).notNull().default(0),
    useful: bigint({ mode: "number" }).notNull().default(0),
    hidden: boolean().notNull().default(false),
    updatedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.categoryId)],
);

/** Tells customers about an outage or maintenance. */
export const networkIssues = snakeCase.table("network_issues", {
  id: id<NetworkIssueId>(),
  title: json(TranslatedLine).notNull(),
  body: json(TranslatedBody).notNull(),
  kind: issueKind().notNull(),
  serverId: uuid()
    .$type<ServerId>()
    .references(() => servers.id, { onDelete: "set null" }),
  priority: priority().notNull(),
  status: issueStatus().notNull(),
  startsAt: instant().notNull(),
  endsAt: instant(),
});
