/** Conversations with customers, and what is published for them. */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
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

import { ActorKind } from "#domain/Actor";
import { ArticleSource, ArticleText } from "#domain/ArticleTexts";
import { FieldSetting } from "#domain/Automation";
import type { NewsReaders } from "#domain/Content";
import { type DownloadAccess, DownloadProblem } from "#domain/Downloads";
import { Unsent } from "#domain/Drafts";
import { FeeState, FeeTerms } from "#domain/Fees";
import type {
  ActivityId,
  AdminId,
  AnnouncementId,
  ArticleId,
  AttachmentId,
  BillableId,
  CannedReplyId,
  CategoryId,
  ContactId,
  CustomerId,
  DepartmentId,
  DownloadId,
  FormerFileId,
  FieldId,
  InvoiceId,
  IssueUpdateId,
  NetworkIssueId,
  PictureId,
  PriceChangeId,
  ProductId,
  ReplyReminderId,
  ServerId,
  ServiceId,
  TicketFeeId,
  TicketId,
  TicketPlanId,
  TicketReplyId,
  TicketRuleId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Measure } from "#domain/NetworkIssues";
import type { PictureType } from "#domain/Pictures";
import { noTargets, ReplyTargets } from "#domain/ReplyTimes";
import { noSearchTexts, SearchTexts } from "#domain/SearchTexts";
import { CopyRecord, type Rating, StaffReplyInput, type TicketNumber } from "#domain/Support";
import { type Email, Tag, Tags } from "#domain/Text";
import { TicketConditions } from "#domain/TicketConditions";
import type { TicketStatusId } from "#domain/TicketStatus";
import { TranslatedBody, TranslatedLine, TranslatedNotes } from "#domain/Translated";
import { Trouble } from "#domain/Trouble";
import {
  Closers,
  type Hue,
  IssueKind,
  IssueStatus,
  NewsPlace,
  type Notation,
  PlanLimit,
  PlanState,
  Priority,
  Readers,
  ReplyAuthor,
  ServerPart,
  TicketSource,
  TicketMeaning,
} from "#domain/Vocabulary";
import { RestDays, WorkWeek } from "#domain/WorkTime";

import { address, bytes, day, id, instant, json } from "../columns.ts";
import { searchable } from "../Search.ts";
import { products, servers } from "./catalog.ts";
import { contacts, customers } from "./customers.ts";
import { priceChanges } from "./repricing.ts";
import { billables, invoices, services } from "./sales.ts";
import { admins, storeOf } from "./system.ts";

export const readers = pgEnum("readers", Readers.literals);
export const issueKind = pgEnum("issue_kind", IssueKind.literals);
export const issueStatus = pgEnum("issue_status", IssueStatus.literals);
export const priority = pgEnum("priority", Priority.literals);
export const replyAuthor = pgEnum("reply_author", ReplyAuthor.literals);
export const ticketSource = pgEnum("ticket_source", TicketSource.literals);
/** By what somebody is chosen to whom a ticket is given. */
export const ticketSharing = pgEnum("ticket_sharing", ["InTurn", "FewestOpen"]);
export const ticketMeaning = pgEnum("ticket_meaning", TicketMeaning.literals);
export const feeState = pgEnum("fee_state", FeeState.literals);
export const planLimit = pgEnum("plan_limit", PlanLimit.literals);
export const closers = pgEnum("closers", Closers.literals);
export const planState = pgEnum("plan_state", PlanState.literals);

