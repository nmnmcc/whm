/** The installation itself: its settings, its staff and its records of outside calls. */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  doublePrecision,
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
import { Jwk } from "effect/jose";

import { type CopyName, SftpTarget, StepTaken } from "#domain/Backups";
import { BlockedArea } from "#domain/Blocks";
import type { CaptchaPlace } from "#domain/Captcha";
import { type Period, Rhythm } from "#domain/Dispatches";
import { ExportColumn, type ExportKind, Filter } from "#domain/Exports";
import { Attempt, DeliveryStatus, Event, EventName, HookConditions } from "#domain/Hooks";
import {
  AdminId,
  type ApiKeyId,
  type BackupRunId,
  type BlockId,
  type SiteClosingId,
  type DispatchId,
  type ExportId,
  type FailureId,
  type HookDeliveryId,
  type HookId,
  type LookFileId,
  type MailId,
  type PortraitId,
  type RoleId,
  type StoreId,
  type TemplateFileId,
  type TemplateId,
  type TemplateVersionId,
  type TrustedNetworkId,
  type VersionId,
} from "#domain/Ids";
import { Names, Task } from "#domain/Job";
import type { Language } from "#domain/Language";
import { JobAttempt } from "#domain/Logs";
import type { LookFileKind, LookFileType } from "#domain/Look";
import { Matter } from "#domain/Matter";
import { Draft, Drafts, type Topic } from "#domain/Message";
import { Permission } from "#domain/Permission";
import type { PictureType } from "#domain/Pictures";
import { ReportName } from "#domain/Reports";
import type { RuleName } from "#domain/SettingsVersions";
import { AccessRequest, Departure } from "#domain/Staff";
import { FileKind } from "#domain/Stores";
import { Delivery, type TemplateName, usualDelivery } from "#domain/Templates";
import { Email, type HostName, WebAddress } from "#domain/Text";
import { TranslatedNotes } from "#domain/Translated";
import { Trouble } from "#domain/Trouble";
import {
  type AfterAnswer,
  Counter,
  type DigestHour,
  DocumentKind,
  QueueKind,
  type QueueLook,
  NoticeWays,
  SignInNotice,
} from "#domain/Vocabulary";

import { address, bytes, day, id, instant, json, network, occasion } from "../columns.ts";

export const deliveryStatus = pgEnum("delivery_status", DeliveryStatus.literals);

/** A group of settings as a JSON document, whose schema the code that reads it knows. */
export const settings = snakeCase.table("settings", {
  key: text().primaryKey(),
  value: json(Schema.Json).notNull(),
});

/** What a rule of the operator is to be once somebody publishes it. */
export const settingDrafts = snakeCase.table(
  "setting_drafts",
  {
    rule: text().$type<RuleName>().primaryKey(),
    /** Some rules can be without a value, which is `null` here as well. */
    value: json(Schema.Json),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    changedAt: instant().notNull(),
  },
  (t) => [index().on(t.adminId)],
);

/** The rules of the operator as they once were, all of them each time. The newest version is what `settings` has. */
export const settingVersions = snakeCase.table(
  "setting_versions",
  {
    number: integer().primaryKey(),
    value: json(Schema.Json).notNull(),
    /** Those that are different from the version before. */
    rules: text().$type<RuleName>().array().notNull(),
    note: text().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    publishedAt: instant().notNull(),
  },
  (t) => [index().on(t.adminId)],
);

export const documentKind = pgEnum("document_kind", DocumentKind.literals);
export const counter = pgEnum("counter", Counter.literals);

/**
 * The last number of each counter, and the day on which it was given. The
 * rows stay locked until the transaction that took a number ends, so that
 * there are no gaps.
 */
