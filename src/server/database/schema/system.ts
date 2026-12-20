/** The installation itself: its settings, its staff and its records of outside calls. */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import { Arrangement } from "#domain/Arrangement";
import { Attempt, DeliveryStatus, Event, EventName, HookConditions } from "#domain/Hooks";
import type {
  AdminId,
  ApiKeyId,
  DeliveryId,
  FailureId,
  HookId,
  ModuleLogId,
  RoleId,
  WelcomeTemplateId,
} from "#domain/Ids";
import { Job, Trouble } from "#domain/Job";
import type { Language } from "#domain/Language";
import { Drafts, type MessageName, TranslatedDraft } from "#domain/Message";
import type { Email } from "#domain/Text";
import { Permission, StaffNotice } from "#domain/Vocabulary";

import { bytes, id, instant, json } from "../columns.ts";

export const deliveryStatus = pgEnum("delivery_status", DeliveryStatus.literals);

/** A group of settings as a JSON document, whose schema the code that reads it knows. */
export const settings = snakeCase.table("settings", {
  key: text().primaryKey(),
  value: json(Schema.Json).notNull(),
});

/** Gap-free numbers. The row stays locked until the transaction that took a number ends. */
export const counters = snakeCase.table("counters", {
  name: text().primaryKey(),
  last: bigint({ mode: "number" }).notNull().default(0),
});

/**
 * What is being done outside of a transaction. Nobody else begins with the
 * same subject before it ends, or before its time is over because the process
 * that did it is gone.
 */
export const leases = snakeCase.table("leases", {
  subject: text().primaryKey(),
  holder: uuid().notNull(),
  until: instant().notNull(),
});

const transactionId = customType<{ data: string }>({ dataType: () => "xid8" });

/**
 * Which transactions have changed which tables. Triggers note it, and
 * `Changes` finds out with it what is still as it was read. The notes of
 * yesterday serve nobody.
 */
export const changes = snakeCase.table(
  "changes",
  {
    transaction: transactionId()
      .notNull()
      .default(sql`pg_current_xact_id()`),
    relation: text().notNull(),
    at: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.transaction, t.relation] })],
);

/** Permissions shared by administrators. */
export const roles = snakeCase.table(
  "roles",
  {
    id: id<RoleId>(),
    name: text().notNull(),
    permissions: json(Schema.Array(Permission)).notNull(),
  },
  (t) => [unique("roles_name_taken").on(t.name)],
);

export const admins = snakeCase.table(
  "admins",
  {
    id: id<AdminId>(),
    roleId: uuid()
      .$type<RoleId>()
      .notNull()
      .references(() => roles.id),
    email: text().$type<Email>().notNull(),
    name: text().notNull(),
    /** Without one the administrator has still to choose it. */
    passwordHash: text(),
    totpSecret: bytes(),
    language: text().$type<Language>().notNull(),
    timeZone: text(),
    /** What the administrator wants mails about. */
    notices: json(Schema.Array(StaffNotice)).notNull(),
    /** How they like their first page. What it does not name is there as it is at first. */
    overview: json(Arrangement)
      .notNull()
      .default(sql`'[]'`),
    disabled: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastLoginAt: instant(),
  },
  (t) => [unique("admins_email_taken").on(t.email), check("admins_email_lower", sql`${t.email} = lower(${t.email})`)],
);

/** Lets a program act for an administrator. */
export const apiKeys = snakeCase.table(
  "api_keys",
  {
    id: id<ApiKeyId>(),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    digest: bytes().notNull(),
    description: text().notNull(),
    /** The networks the key may be used from; none means any. */
    networks: json(Schema.Array(Schema.IpNetworkFromString)).notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastUsedAt: instant(),
  },
  (t) => [unique("api_keys_digest_taken").on(t.digest)],
);

/** What the operator changed about a message: its words in some languages, or that it is not sent at all. */
export const emailTemplates = snakeCase.table("email_templates", {
  message: text().$type<MessageName>().primaryKey(),
  drafts: json(Drafts).notNull().default({}),
  disabled: boolean().notNull().default(false),
});

/** Welcomes a service instead of the usual message, if its product asks for that. */
export const welcomeTemplates = snakeCase.table(
  "welcome_templates",
  {
    id: id<WelcomeTemplateId>(),
    name: text().notNull(),
    drafts: json(TranslatedDraft).notNull(),
  },
  (t) => [unique("welcome_templates_name_taken").on(t.name)],
);

/** A job that was given up. Staff have it done again, or do without. */
export const failures = snakeCase.table("failures", {
  id: id<FailureId>(),
  job: json(Job).notNull(),
  /** What it was about: the name of a service or domain, or the number of an invoice. */
  subject: text().notNull(),
  trouble: json(Trouble).notNull(),
  createdAt: instant()
    .notNull()
    .default(sql`now()`),
});

/** A call to a panel, registrar or gateway, without its secrets. */
export const moduleLogs = snakeCase.table("module_logs", {
  id: id<ModuleLogId>(),
  module: text().notNull(),
  action: text().notNull(),
  request: text().notNull(),
  response: text().notNull(),
  failed: boolean().notNull(),
  createdAt: instant()
    .notNull()
    .default(sql`now()`),
});

/** Has a program, a channel or someone told of what happens. Triggers keep what its conditions name from being deleted. */
export const hooks = snakeCase.table(
  "hooks",
  {
    id: id<HookId>(),
    name: text().notNull(),
    enabled: boolean().notNull(),
    events: json(Schema.Array(EventName)).notNull(),
    conditions: json(HookConditions).notNull(),
    withContact: boolean().notNull(),
    language: text().$type<Language>().notNull(),
    /** Sealed as a whole, for the address of a channel is a secret too. */
    destination: bytes().notNull(),
    /** What events are signed with, and what they were signed with before as long as receivers may still know only that. */
    secret: bytes().notNull(),
    formerSecret: bytes(),
    failingSince: instant(),
  },
  (t) => [unique("hooks_name_taken").on(t.name), check("hooks_events", sql`jsonb_array_length(${t.events}) > 0`)],
);

/** An event on its way to where a hook leads, and what came of it. */
export const deliveries = snakeCase.table(
  "deliveries",
  {
    id: id<DeliveryId>(),
    hookId: uuid()
      .$type<HookId>()
      .notNull()
      .references(() => hooks.id, { onDelete: "cascade" }),
    event: json(Event).notNull(),
    status: deliveryStatus().notNull().default("waiting"),
    attempts: json(Schema.Array(Attempt)).notNull().default([]),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.hookId, t.id), index().on(t.createdAt)],
);