/** Receives tickets, also those that arrive as mail to its address. */
export const departments = snakeCase.table(
  "departments",
  {
    id: id<DepartmentId>(),
    name: json(TranslatedLine).notNull(),
    email: text().$type<Email>(),
    description: json(TranslatedNotes).notNull().default({}),
    customersOnly: boolean().notNull().default(true),
    opensByMail: boolean().notNull().default(true),
    hidden: boolean().notNull().default(false),
    confirms: boolean().notNull().default(true),
    closedBy: closers().notNull().default("requester"),
    asksOpinion: boolean().notNull().default(false),
    /** Within which time its tickets are answered, where that is not as for all. */
    targets: json(ReplyTargets).notNull().default(noTargets),
    /** After how many hours of silence its tickets are closed, where that is not as for all. */
    closesAfter: integer(),
    position: integer().notNull().default(0),
  },
  (t) => [
    // It answers from one of the addresses at which its mail arrives.
    foreignKey({
      name: "departments_answers_from",
      columns: [t.id, t.email],
      foreignColumns: [departmentAddresses.departmentId, departmentAddresses.address],
    }),
    check("departments_closes_after", sql`${t.closesAfter} > 0`),
  ],
);

/** Mail to these addresses is for a department. */
export const departmentAddresses = snakeCase.table(
  "department_addresses",
  {
    address: text().$type<Email>().notNull(),
    departmentId: uuid()
      .$type<DepartmentId>()
      .notNull()
      .references((): AnyPgColumn => departments.id),
  },
  (t) => [
    primaryKey({ name: "departments_email_taken", columns: [t.address] }),
    unique().on(t.departmentId, t.address),
    check("departments_email_lower", sql`${t.address} = lower(${t.address})`),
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

/** What can be the matter with a ticket. Those that wsctl gives by itself have words for names, and always exist. */
export const ticketStatuses = snakeCase.table(
  "ticket_statuses",
  {
    id: text()
      .$type<TicketStatusId>()
      .primaryKey()
      .default(sql`uuidv7()`),
    name: json(TranslatedNotes).notNull(),
    hue: text().$type<Hue>(),
    meaning: ticketMeaning().notNull(),
    position: integer().notNull().default(0),
  },
  (t) => [
    check("ticket_statuses_name", sql`${t.id} in ('open', 'answered', 'closed') or ${t.name} <> '{}'`),
    check(
      "ticket_statuses_meaning",
      sql`case ${t.id}
        when 'open' then ${t.meaning} = 'waiting'
        when 'answered' then ${t.meaning} in ('resting', 'held')
        when 'closed' then ${t.meaning} = 'done'
        else true end`,
    ),
  ],
);

/** A conversation opened by a customer, a contact, or a guest of whom only name and address are known. */
export const tickets = snakeCase.table(
  "tickets",
  {
    id: id<TicketId>(),
    /** The number people see. */
    number: text().$type<TicketNumber>().notNull(),
    /** Lets a guest read the ticket, sealed for `ticket`, and reaches them by mail alone. Customers sign in instead. */
    accessKey: bytes(),
    /**
     * The key that the form gave whoever opened it without an account, sealed like the other. It proves no more than
     * that, as the address that they typed may be somebody else's: it ends once anything else becomes part of the ticket.
     */
    openerKey: bytes(),
    /** Until when it does. It ends only if whoever has the ticket has asked for a new one. */
    accessEndsAt: instant(),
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
    copies: json(Schema.Array(CopyRecord)).notNull(),
    /** The language the requester writes in. */
    language: text().$type<Language>().notNull(),
    subject: text().notNull(),
    source: ticketSource().notNull(),
    status: text()
      .$type<TicketStatusId>()
      .notNull()
      .default("open")
      .references(() => ticketStatuses.id),
    priority: priority().notNull().default("medium"),
    /** Whether it stands at the top of the list. */
    pinned: boolean().notNull().default(false),
    /** Words by which staff find it again. */
    tags: json(Schema.Array(Tag)).notNull().default([]),
    /** Who may close it, if that is not as the department says. */
    closedBy: closers(),
    /** Since when it is over, if it is. */
    closedAt: instant(),
    /** Whether the requester was asked for an opinion, which happens once. */
    askedOpinion: boolean().notNull().default(false),
    /** When somebody has written last, be it who asked or staff. */
    lastReplyAt: instant().notNull(),
    /** When who asked has written first since staff have answered, or else the same as the last message. */
    queuedAt: instant()
      .notNull()
      .default(sql`now()`),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index("tickets_searchable").using("gin", sql`${searchable.ticket(t)} gin_trgm_ops`),
    unique().on(t.number),
    index().on(t.customerId, t.lastReplyAt),
    index().on(t.guestEmail),
    index().on(t.status, t.lastReplyAt),
    index().using("gin", t.tags),
    check(
      "tickets_requester",
      sql`case when ${t.customerId} is null
        then num_nulls(${t.guestName}, ${t.guestEmail}, ${t.accessKey}) = 0 and num_nonnulls(${t.contactId}, ${t.serviceId}) = 0
        else num_nonnulls(${t.guestName}, ${t.guestEmail}, ${t.accessKey}, ${t.openerKey}, ${t.accessEndsAt}) = 0 end`,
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
    accessKey: bytes(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (t) => [unique().on(t.number), index().on(t.ticketId)],
);

/** What whoever asked says about the help that they got. */
export const ticketOpinions = snakeCase.table("ticket_opinions", {
  ticketId: uuid()
    .$type<TicketId>()
    .primaryKey()
    .references(() => tickets.id, { onDelete: "cascade" }),
  comment: text().notNull(),
  createdAt: instant().notNull(),
});

/** How good the help of somebody was who has answered, in the same opinion. */
export const ticketScores = snakeCase.table(
  "ticket_scores",
  {
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => ticketOpinions.ticketId, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    score: integer().$type<Rating>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ticketId, t.adminId] }),
    check("ticket_scores_score", sql`${t.score} between 1 and 5`),
  ],
);

/** Somebody of the staff in a ticket. */
const atTicket = () => ({
  ticketId: uuid()
    .$type<TicketId>()
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  adminId: uuid()
    .$type<AdminId>()
    .notNull()
    .references(() => admins.id, { onDelete: "cascade" }),
});

/** Who gets a mail about everything that happens to a ticket. */
export const ticketWatchers = snakeCase.table(
  "ticket_watchers",
  {
    ...atTicket(),
    /** What was done before that is no news. */
    since: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.adminId] }), index().on(t.adminId)],
);