export const counters = snakeCase.table("counters", {
  name: counter().primaryKey(),
  last: bigint({ mode: "number" }).notNull(),
  lastOn: day(),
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

/**
 * How often strangers have tried what has a limit. A try is taken from those
 * that they have, and comes back after a while. The table is not in the log
 * of the database, as nobody misses it after a crash.
 */
export const tries = snakeCase.table("tries", {
  /** A digest of who tried what, as that can have the address of a person. */
  subject: bytes().primaryKey(),
  /** When none is missing any more. */
  backAt: instant().notNull(),
});

/**
 * What came of the calls to which a program gave a key of its own, so that it
 * can ask again without anything being done again. A call is noted with the
 * first change that it makes.
 */
export const keptCalls = snakeCase.table(
  "kept_calls",
  {
    /** A digest of the session or of the ID of the key that made the call. */
    caller: bytes().notNull(),
    key: text().notNull(),
    /** A digest of what was asked for. */
    fingerprint: bytes().notNull(),
    /** The one of several calls at the same time that does it. */
    holder: uuid().notNull(),
    /** Sealed, as it can have a secret. There is none before the call ends, or if wsctl did not live to see that. */
    answer: bytes(),
    begunAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.caller, t.key] }), index().on(t.begunAt)],
);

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
    /** What does not wait for them, although they may see it. */
    leavesOut: json(Schema.Array(QueueKind))
      .notNull()
      .default(sql`'[]'`),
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
    /** Without one the administrator has still to choose it, or does without. */
    passwordHash: text(),
    passwordSince: instant(),
    totpSecret: bytes(),
    totpSince: instant(),
    language: text().$type<Language>().notNull(),
    timeZone: text(),
    /** What the administrator wants mails about, and at which hour of their day the one comes that gathers some of them. */
    notices: json(NoticeWays).notNull(),
    digestHour: integer().$type<DigestHour>().notNull().default(7),
    /** What they have mails about that concerns how they sign in. */
    signInNotices: json(Schema.Array(SignInNotice)).notNull().default(SignInNotice.literals),
    /** What stands below each of their answers. */
    signature: text().notNull().default(""),
    afterAnswer: text().$type<AfterAnswer>().notNull().default("stay"),
    queueLook: text().$type<QueueLook>().notNull().default("list"),
    /** What they ask for that their role does not let them do. */
    request: json(AccessRequest),
    /** Which address calendar programs have for the calendar of the administrator, if there is one. */
    calendarId: uuid(),
    disabled: boolean().notNull().default(false),
    /** When they are to be shut out, and what becomes then of what they had, by the word of a colleague. */
    leavesAt: instant(),
    departure: json(Schema.Struct({ ...Departure.fields, byId: Schema.NullOr(AdminId) })),
    /** The colleague who has made the account. Nobody has for the first one. */
    madeById: uuid().$type<AdminId>(),
    /** Up to where they have read what they are told, and the newest release that they were told of. */
    readUntil: instant()
      .notNull()
      .default(sql`now()`),
    readRelease: text(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    /**
     * Since when a browser has to have been used to count as theirs. Whoever was signed out everywhere is a stranger
     * to every browser from then on, as somebody else may have been in one of them.
     */
    knownSince: instant(),
    lastLoginAt: instant(),
  },
  (t) => [
    unique("admins_email_taken").on(t.email),
    foreignKey({ columns: [t.madeById], foreignColumns: [t.id] }).onDelete("set null"),
    check("admins_email_lower", sql`${t.email} = lower(${t.email})`),
    check("admins_password", sql`(${t.passwordHash} is null) = (${t.passwordSince} is null)`),
    check("admins_leaves_once", sql`(${t.leavesAt} is null) = (${t.departure} is null)`),
    check("admins_stays_out", sql`${t.leavesAt} is null or not ${t.disabled}`),
    check("admins_totp", sql`(${t.totpSecret} is null) = (${t.totpSince} is null)`),
  ],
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
    permissions: json(Schema.Array(Permission)).notNull(),
    /** The networks the key may be used from; none means any. */
    networks: json(Schema.Array(Schema.IpNetworkFromString)).notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    /** From when on it does nothing any more. Without one it has no end. It stays, so that a program can be told why. */
    expiresAt: instant(),
    /** Its last characters, by which whoever has it finds it. */
    ending: text().notNull(),
    /** The key that was made to take its place. */
    successorId: uuid().$type<ApiKeyId>(),
    /** Whether its owner has got the mail that it ends soon. */
    isEndTold: boolean().notNull().default(false),
  },
  (t) => [
    unique("api_keys_digest_taken").on(t.digest),
    foreignKey({ columns: [t.successorId], foreignColumns: [t.id] }).onDelete("set null"),
  ],
);

