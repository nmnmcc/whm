/** Mail that people send to the departments, and the accounts through which it comes and goes. */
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

import type {
  DepartmentId,
  IncomingMailId,
  MailAccountId,
  MailFilterId,
  MailId,
  TicketId,
  TicketReplyId,
} from "#domain/Ids";
import type { UnfiledMail } from "#domain/Incoming";
import { MailService } from "#domain/MailAccounts";
import type { Email } from "#domain/Text";
import { MailFilterKind, MailOutcome } from "#domain/Vocabulary";

import { bytes, id, instant, json, occasion } from "../columns.ts";
import { searchable } from "../Search.ts";
import { departments, ticketReplies, tickets } from "./support.ts";

export const mailFilterKind = pgEnum("mail_filter_kind", MailFilterKind.literals);
export const mailOutcome = pgEnum("mail_outcome", MailOutcome.literals);

/** Every mail that came in, also those that nobody gets to read. What is missing the mail did not say. */
export const incomingMails = snakeCase.table(
  "incoming_mails",
  {
    id: id<IncomingMailId>(),
    sender: text().$type<Email>(),
    senderName: text().notNull(),
    recipient: text().$type<Email>(),
    /** The mailbox that it was read from, unless a program has brought it or the account is gone. */
    accountId: uuid()
      .$type<MailAccountId>()
      .references((): AnyPgColumn => mailAccounts.id, { onDelete: "set null" }),
    /** The department that it was written to. */
    departmentId: uuid()
      .$type<DepartmentId>()
      .references(() => departments.id, { onDelete: "set null" }),
    subject: text().notNull(),
    /** The whole text, with what people quote below their answer. */
    message: text().notNull(),
    outcome: mailOutcome().notNull(),
    reason: text().$type<UnfiledMail>(),
    /** The address or the words for which it was not wanted. */
    filter: text(),
    /** The mail of wsctl that it answers, as far as its headers name one. */
    answers: uuid().$type<MailId>(),
    ticketId: uuid()
      .$type<TicketId>()
      .references(() => tickets.id, { onDelete: "cascade" }),
    replyId: uuid()
      .$type<TicketReplyId>()
      .references(() => ticketReplies.id, { onDelete: "set null" }),
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index("incoming_mails_searchable").using("gin", sql`${searchable.incoming(t)} gin_trgm_ops`),
    index().on(t.sender, t.createdAt),
    index().on(t.accountId, t.createdAt),
    index().on(t.departmentId),
    index().on(t.answers),
    index().on(t.ticketId),
    unique().on(t.replyId),
    check("incoming_mails_reason", sql`(${t.reason} is null) = (${t.outcome} not in ('ignored', 'refused'))`),
    check("incoming_mails_ticket", sql`${t.ticketId} is not null or ${t.outcome} in ('ignored', 'refused')`),
    check("incoming_mails_filter", sql`${t.filter} is null or ${t.reason} = 'filtered'`),
  ],
);

/** What tells that a mail is not wanted. */
export const mailFilters = snakeCase.table(
  "mail_filters",
  {
    id: id<MailFilterId>(),
    kind: mailFilterKind().notNull(),
    value: text().notNull(),
  },
  (t) => [uniqueIndex("mail_filters_taken").on(t.kind, sql`lower(${t.value})`)],
);

/** Accounts at mail servers. What lets wsctl in is sealed. */
export const mailAccounts = snakeCase.table(
  "mail_accounts",
  {
    id: id<MailAccountId>(),
    address: text().$type<Email>().notNull(),
    service: json(MailService).notNull(),
    /** The password, or what shows a service that asks for consent that it is wsctl. */
    secret: bytes().notNull(),
    /** The consent, if there has to be one and somebody has given it. */
    grant: bytes(),
    departmentId: uuid()
      .$type<DepartmentId>()
      .references(() => departments.id, { onDelete: "set null" }),
    sends: boolean().notNull().default(false),
    /** When the mailbox is to be read again. */
    dueAt: instant()
      .notNull()
      .default(sql`now()`),
    readAt: instant(),
    trouble: text(),
    /** How often in a row it could not be read. */
    failures: integer().notNull().default(0),
  },
  (t) => [
    // Two that read the same mailbox would take in the same mail.
    uniqueIndex("mail_accounts_read_once")
      .on(t.address)
      .where(sql`${t.departmentId} is not null`),
    uniqueIndex("mail_accounts_one_sends")
      .on(t.sends)
      .where(sql`${t.sends}`),
    check("mail_accounts_address_lower", sql`${t.address} = lower(${t.address})`),
  ],
);

/**
 * Mails that were taken in and are still in their mailbox. They are written
 * down together with what became of them and forgotten once they are deleted
 * there, so that each is taken in once, whatever happens in between.
 */
export const takenMails = snakeCase.table(
  "taken_mails",
  {
    accountId: uuid()
      .$type<MailAccountId>()
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    /** The numbers of a mailbox mean something else once this has changed. */
    validity: bigint({ mode: "bigint" }).notNull(),
    uid: bigint({ mode: "number" }).notNull(),
    /** Whether the database has it, so that it is to be deleted there. Otherwise a job of its own is to take it in. */
    isFiled: boolean().notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.validity, t.uid] })],
);