/** The tickets in which customers say that an invoice is wrong. There is one for each invoice at most. */
export const objections = snakeCase.table(
  "objections",
  {
    invoiceId: uuid()
      .$type<InvoiceId>()
      .primaryKey()
      .references(() => invoices.id, { onDelete: "cascade" }),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.ticketId)],
);

/** What someone has begun to write in a ticket and not sent yet. */
export const ticketDrafts = snakeCase.table(
  "ticket_drafts",
  {
    ...atTicket(),
    message: text().notNull(),
    internal: boolean().notNull(),
    note: text().notNull(),
    begunAt: instant().notNull(),
    changedAt: instant().notNull(),
    unsent: json(Unsent),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.adminId] })],
);

/** An answer that is sent in a moment. Until then whoever has written it can take it back. */
export const ticketSendings = snakeCase.table(
  "ticket_sendings",
  {
    ...atTicket(),
    /** Who is to be named as the one who has answered, with the program that they used. */
    actor: json(ActorKind).notNull(),
    answer: json(StaffReplyInput).notNull(),
    orderedAt: instant().notNull(),
    sendsAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.adminId] }), index().on(t.sendsAt)],
);

/** The files of an answer that is sent in a moment. */
export const sendingFiles = snakeCase.table(
  "sending_files",
  {
    id: id<AttachmentId>(),
    ticketId: uuid().$type<TicketId>().notNull(),
    adminId: uuid().$type<AdminId>().notNull(),
    name: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    storedAs: text().notNull(),
    storeId: storeOf(),
  },
  (t) => [
    foreignKey({
      columns: [t.ticketId, t.adminId],
      foreignColumns: [ticketSendings.ticketId, ticketSendings.adminId],
    }).onDelete("cascade"),
    index().on(t.ticketId, t.adminId),
    unique().on(t.storedAs),
    index().on(t.storeId),
  ],
);