/**
 * What a program did with its key on a day, and its last call then. This is written every few seconds while programs
 * work, so it stands apart from the keys, on which every answer to a program depends.
 */
export const keyDays = snakeCase.table(
  "key_days",
  {
    keyId: uuid()
      .$type<ApiKeyId>()
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    day: day().notNull(),
    calls: integer().notNull(),
    refused: integer().notNull(),
    /** In milliseconds, all of them together. */
    took: bigint({ mode: "number" }).notNull(),
    lastAt: instant().notNull(),
    lastFrom: text().notNull(),
    lastStatus: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.keyId, t.day] }),
    check("key_days_refused", sql`${t.refused} between 0 and ${t.calls}`),
  ],
);

/** The keys with which wsctl signs who somebody is, for other programs. Their age says which of them does so now. */
export const signingKeys = snakeCase.table("signing_keys", {
  /** By this name, programs know which key has signed. */
  kid: text().primaryKey(),
  publicKey: json(Jwk.PublicJwk).notNull(),
  /** The private half, sealed for `signing`. */
  sealed: bytes().notNull(),
  createdAt: instant().notNull(),
});

/**
 * Networks to which something is closed, and domains with whose addresses nobody makes an account. One that wsctl made by
 * itself stands beside that of staff, as it ends soon and leaves passkeys alone.
 */
export const blocks = snakeCase.table(
  "blocks",
  {
    id: id<BlockId>(),
    network: network(),
    /** What is closed to the network. */
    areas: json(Schema.Array(BlockedArea)),
    domain: text().$type<HostName>(),
    reason: text().notNull(),
    isAutomatic: boolean().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** Without an end it lasts until it is removed. */
    until: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    uniqueIndex("blocks_network_taken")
      .on(t.network)
      .where(sql`not ${t.isAutomatic}`),
    uniqueIndex("blocks_network_paused")
      .on(t.network)
      .where(sql`${t.isAutomatic}`),
    unique("blocks_domain_taken").on(t.domain),
    check(
      "blocks_subject",
      sql`num_nonnulls(${t.network}, ${t.domain}) = 1 and (${t.network} is null) = (${t.areas} is null)`,
    ),
  ],
);

/** When the pages for customers were closed, are, and will be. SiteClosings do not overlap. */
export const siteClosings = snakeCase.table(
  "site_closings",
  {
    id: id<SiteClosingId>(),
    startsAt: instant().notNull(),
    /** Without an end it lasts until somebody opens the pages. */
    endsAt: instant(),
    announcedFor: integer().notNull(),
    text: json(TranslatedNotes).notNull(),
    url: json(WebAddress),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.startsAt),
    index().on(t.adminId),
    check("site_closings_end", sql`${t.endsAt} is null or ${t.endsAt} >= ${t.startsAt}`),
  ],
);

/**
 * How often the pages of an own website asked the store on a day. This is written every few seconds, so no answer that is
 * kept shows it.
 */
export const websiteDays = snakeCase.table(
  "website_days",
  {
    /** Its origin, such as `https://example.com`. */
    website: text().notNull(),
    day: day().notNull(),
    hits: integer().notNull(),
    lastAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.website, t.day] })],
);

/**
 * How often a block turned somebody away on a day. This is written every few seconds while programs try, so it stands
 * apart from the blocks, on which every answer depends.
 */
