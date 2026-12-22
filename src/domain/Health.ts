/** Whether wsctl is well, and whether it is ready for customers. */
import { Array, Schema, Struct } from "effect";

import { HookId } from "./Ids.ts";

/** Something that the staff should look at. */
export const Finding = Schema.TaggedUnion({
  /** The daily work has not ended when it should have. */
  DailyWorkLate: { endedAt: Schema.NullOr(Schema.DateTimeUtc) },
  /** Jobs are not begun with, as if nobody were there to do them. */
  JobsWaiting: { jobs: Schema.Int, since: Schema.DateTimeUtc },
  /** No mail server is set up. Mails are only written into the log of the program. */
  MailsOnlyLogged: {},
  /** Mails of the last days that did not get away. */
  MailsNotSent: { mails: Schema.Int },
  WorkFailed: { jobs: Schema.Int },
  /** A panel, registrar or payment provider that did not answer the last time, and how often it did not on this day. */
  SystemSilent: { module: Schema.String, calls: Schema.Int },
  HookFailing: { id: HookId, name: Schema.String, since: Schema.DateTimeUtc },
  /** A registrar or payment provider that is in use but does nothing real. */
  TestMode: { module: Schema.String },
  /** wsctl is to make a backup every day, and has not for longer than that. */
  BackupLate: { madeAt: Schema.NullOr(Schema.DateTimeUtc) },
  /** Those who may do everything and sign in with a password alone. */
  OneStepOnly: { admins: Schema.Int },
});
export type Finding = typeof Finding.Type;

/** What is looked at, by what is found if it is not well. */
export const checks = Struct.keys(Finding.cases);

/** What runs, and how much there is of it. */
export const Vitals = Schema.Struct({
  version: Schema.String,
  /** What wsctl runs on. */
  engine: Schema.String,
  database: Schema.String,
  databaseBytes: Schema.Int,
  attachments: Schema.Int,
  attachmentBytes: Schema.Int,
  /** Jobs that are to be done now or later. */
  jobs: Schema.Int,
  /** When wsctl made its last backup, or nothing as long as it makes none because they have nowhere to go. */
  backups: Schema.NullOr(Schema.Struct({ madeAt: Schema.NullOr(Schema.DateTimeUtc) })),
});

export const Health = Schema.Struct({ findings: Schema.Array(Finding), vitals: Vitals });
export type Health = typeof Health.Type;

/** The way from a new installation to the first customer, in an order in which each step finds what it needs. */
export const Step = Schema.Literals([
  "company",
  "security",
  "mail",
  "taxes",
  "currencies",
  "payment",
  "server",
  "product",
  "registrar",
  "extensions",
  "colleagues",
  "order",
]);
export type Step = typeof Step.Type;

/** Nobody can become a customer without these. */
const required: ReadonlyArray<Step> = ["company", "mail", "payment", "product"];

export const StepState = Schema.Struct({ step: Step, isDone: Schema.Boolean });
export type StepState = typeof StepState.Type;

export const isRequired = (step: Step): boolean => Array.contains(required, step);