/** Who has a ticket open. Whoever has not been seen for some minutes has left it. */
export const ticketVisits = snakeCase.table(
  "ticket_visits",
  { ...atTicket(), begunAt: instant().notNull(), seenAt: instant().notNull() },
  (t) => [primaryKey({ columns: [t.ticketId, t.adminId] })],
);

/** When someone has looked at a ticket after something was written there. Visits change far more often than this. */
export const ticketLooks = snakeCase.table("ticket_looks", { ...atTicket(), at: instant().notNull() }, (t) => [
  primaryKey({ columns: [t.ticketId, t.adminId] }),
]);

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
    /** It came by mail from someone who has no part in the ticket, and waits for staff to let it in. */
    held: boolean().notNull().default(false),
    /** What whoever asked says of an answer. */
    isUseful: boolean(),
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
    check("ticket_replies_held", sql`not ${t.held} or (${t.author} = 'guest' and ${t.sender} is not null)`),
    check("ticket_replies_useful", sql`${t.isUseful} is null or ${t.author} = 'staff'`),
    // Few of very many show one, and all of those are asked for whenever somebody looks at the pictures.
    index("ticket_replies_with_pictures")
      .on(t.id)
      .where(sql`${t.message} like '%](pictures/%'`),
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
    /** A random name, by which its store knows it. */
    storedAs: text().notNull(),
    storeId: storeOf(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.replyId), unique().on(t.storedAs), index().on(t.storeId)],
);

/** What a rule or a plan does with a ticket. Those who are gone cannot be given any, which the two see in their own ways. */
const action = () => ({
  departmentId: uuid()
    .$type<DepartmentId>()
    .references(() => departments.id),
  status: text()
    .$type<TicketStatusId>()
    .references(() => ticketStatuses.id),
  priority: priority(),
  pinned: boolean(),
  note: text().notNull(),
  answer: text().notNull(),
  /**
   * A custom field that is set, and to what. The key to its field is in the
   * migration `ticket_action_fields_rules`, as the table of fields refers to
   * tickets: a field that goes is set no more.
   */
  fieldId: uuid().$type<FieldId>(),
  fieldValue: json(FieldSetting.fields.value),
  /** By what somebody of the department is chosen to take care of it, if not one person is named. */
  sharing: ticketSharing(),
  tags: json(Tags).notNull().default([]),
});

/** A field that is set has a value to be set to. */
const settingHasValue = (table: string, { fieldId, fieldValue }: { fieldId: AnyPgColumn; fieldValue: AnyPgColumn }) =>
  check(`${table}_field_value`, sql`${fieldId} is null or ${fieldValue} is not null`);

/** A ticket is given to one person, or to somebody who is chosen. */
const givenOnce = (table: string, { assigneeId, sharing }: { assigneeId: AnyPgColumn; sharing: AnyPgColumn }) =>
  check(`${table}_given_once`, sql`num_nonnulls(${assigneeId}, ${sharing}) < 2`);

/** What is done with every ticket that is as a rule says. */
export const ticketRules = snakeCase.table(
  "ticket_rules",
  {
    id: id<TicketRuleId>(),
    name: text().notNull(),
    enabled: boolean().notNull(),
    /** They are followed in this order, each with what the one before has left. */
    position: integer().notNull(),
    conditions: json(TicketConditions).notNull(),
    ...action(),
    /** Somebody to whom a rule gives tickets cannot be deleted before that is settled. */
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id),
    tellsDepartment: boolean().notNull(),
    /** Tickets that are older are not its matter. */
    since: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [settingHasValue("ticket_rules", t), givenOnce("ticket_rules", t), index().on(t.fieldId)],
);

const ofRule = () =>
  uuid()
    .$type<TicketRuleId>()
    .notNull()
    .references(() => ticketRules.id, { onDelete: "cascade" });

/** Who gets a mail when a rule has done something. */
export const ticketRuleReaders = snakeCase.table(
  "ticket_rule_readers",
  {
    ruleId: ofRule(),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.adminId] })],
);