export const blockDays = snakeCase.table(
  "block_days",
  {
    blockId: uuid()
      .$type<BlockId>()
      .notNull()
      .references(() => blocks.id, { onDelete: "cascade" }),
    day: day().notNull(),
    hits: integer().notNull(),
    lastAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockId, t.day] })],
);

/** Networks that are never blocked, such as that of the office. */
export const trustedNetworks = snakeCase.table(
  "trusted_networks",
  {
    id: id<TrustedNetworkId>(),
    network: network().notNull(),
    name: text().notNull(),
  },
  (t) => [unique("trusted_networks_network_taken").on(t.network)],
);

/** How often people were asked on a day to show that they are there, and how often they did. */
export const captchaDays = snakeCase.table(
  "captcha_days",
  {
    day: day().notNull(),
    place: text().$type<CaptchaPlace>().notNull(),
    asked: integer().notNull(),
    passed: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.place] })],
);

/**
 * Either what the operator changed about a message of wsctl, or a template of
 * their own for mails that staff write by hand. One about a service can
 * welcome customers instead of the usual message.
 */
export const mailTemplates = snakeCase.table(
  "mail_templates",
  {
    id: id<TemplateId>(),
    message: text().$type<TemplateName>(),
    name: text(),
    topic: text().$type<Topic>(),
    /** Those of wsctl stand in for the languages that are missing for its messages. */
    drafts: json(Drafts).notNull().default({}),
    /** The message is not sent at all. */
    disabled: boolean().notNull().default(false),
    delivery: json(Delivery).notNull().default(usualDelivery),
  },
  (t) => [
    unique("mail_templates_message_once").on(t.message),
    unique("mail_templates_name_taken").on(t.name),
    check(
      "mail_templates_either",
      sql`case when ${t.message} is null
        then ${t.name} is not null and ${t.topic} is not null and ${t.drafts} <> '{}' and not ${t.disabled}
        else ${t.name} is null and ${t.topic} is null end`,
    ),
  ],
);

/** What the words of a template were in each language, from the first change on. */
export const templateVersions = snakeCase.table(
  "template_versions",
  {
    id: id<TemplateVersionId>(),
    templateId: uuid()
      .$type<TemplateId>()
      .notNull()
      .references(() => mailTemplates.id, { onDelete: "cascade" }),
    language: text().$type<Language>().notNull(),
    draft: json(Draft).notNull(),
    /** What wsctl said then in its place, if it is a message of wsctl. */
    original: json(Draft),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.templateId, t.language, t.id), index().on(t.adminId)],
);

/**
 * A bucket of an object store that files can lie in. Its bucket and its
 * prefix stay as they are, as they say where its files are.
 */
