/** Whether wsctl is well, and whether it is ready for customers. */
import { Array, pipe, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Connection } from "./Connections.ts";
import { LimitedTask } from "./DailyWork.ts";
import { HookId, ServerId } from "./Ids.ts";
import { SenderProof } from "./MailAccounts.ts";
import { ServerCheck } from "./Vocabulary.ts";

/** Something that the staff should look at. */
export const Finding = Schema.TaggedUnion({
  /** A server that does not take connections where wsctl looks at it every minute, and since when. */
  ServerSilent: {
    id: ServerId,
    name: Schema.String,
    checks: Schema.NonEmptyArray(ServerCheck),
    since: Schema.DateTimeUtc,
  },
  /** The daily work has not ended when it should have. */
  DailyWorkLate: { endedAt: Schema.NullOr(Schema.DateTimeUtc) },
  /** A task of the daily work has more to do than it may do by itself, and waits until staff have it done. */
  TaskHeldBack: { task: LimitedTask, count: Schema.Int, limit: Schema.Int },
  /** Jobs are not begun with, as if nobody were there to do them. */
  JobsWaiting: { jobs: Schema.Int, since: Schema.DateTimeUtc },
  /** Less than a tenth of the disk is free that has the directory of data. In bytes. */
  DiskFull: { free: Schema.Finite, size: Schema.Finite },
  /** No mail server is set up. Mails are only written into the log of the program. */
  MailsOnlyLogged: {},
  /** The mail server that the environment names does not answer, or does not let wsctl in. */
  MailServerClosed: { address: Schema.String, detail: Schema.String },
  /** Mails of the last days that did not get away. */
  MailsNotSent: { mails: Schema.Int },
  /** A domain that mails come from, and what other mail servers do not find there. */
  SenderUnproven: { domain: Schema.String, lacks: Schema.Array(SenderProof) },
  /** Mails of the last days that mail servers have given back. That there are none is not known, so it is never fine. */
  MailsReturned: { mails: Schema.Int },
  WorkFailed: { jobs: Schema.Int },
  /** A panel, registrar or payment provider that did not answer the last time, and how often it did not on this day. */
  SystemSilent: { module: Schema.String, calls: Schema.Int },
  /**
   * Services that cost something by how much of them is used, and of which nobody has told for two days how much that
   * is. None of it can be invoiced.
   */
  UseUnknown: { services: Schema.Int },
  /** Files for customers that could not be downloaded when wsctl last looked, which it does once a day. */
  FilesUnavailable: { files: Schema.Int },
  HookFailing: { id: HookId, name: Schema.String, since: Schema.DateTimeUtc },
  /** A key of the API that ends within a week, or that has ended and is still there. */
  KeyEnding: { name: Schema.String, owner: Schema.String, expiresAt: Schema.DateTimeUtc, hasEnded: Schema.Boolean },
  /** A secret by which another system knows wsctl, such as that of a mailbox, that is over within two weeks or already. */
  SecretEnding: { connection: Connection, name: Schema.String, endsOn: CalendarDate, hasEnded: Schema.Boolean },
  /** wsctl does not believe the web server in front of it, so that all visitors seem to be one. */
  ProxyUnknown: {},
  /** The clocks of wsctl and of its database do not agree, by so many seconds. */
  ClocksApart: { seconds: Schema.Int },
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
export const CheckName = Schema.Literals(checks);
export type CheckName = typeof CheckName.Type;

/** What runs. */
export const Program = Schema.Struct({
  version: Schema.String,
  /** The commit of the source, if it lies in a repository. */
  commit: Schema.NullOr(Schema.String),
  /** What wsctl runs on. */
  engine: Schema.String,
  /** The version of PostgreSQL. */
  database: Schema.String,
});
export type Program = typeof Program.Type;

/**
 * How wsctl was brought from one version to another, or, without one that it came from, how its plugins were. The backup
 * was made before, and is the way back.
 */
export const Update = Schema.Struct({
  from: Schema.NullOr(Schema.String),
  to: Schema.String,
  at: Schema.DateTimeUtc,
  backup: Schema.String,
});
export type Update = typeof Update.Type;

/** How much there is of everything, and when what is done every day was done the last time. */
export const Vitals = Schema.Struct({
  databaseBytes: Schema.Int,
  /** The disk that has the directory of data. In bytes. */
  disk: Schema.NullOr(Schema.Struct({ free: Schema.Finite, size: Schema.Finite })),
  attachments: Schema.Int,
  attachmentBytes: Schema.Int,
  /** Jobs that are to be done now or later. */
  jobs: Schema.Int,
  /** When the daily work ended the last time. */
  dailyWork: Schema.NullOr(Schema.DateTimeUtc),
  /** When wsctl made its last backup, or nothing as long as it makes none because they have nowhere to go. */
  backups: Schema.NullOr(Schema.Struct({ madeAt: Schema.NullOr(Schema.DateTimeUtc) })),
  lastUpdate: Schema.NullOr(Update),
});

export const Health = Schema.Struct({
  program: Program,
  /** What the staff should look at, the worst first. */
  findings: Schema.Array(Finding),
  /**
   * What was looked at and is well, by what would have been found otherwise. What nobody does, or has done yet, is
   * not among them: it cannot have gone wrong, but it is not well either.
   */
  fine: Schema.Array(CheckName),
  vitals: Vitals,
});
export type Health = typeof Health.Type;

/** The changes that made the tables what they are. */
export const Migrations = Schema.Struct({
  applied: Schema.Int,
  /** The names of those that came with this version, and that the database still lacks. */
  pending: Schema.Array(Schema.String),
  /** The names of those that the database has, and that only a newer version knows. */
  unknown: Schema.Array(Schema.String),
});
export type Migrations = typeof Migrations.Type;

/** Whether the tables are as this version knows them. */
export const areCurrent = ({ pending, unknown }: Migrations): boolean =>
  Array.isReadonlyArrayEmpty(pending) && Array.isReadonlyArrayEmpty(unknown);

const Installed = Schema.Struct({ program: Program, migrations: Migrations });

/** How an installation is, as the command `status` tells it. Only tables that are up to date can tell more. */
export const Status = Schema.Union([Schema.Struct({ ...Installed.fields, ...Health.fields }), Installed]);
export type Status = typeof Status.Type;

/** Something that was looked at, by what is found if it is not well, and what there is to say of it. */
export const Check = Schema.Struct({ name: Schema.String, ok: Schema.Boolean, says: Schema.String });
export type Check = typeof Check.Type;

/** What the command `doctor` tells. */
export const Examination = Schema.Struct({ checks: Schema.Array(Check) });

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
export const RequiredStep = Schema.Literals(["company", "mail", "payment", "product"]);
export type RequiredStep = typeof RequiredStep.Type;

export const StepState = Schema.Struct({ step: Step, isDone: Schema.Boolean });
export type StepState = typeof StepState.Type;

export const isRequired: (step: Step) => step is RequiredStep = Schema.is(RequiredStep);

/** What is still to be done until customers can come. */
export const stepsLeft = (steps: ReadonlyArray<StepState>): ReadonlyArray<RequiredStep> =>
  pipe(
    steps,
    Array.filter(({ isDone }) => !isDone),
    Array.map(({ step }) => step),
    Array.filter(isRequired),
  );