/** With which tickets a rule has done something, and when. It is done with one until somebody writes there again. */
export const ticketRuleRuns = snakeCase.table(
  "ticket_rule_runs",
  {
    id: id<string>(),
    ruleId: ofRule(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    ranAt: instant().notNull(),
    /** Whether the rule looks at the ticket anew. */
    isOver: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex("ticket_rule_runs_done")
      .on(t.ruleId, t.ticketId)
      .where(sql`not ${t.isOver}`),
    index().on(t.ruleId, t.ranAt),
    index().on(t.ticketId),
  ],
);

/** Paid work that staff have proposed to the customer of a ticket. */
export const ticketFees = snakeCase.table(
  "ticket_fees",
  {
    id: id<TicketFeeId>(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    /** Who has proposed it. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    description: text().notNull(),
    details: text().notNull(),
    terms: json(FeeTerms).notNull(),
    taxable: boolean().notNull(),
    dueOn: day(),
    /** The last day on which it can be accepted. */
    validUntil: day().notNull(),
    state: feeState().notNull().default("offered"),
  },
  (t) => [index().on(t.ticketId, t.id), index().on(t.adminId)],
);

/** What was billed in a ticket, by staff or as the customer has accepted it there. */
export const ticketBillables = snakeCase.table(
  "ticket_billables",
  {
    billableId: uuid()
      .$type<BillableId>()
      .primaryKey()
      .references(() => billables.id, { onDelete: "cascade" }),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.ticketId)],
);

/** What is done once with one ticket. */
export const ticketPlans = snakeCase.table(
  "ticket_plans",
  {
    id: id<TicketPlanId>(),
    ticketId: uuid()
      .$type<TicketId>()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    /** Who has planned it, and writes what is written then. */
    plannerId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    dueAt: instant().notNull(),
    limit: planLimit().notNull(),
    /** The last thing that had happened to the ticket when it was planned. */
    since: uuid().$type<ActivityId>().notNull(),
    ...action(),
    assigneeId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    state: planState().notNull().default("planned"),
    /** When it was tried first, if it did not work at once. */
    triedAt: instant(),
    trouble: json(Trouble),
  },
  (t) => [
    index().on(t.ticketId, t.dueAt),
    index("ticket_plans_open")
      .on(t.dueAt)
      .where(sql`${t.state} = 'planned'`),
    check("ticket_plans_failed", sql`${t.state} <> 'failed' or ${t.trouble} is not null`),
    settingHasValue("ticket_plans", t),
    givenOnce("ticket_plans", t),
    index().on(t.fieldId),
  ],
);

/** Within which time staff answer, and when they are there, in one row once the operator has said so. */
export const replyTimes = snakeCase.table(
  "reply_times",
  {
    /** There is only one. */
    id: boolean().primaryKey().default(true),
    week: json(WorkWeek).notNull(),
    restDays: json(RestDays).notNull(),
    targets: json(ReplyTargets).notNull(),
    showsTargets: boolean().notNull(),
    showsHours: boolean().notNull(),
  },
  (t) => [check("reply_times_one", sql`${t.id}`)],
);

/** Who is reminded of an answer, and how many minutes of working time after it was due. */
export const replyReminders = snakeCase.table(
  "reply_reminders",
  {
    id: id<ReplyReminderId>(),
    minutes: integer().notNull(),
    /** Whether everybody in the department is reminded, and not who takes care of the ticket or one person. */
    isForAll: boolean().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
  },
  (t) => [
    unique("reply_reminders_once").on(t.minutes, t.isForAll, t.adminId).nullsNotDistinct(),
    check("reply_reminders_reader", sql`not ${t.isForAll} or ${t.adminId} is null`),
    index().on(t.adminId),
  ],
);

/**
 * That somebody waited for an answer, known by the first message that was not answered then. It moves along with that
 * message when tickets are merged or split.
 */
export const ticketWaits = snakeCase.table(
  "ticket_waits",
  {
    replyId: uuid()
      .$type<TicketReplyId>()
      .primaryKey()
      .references(() => ticketReplies.id, { onDelete: "cascade" }),
    /** Whether nobody had answered in the ticket before. */
    isFirst: boolean().notNull(),
    /** How urgent it was when it was settled until when an answer is due. */
    priority: priority().notNull(),
    dueAt: instant(),
    answeredAt: instant(),
  },
  (t) => [
    index("ticket_waits_open")
      .on(t.dueAt)
      .where(sql`${t.answeredAt} is null`),
  ],
);

/** Of which answers somebody was reminded. */
export const ticketReminders = snakeCase.table(
  "ticket_reminders",
  {
    replyId: uuid()
      .$type<TicketReplyId>()
      .notNull()
      .references(() => ticketWaits.replyId, { onDelete: "cascade" }),
    reminderId: uuid()
      .$type<ReplyReminderId>()
      .notNull()
      .references(() => replyReminders.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.replyId, t.reminderId] }), index().on(t.reminderId)],
);