export const stores = snakeCase.table(
  "stores",
  {
    id: id<StoreId>(),
    name: text().notNull(),
    endpoint: address().notNull(),
    region: text().notNull(),
    bucket: text().notNull(),
    prefix: text().notNull(),
    pathStyle: boolean().notNull(),
    accessKey: text().notNull(),
    /** Sealed for `store`. */
    secretKey: bytes().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [unique("stores_name_taken").on(t.name)],
);

export const fileKind = pgEnum("file_kind", FileKind.literals);

/** Where new files of a kind go, if not onto the machine itself. A store is not removed while it is the home of any. */
export const fileHomes = snakeCase.table("file_homes", {
  kind: fileKind().primaryKey(),
  storeId: uuid()
    .$type<StoreId>()
    .notNull()
    .references(() => stores.id),
});

/** Where a file lies: in a store, or on the machine itself without one. */
export const storeOf = () =>
  uuid()
    .$type<StoreId>()
    .references(() => stores.id);

/**
 * The files that make the look, each as it was sent. One that no version and no draft names any more is forgotten, and one
 * that was just sent waits for its form.
 */
export const lookFiles = snakeCase.table(
  "look_files",
  {
    id: id<LookFileId>(),
    kind: text().$type<LookFileKind>().notNull(),
    name: text().notNull(),
    type: text().$type<LookFileType>().notNull(),
    width: doublePrecision().notNull(),
    height: doublePrecision().notNull(),
    storedAs: text().notNull(),
    storeId: storeOf(),
    createdAt: instant().notNull(),
  },
  (t) => [unique().on(t.storedAs), index().on(t.storeId)],
);

/**
 * What administrators read in one mail with all of that day: what a mail by itself would be called, and where it would
 * lead. It waits until the mail is ordered, and is kept for some days for that.
 */
export const digestEntries = snakeCase.table(
  "digest_entries",
  {
    id: id<string>(),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    mailId: uuid().$type<MailId>().notNull(),
    subject: text().notNull(),
    link: text(),
    /** The records and addresses that the mail is about, by which it is found when one of them is erased. */
    names: json(Names).notNull(),
    createdAt: instant().notNull(),
    /** When the mail was ordered that has it. */
    toldAt: instant(),
  },
  (t) => [unique().on(t.adminId, t.mailId), index().on(t.adminId, t.toldAt)],
);

/** The picture of an administrator. Each one that is put up has an ID of its own, so that its address never shows another. */
export const portraits = snakeCase.table(
  "portraits",
  {
    id: id<PortraitId>(),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    name: text().notNull(),
    type: text().$type<PictureType>().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    storedAs: text().notNull(),
    storeId: storeOf(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [unique().on(t.adminId), unique().on(t.storedAs), index().on(t.storeId)],
);

/**
 * How copies of everything are made, in one row once somebody has said where
 * they go, or wsctl has made a key for SFTP.
 */
export const backupPlan = snakeCase.table(
  "backup_plan",
  {
    /** There is only one. */
    id: boolean().primaryKey().default(true),
    storeId: storeOf(),
    sftp: json(SftpTarget),
    keepDays: integer().notNull(),
    /** Sealed for `backup`. With it, wsctl signs in to an SFTP server. */
    privateKey: bytes(),
    publicKey: text(),
    /** When somebody last said how they are made. */
    savedAt: instant()
      .notNull()
      .default(sql`now()`),
    /** When staff last tried a restore, as they have written it down. */
    restoredOn: day(),
  },
  (t) => [
    check("backup_plan_one", sql`${t.id}`),
    check("backup_plan_one_target", sql`${t.storeId} IS NULL OR ${t.sftp} IS NULL`),
    check("backup_plan_key", sql`(${t.privateKey} IS NULL) = (${t.publicKey} IS NULL)`),
  ],
);

/** The copies that were made of everything, and those that were not. A copy is kept no longer than its record. */
export const backupRuns = snakeCase.table(
  "backup_runs",
  {
    id: id<BackupRunId>(),
    name: text().$type<CopyName>().notNull(),
    version: text().notNull(),
    startedAt: instant().notNull(),
    /** In bytes, and larger than a number of 32 bits can be. */
    databaseBytes: bigint({ mode: "number" }),
    attachmentBytes: bigint({ mode: "number" }),
    writtenBytes: bigint({ mode: "number" }),
    steps: json(Schema.Array(StepTaken)).notNull().default([]),
  },
  (t) => [index().on(t.startedAt)],
);

/**
 * The versions of wsctl for which the tables were brought up to date, one after the other. The last one works with them
 * now.
 */
export const versions = snakeCase.table("versions", {
  id: id<VersionId>(),
  version: text().notNull(),
  /** The commit of its source, if that lay in a repository. */
  commit: text(),
  /** The name of the backup that was made before, if there was anything yet. */
  backup: text(),
  at: instant()
    .notNull()
    .default(sql`now()`),
});

/** A file that goes along with every mail of a template. */
export const templateFiles = snakeCase.table(
  "template_files",
  {
    id: id<TemplateFileId>(),
    templateId: uuid()
      .$type<TemplateId>()
      .notNull()
      .references(() => mailTemplates.id, { onDelete: "cascade" }),
    name: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    /** A random name, by which its store knows it. */
    storedAs: text().notNull(),
    storeId: storeOf(),
  },
  (t) => [index().on(t.templateId), unique().on(t.storedAs), index().on(t.storeId)],
);

/** A job that was given up. Staff have it done again, or do without. */
export const failures = snakeCase.table("failures", {
  id: id<FailureId>(),
  /** Sealed for `job`, since a mail job can hold a one-time link. */
  job: bytes().notNull(),
  /** What staff read without opening the sealed job. */
  task: json(Task).notNull(),
  matter: json(Matter),
  /** The records and addresses that it names. By them it is found when one of them is erased. */
  names: json(Names).notNull(),
  /** What it was about: the name of a service or domain, or the number of an invoice. */
  subject: text().notNull(),
  /** The money that has moved and is not booked, by which it is written down once. It stays until staff have decided. */
  moved: text().unique(),
  /** Why it was given up, when it was tried the last time and how many milliseconds that took. */
  trouble: json(Trouble).notNull(),
  took: integer(),
  occasion: occasion(),
  createdAt: instant()
    .notNull()
    .default(sql`now()`),
  /** The times before that, the oldest first. */
  earlier: json(Schema.Array(JobAttempt)).notNull().default([]),
});

/**
 * How the jobs went that are to be tried again, as the queue only counts the times. Whoever does one takes it out of
 * here, or puts it into what was given up.
 */
export const attempts = snakeCase.table("attempts", {
  /** By which the queue knows it. */
  jobId: text().primaryKey(),
  names: json(Names).notNull(),
  /** The oldest first. */
  made: json(Schema.Array(JobAttempt)).notNull(),
});

/** A table that staff put together for their spreadsheets, to be run again whenever they want it. */
export const exports = snakeCase.table("exports", {
  id: id<ExportId>(),
  name: text().notNull(),
  kind: text().$type<ExportKind>().notNull(),
  columns: json(Schema.Array(ExportColumn)).notNull(),
  filters: json(Schema.Array(Filter)).notNull(),
});

/** Reports and exports that go out by themselves as one mail again and again. */
export const dispatches = snakeCase.table("dispatches", {
  id: id<DispatchId>(),
  reports: json(Schema.Array(ReportName)).notNull(),
  rhythm: json(Rhythm).notNull(),
  /** The hour of the day where the operator is. */
  hour: integer().notNull(),
  period: text().$type<Period>().notNull(),
  withFiles: boolean().notNull(),
  /** Those who get it and do not work here. */
  addresses: json(Schema.Array(Email)).notNull(),
  enabled: boolean().notNull().default(true),
  /** What was due until then has gone out, or nobody wanted it. */
  settledAt: instant().notNull(),
  sentAt: instant(),
});

/** The exports that go out with one. As long as there is such a one, an export cannot be deleted. */
export const dispatchExports = snakeCase.table(
  "dispatch_exports",
  {
    dispatchId: uuid()
      .$type<DispatchId>()
      .notNull()
      .references(() => dispatches.id, { onDelete: "cascade" }),
    exportId: uuid()
      .$type<ExportId>()
      .notNull()
      .references(() => exports.id),
  },
  (t) => [primaryKey({ columns: [t.dispatchId, t.exportId] }), index().on(t.exportId)],
);

/** The administrators who get one. */
export const dispatchAdmins = snakeCase.table(
  "dispatch_admins",
  {
    dispatchId: uuid()
      .$type<DispatchId>()
      .notNull()
      .references(() => dispatches.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.dispatchId, t.adminId] }), index().on(t.adminId)],
);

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
    failingSince: instant(),
  },
  (t) => [unique("hooks_name_taken").on(t.name)],
);

/** An event on its way to where a hook leads, and what came of it. */
export const hookDeliveries = snakeCase.table(
  "hook_deliveries",
  {
    id: id<HookDeliveryId>(),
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
