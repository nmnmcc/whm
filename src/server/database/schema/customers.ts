/** Customers, those who act for them, and what is on record about them. */
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, pgEnum, snakeCase, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { Schema } from "effect";

import { Activity } from "#domain/Activity";
import { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import type {
  ActivityId,
  AdminId,
  ContactId,
  CustomerGroupId,
  CustomerId,
  EmailLogId,
  MailId,
  PayMethodId,
  TaxIdCheckId,
  TicketReplyId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { MessageName } from "#domain/Message";
import type { AuthorityName, GatewayName } from "#domain/Modules";
import type { Month } from "#domain/Payments";
import type { Phone } from "#domain/Phone";
import type { CurrencyCode, Email } from "#domain/Text";
import { ActorKind, ContactMailKind, ContactPermission, CustomerStatus, TokenPurpose } from "#domain/Vocabulary";

import { bytes, id, instant, json } from "../columns.ts";
import { currencies, customerGroups } from "./catalog.ts";
import { admins } from "./system.ts";

export const actorKind = pgEnum("actor_kind", ActorKind.literals);
export const customerStatus = pgEnum("customer_status", CustomerStatus.literals);
export const tokenPurpose = pgEnum("token_purpose", TokenPurpose.literals);

/**
 * The account that everything bought belongs to, and the login of its owner.
 * All of its money is in one currency, which is fixed once anything was
 * bought. Its credit is the sum of its credit entries, kept by the database.
 */
export const customers = snakeCase.table(
  "customers",
  {
    id: id<CustomerId>(),
    groupId: uuid()
      .$type<CustomerGroupId>()
      .references(() => customerGroups.id, { onDelete: "set null" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    status: customerStatus().notNull().default("active"),
    email: text().$type<Email>().notNull(),
    /** Without one the owner cannot sign in. */
    passwordHash: text(),
    totpSecret: bytes(),
    /** The whole name, written as its bearer writes it. */
    name: text().notNull(),
    company: text().notNull().default(""),
    address: json(Address),
    phone: text().$type<Phone>(),
    taxId: text().notNull().default(""),
    /** The number that an authority has confirmed last, without spaces. It counts only as long as `taxId` is that number. */
    confirmedTaxId: text(),
    language: text().$type<Language>().notNull(),
    /** Where the customer lives, if that is not where the operator does. */
    timeZone: text(),
    credit: bigint({ mode: "number" }).$type<Amount.Amount>().notNull().default(Amount.zero),
    taxExempt: boolean().notNull().default(false),
    lateFeeExempt: boolean().notNull().default(false),
    /** Never suspended or ended for not paying. */
    overdueExempt: boolean().notNull().default(false),
    /** Whether each service and each domain is renewed with an invoice of its own. */
    separateInvoices: boolean().notNull().default(false),
    separateLines: boolean().notNull().default(false),
    marketing: boolean().notNull().default(false),
    notes: text().notNull().default(""),
    verifiedAt: instant(),
    lastLoginAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("customers_email_taken").on(t.email),
    index().on(t.groupId),
    check("customers_email_lower", sql`${t.email} = lower(${t.email})`),
    check("customers_credit_covers", sql`${t.credit} >= 0`),
  ],
);

/** What an authority answered about the tax number of a customer. It is evidence, so a trigger keeps it as it is. */
export const taxIdChecks = snakeCase.table(
  "tax_id_checks",
  {
    id: id<TaxIdCheckId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    number: text().notNull(),
    authority: text().$type<AuthorityName>().notNull(),
    isValid: boolean().notNull(),
    name: text().notNull(),
    address: text().notNull(),
    reference: text().notNull(),
    checkedAt: instant().notNull(),
  },
  (t) => [index().on(t.customerId)],
);

/** Someone a customer lets into the account, or tells about it. */
export const contacts = snakeCase.table(
  "contacts",
  {
    id: id<ContactId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    email: text().$type<Email>().notNull(),
    /** Whether they may sign in, once they have chosen a password. */
    canSignIn: boolean().notNull(),
    passwordHash: text(),
    totpSecret: bytes(),
    name: text().notNull(),
    phone: text().$type<Phone>(),
    language: text().$type<Language>().notNull(),
    permissions: json(Schema.Array(ContactPermission)).notNull(),
    /** The kinds of mail copied to them. */
    copies: json(Schema.Array(ContactMailKind)).notNull(),
    lastLoginAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("contacts_email_taken").on(t.email),
    index().on(t.customerId),
    check("contacts_email_lower", sql`${t.email} = lower(${t.email})`),
    check("contacts_sign_in", sql`${t.canSignIn} or num_nonnulls(${t.passwordHash}, ${t.totpSecret}) = 0`),
  ],
);

/** The addresses people sign in with. Triggers keep it, so that no two accounts share one. */
export const logins = snakeCase.table("logins", { email: text().$type<Email>().primaryKey() });

/** A payment method kept at a gateway, of which only the gateway's token is known here. */
export const payMethods = snakeCase.table(
  "pay_methods",
  {
    id: id<PayMethodId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    gateway: text().$type<GatewayName>().notNull(),
    token: text().notNull(),
    /** What the gateway tells about it, such as the brand and the last digits of a card. */
    label: text().notNull(),
    /** What the customer calls it. */
    name: text().notNull().default(""),
    /** The last month in which it is valid, written `YYYY-MM`. A bank account has none. */
    expires: text().$type<Month>(),
    /** Whether its holder was told that it ends this month. */
    endingTold: boolean().notNull().default(false),
    /** Where its bills go, if not to the address of the account. */
    address: json(Address),
    isDefault: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique().on(t.customerId, t.gateway, t.token),
    check("pay_methods_expires_month", sql`${t.expires} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    uniqueIndex("pay_methods_one_default")
      .on(t.customerId)
      .where(sql`${t.isDefault}`),
  ],
);

/**
 * Someone signed in: an administrator, or a customer in person, through a
 * contact or through an administrator acting for the customer.
 */
export const sessions = snakeCase.table(
  "sessions",
  {
    digest: bytes().primaryKey(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "cascade" }),
    ip: text().notNull(),
    createdAt: instant().notNull(),
    expiresAt: instant().notNull(),
  },
  (t) => [
    index().on(t.expiresAt),
    index().on(t.adminId),
    index().on(t.customerId),
    index().on(t.contactId),
    check(
      "sessions_subject",
      sql`num_nonnulls(${t.adminId}, ${t.customerId}) > 0 and (${t.contactId} is null or (${t.customerId} is not null and ${t.adminId} is null))`,
    ),
  ],
);

/** A one-time secret sent to someone, or a one-time code that was used. */
export const tokens = snakeCase.table(
  "tokens",
  {
    digest: bytes().primaryKey(),
    purpose: tokenPurpose().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "cascade" }),
    expiresAt: instant().notNull(),
  },
  (t) => [
    index().on(t.expiresAt),
    check("tokens_subject", sql`num_nonnulls(${t.adminId}, ${t.customerId}, ${t.contactId}) = 1`),
  ],
);

/** An entry of the audit log. */
export const activities = snakeCase.table(
  "activities",
  {
    id: id<ActivityId>(),
    actor: actorKind().notNull(),
    /** The ID of the administrator or customer who acted. */
    actorId: uuid().$type<AdminId | CustomerId>(),
    /** The contact who acted for the customer. */
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "set null" }),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id),
    activity: json(Activity).notNull(),
    ip: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.customerId, t.id),
    index().on(t.actorId, t.id),
    index().on(t.createdAt),
    /** What happened to a ticket. */
    index("activities_ticket")
      .on(sql`(${t.activity}->>'ticketId')`, t.id)
      .where(sql`${t.activity} ? 'ticketId'`),
    check("activities_actor", sql`(${t.actorId} is not null) = (${t.actor} in ('admin', 'customer'))`),
  ],
);

/**
 * A mail to one of its recipients, without its secrets. Each attempt writes
 * it anew until it is sent; after that nobody sends it again.
 */
export const emailLogs = snakeCase.table(
  "email_logs",
  {
    id: id<EmailLogId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Whether it went to someone of the account, where they find it, and not to somebody else about the account. */
    isOwn: boolean().notNull(),
    mailId: uuid().$type<MailId>().notNull(),
    /**
     * The message of a ticket that it repeats. A migration refers it to that,
     * as the tickets refer to the customers: if it is deleted, so is this.
     */
    replyId: uuid().$type<TicketReplyId>(),
    message: text().$type<MessageName>().notNull(),
    recipient: text().$type<Email>().notNull(),
    language: text().$type<Language>().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    sentAt: instant(),
    /** Why it is not sent. Without a reason the operator had stopped all mails. */
    error: text(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("email_logs_once").on(t.mailId, t.recipient),
    index().on(t.customerId, t.id),
    index().on(t.replyId),
    check("email_logs_outcome", sql`${t.sentAt} is null or ${t.error} is null`),
  ],
);