/** An answer staff can insert. */
export const cannedReplies = snakeCase.table("canned_replies", {
  id: id<CannedReplyId>(),
  category: text().notNull().default(""),
  name: text().notNull(),
  message: json(TranslatedBody).notNull(),
});

/** Into which messages a canned reply was put, by which staff see which ones are of use. */
export const cannedReplyUses = snakeCase.table(
  "canned_reply_uses",
  {
    cannedReplyId: uuid()
      .$type<CannedReplyId>()
      .notNull()
      .references(() => cannedReplies.id, { onDelete: "cascade" }),
    replyId: uuid()
      .$type<TicketReplyId>()
      .notNull()
      .references(() => ticketReplies.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.cannedReplyId, t.replyId] }), index().on(t.replyId)],
);

export const announcements = snakeCase.table(
  "announcements",
  {
    id: id<AnnouncementId>(),
    title: json(TranslatedLine).notNull(),
    body: json(TranslatedBody).notNull(),
    /** Who has written it. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** The title and the body in every language, in the form in which texts are compared when someone searches. */
    searchable: text().notNull(),
    /** Readers see it from then on. Without a time it is a draft. */
    publishedAt: instant(),
    readers: readers().$type<NewsReaders>().notNull().default("everyone"),
    places: json(Schema.Array(NewsPlace)).notNull().default(NewsPlace.literals),
    /** What it tells of, which is one of these at most. */
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id, { onDelete: "set null" }),
    priceChangeId: uuid()
      .$type<PriceChangeId>()
      .references(() => priceChanges.id, { onDelete: "set null" }),
    networkIssueId: uuid()
      .$type<NetworkIssueId>()
      .references((): AnyPgColumn => networkIssues.id, { onDelete: "set null" }),
    /** Whether it is published together with that. */
    isAwaiting: boolean().notNull().default(false),
    views: bigint({ mode: "number" }).notNull().default(0),
    /** Feed readers learn by it what has become another text. */
    updatedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.productId),
    index().on(t.priceChangeId),
    index().on(t.networkIssueId),
    check("announcements_subject", sql`num_nonnulls(${t.productId}, ${t.priceChangeId}, ${t.networkIssueId}) <= 1`),
  ],
);

/** A section of the knowledge base. */
export const categories = snakeCase.table(
  "categories",
  {
    id: id<CategoryId>(),
    parentId: uuid()
      .$type<CategoryId>()
      .references((): AnyPgColumn => categories.id),
    name: json(TranslatedLine).notNull(),
    readers: readers().notNull().default("everyone"),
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
      .references(() => categories.id),
    title: json(TranslatedLine).notNull(),
    /** One empty line stands between two paragraphs, so that a translation can be compared with the original. */
    body: json(TranslatedBody).notNull(),
    /** The title and the body in every language, in the form in which texts are compared when someone searches. */
    searchable: text().notNull(),
    /** What search engines show. */
    searchTexts: json(SearchTexts).notNull().default(noSearchTexts),
    views: bigint({ mode: "number" }).notNull().default(0),
    useful: bigint({ mode: "number" }).notNull().default(0),
    useless: bigint({ mode: "number" }).notNull().default(0),
    readers: readers().notNull().default("everyone"),
    position: integer().notNull().default(0),
    tags: json(Schema.Array(Tag)).notNull().default([]),
    /** Readers see it from then on. Without a time it is a draft. */
    publishedAt: instant(),
    updatedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.categoryId)],
);

