/**
 * What modules were asked by wsctl and what they answered, the tests of all
 * connections, the secrets of modules and those that other programs share with
 * wsctl, and what was asked of wsctl itself without an answer.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, primaryKey, snakeCase, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { Schema } from "effect";

import type { SignInEnd } from "#domain/Applications";
import type {
  AdminId,
  ApplicationId,
  ConnectionTestId,
  CustomerId,
  HookId,
  IdentityProviderId,
  MailAccountId,
  MistakeId,
  ModuleLogId,
  SecretId,
} from "#domain/Ids";
import { Names } from "#domain/Job";
import { Matter } from "#domain/Matter";
import { Device } from "#domain/Sessions";

import { bytes, day, id, instant, json, occasion } from "../columns.ts";
import { searchable } from "../Search.ts";
import { applications, customers, identityProviders } from "./customers.ts";
import { mailAccounts } from "./post.ts";
import { admins, hooks, settings } from "./system.ts";

/** A call to a panel, registrar or gateway, without its secrets. */
export const moduleLogs = snakeCase.table(
  "module_logs",
  {
    id: id<ModuleLogId>(),
    /** Whose services, domains or payments the call was about. What it says of them goes with their account. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** The records that it was about. */
    matters: json(Schema.Array(Matter)).notNull(),
    /** Their IDs, as in the other logs. */
    names: json(Names)
      .notNull()
      .generatedAlwaysAs(sql`jsonb_path_query_array(matters, '$[*].id')`),
    module: text().notNull(),
    action: text().notNull(),
    request: text().notNull(),
    response: text().notNull(),
    failed: boolean().notNull(),
    /** How long the answer took, in milliseconds. What another system tells by itself took none. */
    took: integer(),
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index().on(t.customerId),
    index().on(t.createdAt),
    index().on(t.module, t.id),
    index("module_logs_names").using("gin", t.names),
  ],
);

/** Whether a connection has let wsctl in when it was tested, or saved, which tests it too. */
export const connectionTests = snakeCase.table(
  "connection_tests",
  {
    id: id<ConnectionTestId>(),
    /** Which one, as `keyOf` says it. */
    connection: text().notNull(),
    /** What the other system said if it did not. */
    trouble: text(),
    /** How many milliseconds it took. */
    took: integer().notNull(),
    createdAt: instant().notNull(),
  },
  (t) => [index().on(t.createdAt)],
);

/** The key of the settings of a module, with which goes what is known of them. */
const account = () =>
  text()
    .notNull()
    .references(() => settings.key, { onDelete: "cascade" });

/**
 * The secrets by which other systems know wsctl, such as the password of a mailbox: when each was entered, and until when
 * it is good. The secrets themselves are sealed, with the connections.
 */
export const connectionSecrets = snakeCase.table(
  "connection_secrets",
  {
    /** `keyOf` a connection. */
    connection: text().notNull(),
    setting: text().notNull(),
    /** Nothing if nobody has noted it. */
    changedAt: instant(),
    /** Nobody if a program did, or whoever did is gone. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** The last day on which the other system takes it, if staff have said so. */
    endsOn: day(),
  },
  (t) => [primaryKey({ columns: [t.connection, t.setting] })],
);

/** The settings of a module before one of its secrets was replaced, for what was signed with that one. */
export const formerSettings = snakeCase.table("former_settings", {
  account: account().primaryKey(),
  /** Sealed for `plugin`, as those in use. */
  sealed: bytes().notNull(),
  until: instant().notNull(),
});

/**
 * The secrets by which other programs and wsctl know each other: with which an application shows that it is itself, and
 * with which events of a hook are signed. One that another has replaced works on until it ends.
 */
export const sharedSecrets = snakeCase.table(
  "shared_secrets",
  {
    id: id<SecretId>(),
    applicationId: uuid()
      .$type<ApplicationId>()
      .references(() => applications.id, { onDelete: "cascade" }),
    hookId: uuid()
      .$type<HookId>()
      .references(() => hooks.id, { onDelete: "cascade" }),
    /** Of an application only the digest, as it shows the secret itself. Of a hook the secret, sealed. */
    kept: bytes().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastUsedAt: instant(),
    endsAt: instant(),
  },
  (t) => [
    check("shared_secrets_one_owner", sql`num_nonnulls(${t.applicationId}, ${t.hookId}) = 1`),
    uniqueIndex("shared_secrets_one_of_application")
      .on(t.applicationId)
      .where(sql`${t.endsAt} is null`),
    uniqueIndex("shared_secrets_one_of_hook")
      .on(t.hookId)
      .where(sql`${t.endsAt} is null`),
    index().on(t.applicationId),
    index().on(t.hookId),
    index().on(t.adminId),
  ],
);

/** How often it ended in which way on a day that a program sent somebody here. */
export const applicationDays = snakeCase.table(
  "application_days",
  {
    applicationId: uuid()
      .$type<ApplicationId>()
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    day: day().notNull(),
    end: text().$type<SignInEnd>().notNull(),
    count: integer().notNull(),
    lastAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.applicationId, t.day, t.end] })],
);

/** How often a mailbox was read on a day, and how often that failed. */
export const mailAccountDays = snakeCase.table(
  "mail_account_days",
  {
    accountId: uuid()
      .$type<MailAccountId>()
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    day: day().notNull(),
    worked: integer().notNull(),
    failed: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.day] })],
);

/** How often a service with which people sign in said on a day who somebody is, and how often it did not do its part. */
export const identityProviderDays = snakeCase.table(
  "identity_provider_days",
  {
    providerId: uuid()
      .$type<IdentityProviderId>()
      .notNull()
      .references(() => identityProviders.id, { onDelete: "cascade" }),
    day: day().notNull(),
    worked: integer().notNull(),
    workedAt: instant(),
    failed: integer().notNull(),
    failedAt: instant(),
    /** What the service said when it failed for the last time. */
    trouble: text(),
  },
  (t) => [primaryKey({ columns: [t.providerId, t.day] })],
);

/**
 * At what wsctl itself has failed, so that staff find what somebody tells them
 * the code of. The cause is not here, as it can name anything.
 */
export const mistakes = snakeCase.table(
  "mistakes",
  {
    id: id<MistakeId>(),
    trace: text().notNull().unique(),
    method: text().notNull(),
    path: text().notNull(),
    /** Whose account whoever asked had open. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** With what they came. */
    device: json(Device).notNull(),
    /** The version of wsctl that has failed. */
    version: text().notNull(),
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index().on(t.customerId),
    index().on(t.createdAt),
    index("mistakes_searchable").using("gin", sql`${searchable.mistake(t)} gin_trgm_ops`),
  ],
);
