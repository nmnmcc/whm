/** Mail that people send to the departments. */
import { sql } from "drizzle-orm";
import { check, index, pgEnum, snakeCase, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { IncomingMailId, MailFilterId, TicketId, TicketReplyId } from "#domain/Ids";
import type { UnfiledMail } from "#domain/Incoming";
import type { Email } from "#domain/Text";
import { MailFilterKind, MailOutcome } from "#domain/Vocabulary";

import { id, instant } from "../columns.ts";
import { ticketReplies, tickets } from "./support.ts";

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
    subject: text().notNull(),
    /** The whole text, with what people quote below their answer. */
    message: text().notNull(),
    outcome: mailOutcome().notNull(),
    reason: text().$type<UnfiledMail>(),
    /** The address or the words for which it was not wanted. */
    filter: text(),
    ticketId: uuid()
      .$type<TicketId>()
      .references(() => tickets.id, { onDelete: "cascade" }),
    replyId: uuid()
      .$type<TicketReplyId>()
      .references(() => ticketReplies.id, { onDelete: "set null" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.sender, t.createdAt),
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