/** Who has written an article in a language, and what of the original it was translated from. */
export const articleTexts = snakeCase.table(
  "article_texts",
  {
    articleId: uuid()
      .$type<ArticleId>()
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    language: text().$type<Language>().notNull(),
    /** The original has none. */
    source: json(ArticleSource),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    changedAt: instant().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.articleId, t.language] }),
    uniqueIndex()
      .on(t.articleId)
      .where(sql`${t.source} is null`),
    index().on(t.adminId),
  ],
);

/** What was written of an article since readers see it, and is not published. */
export const articleDrafts = snakeCase.table(
  "article_drafts",
  {
    articleId: uuid()
      .$type<ArticleId>()
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    language: text().$type<Language>().notNull(),
    text: json(ArticleText).notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    changedAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.articleId, t.language] }), index().on(t.adminId)],
);

/** What readers looked for in the help each day and did not find. */
export const missedSearches = snakeCase.table(
  "missed_searches",
  {
    day: day().notNull(),
    language: text().$type<Language>().notNull(),
    search: text().notNull(),
    times: integer().notNull().default(1),
    lastAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.language, t.search] })],
);

/** Files for customers. Each is either in the directory of files or elsewhere. */
export const downloads = snakeCase.table(
  "downloads",
  {
    id: id<DownloadId>(),
    categoryId: uuid()
      .$type<CategoryId>()
      .notNull()
      .references(() => categories.id),
    title: json(TranslatedLine).notNull(),
    body: json(TranslatedNotes).notNull(),
    /** The same as for an article. */
    searchable: text().notNull(),
    /** For `Owners` the two tables below say of what. */
    access: text().$type<DownloadAccess["_tag"]>().notNull(),
    position: integer().notNull().default(0),
    url: address(),
    name: text(),
    size: bigint({ mode: "number" }),
    storedAs: text(),
    storeId: storeOf(),
    /** When wsctl last looked whether it can be downloaded, and why it could not. */
    checkedAt: instant(),
    problem: json(DownloadProblem),
    downloads: bigint({ mode: "number" }).notNull().default(0),
    updatedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.categoryId),
    unique().on(t.storedAs),
    index().on(t.storeId),
    check("downloads_access", sql`${t.access} in ('Everyone', 'Customers', 'Owners', 'Nobody')`),
    check("downloads_place", sql`num_nonnulls(${t.url}, ${t.storedAs}) = 1`),
    check("downloads_file", sql`num_nonnulls(${t.name}, ${t.size}, ${t.storedAs}) in (0, 3)`),
    check("downloads_store", sql`${t.storeId} is null or ${t.storedAs} is not null`),
    check("downloads_problem", sql`${t.problem} is null or ${t.checkedAt} is not null`),
  ],
);

/** The products whose customers can have a file. A product is not deleted as long as there is one for it. */
export const downloadProducts = snakeCase.table(
  "download_products",
  {
    downloadId: uuid()
      .$type<DownloadId>()
      .notNull()
      .references(() => downloads.id, { onDelete: "cascade" }),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id),
  },
  (t) => [primaryKey({ columns: [t.downloadId, t.productId] }), index().on(t.productId)],
);

/** Files that others took the place of. They are kept for some time, as the new one may not be what it should be. */
export const formerFiles = snakeCase.table(
  "former_files",
  {
    id: id<FormerFileId>(),
    downloadId: uuid()
      .$type<DownloadId>()
      .notNull()
      .references(() => downloads.id, { onDelete: "cascade" }),
    name: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    storedAs: text().notNull(),
    storeId: storeOf(),
    keptUntil: instant().notNull(),
  },
  (t) => [index().on(t.downloadId), unique().on(t.storedAs), index().on(t.storeId)],
);

/** Pictures that texts of the operator show. */
export const pictures = snakeCase.table(
  "pictures",
  {
    id: id<PictureId>(),
    name: text().notNull(),
    type: text().$type<PictureType>().notNull(),
    /** In pixels, as it is looked at. */
    width: integer().notNull(),
    height: integer().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    storedAs: text().notNull(),
    storeId: storeOf(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    /** Since when it is this file. Another one can take its place at the same address. */
    since: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [unique().on(t.storedAs), index().on(t.storeId)],
);

/** What disturbs the operation or will. As long as nothing is told of it, it is a draft and has no status. */
export const networkIssues = snakeCase.table(
  "network_issues",
  {
    id: id<NetworkIssueId>(),
    title: json(TranslatedLine).notNull(),
    kind: issueKind().notNull(),
    serverId: uuid()
      .$type<ServerId>()
      .references(() => servers.id, { onDelete: "set null" }),
    /** What of the server is affected. */
    parts: json(Schema.Array(ServerPart)).notNull(),
    priority: priority().notNull(),
    startsAt: instant().notNull(),
    /** How it stands, as the last of its updates has it. */
    status: issueStatus(),
    endsAt: instant(),
    nextAt: instant(),
    /** When mails about it were sent the last time. */
    mailedAt: instant(),
    updatedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.serverId),
    check("network_issues_end", sql`${t.endsAt} >= ${t.startsAt}`),
    check("network_issues_resolved", sql`${t.status} is distinct from 'resolved' or ${t.endsAt} is not null`),
    check("network_issues_draft", sql`${t.status} is not null or (${t.endsAt} is null and ${t.nextAt} is null)`),
  ],
);

/** What was told of an issue. Nobody rewrites it. */
export const issueUpdates = snakeCase.table(
  "issue_updates",
  {
    id: id<IssueUpdateId>(),
    issueId: uuid()
      .$type<NetworkIssueId>()
      .notNull()
      .references(() => networkIssues.id, { onDelete: "cascade" }),
    status: issueStatus().notNull(),
    body: json(TranslatedBody).notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    postedAt: instant().notNull(),
    /** To how many it went as a mail. The log of the mails has less if some were erased since. */
    mailed: integer().notNull().default(0),
  },
  (t) => [index().on(t.issueId), index().on(t.adminId)],
);

/** Where a customer follows a server without a service on it, or does not follow one with a service. */
export const serverFollowings = snakeCase.table(
  "server_followings",
  {
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    serverId: uuid()
      .$type<ServerId>()
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    isFollowed: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.customerId, t.serverId] }), index().on(t.serverId)],
);

/** What a customer has said about one issue, whatever they follow otherwise. */
export const issueFollowings = snakeCase.table(
  "issue_followings",
  {
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    issueId: uuid()
      .$type<NetworkIssueId>()
      .notNull()
      .references(() => networkIssues.id, { onDelete: "cascade" }),
    isFollowed: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.customerId, t.issueId] }), index().on(t.issueId)],
);

/** The addresses of those who follow the network without an account. They have shown that these are theirs. */
export const followers = snakeCase.table(
  "followers",
  {
    email: text().$type<Email>().primaryKey(),
    language: text().$type<Language>().notNull(),
    since: instant().notNull(),
  },
  (t) => [check("followers_email_lower", sql`${t.email} = lower(${t.email})`)],
);

/** What was learned from an issue. */
export const issueSummaries = snakeCase.table(
  "issue_summaries",
  {
    issueId: uuid()
      .$type<NetworkIssueId>()
      .primaryKey()
      .references(() => networkIssues.id, { onDelete: "cascade" }),
    body: json(TranslatedBody).notNull(),
    measures: json(Schema.Array(Measure)).notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** Customers see it since then. */
    publishedAt: instant(),
  },
  (t) => [index().on(t.adminId)],
);
