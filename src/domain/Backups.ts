/**
 * Copies of everything that wsctl keeps, made once a day and kept for some
 * days on a server that takes files by SFTP, or in a bucket of an object store.
 */
import { Array, DateTime, Option, Schema, String } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { BackupRunId, StoreId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { HostName, Line, OptionalLine } from "./Text.ts";
import { Trouble } from "./Trouble.ts";

/** As `ssh-keygen -l` shows the fingerprint of a key. */
export const HostKey = Schema.String.check(Schema.isPattern(/^SHA256:[A-Za-z0-9+/]{43}$/u, expects("host_key")));

/** Where the copies go. */
export const Target = Schema.TaggedUnion({
  /** A server that takes files by SFTP. wsctl signs in there with a key of its own. */
  Sftp: {
    host: HostName,
    port: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65_535 })),
    user: Line,
    /** Relative to the home of the user, unless it begins with a slash. Empty for the home itself. */
    directory: OptionalLine,
    /** The fingerprint of the key of the server, so that no other server gets the copies. */
    hostKey: HostKey,
  },
  /** A bucket of the file storage. The copies lie under `backups/` there. */
  Bucket: { storeId: StoreId },
});
export type Target = typeof Target.Type;

export const SftpTarget = Target.cases.Sftp;
export type SftpTarget = typeof SftpTarget.Type;

export const BackupPlan = Schema.Struct({
  /** Where the copies go, or nowhere, and then none is made. */
  target: Schema.NullOr(Target),
  /** For how many days a copy is kept. The newest is kept anyway. */
  keepDays: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3650 })),
  /** The day on which staff last tried whether a copy can be restored, as they have written it down. */
  restoredOn: Schema.NullOr(CalendarDate),
});
export type BackupPlan = typeof BackupPlan.Type;

export const BackupView = Schema.Struct({
  ...BackupPlan.fields,
  /** The key with which wsctl signs in to an SFTP server, as `authorized_keys` takes it, once there is one. */
  publicKey: Schema.NullOr(Schema.String),
  /** Where the copies go, in a word: the name of the server or of the bucket. */
  place: Schema.NullOr(Schema.String),
  /** When the last copy was made that was found to be whole. */
  madeAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When the next one is made, unless there is nowhere for it to go. */
  nextAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How often it was tried in vain since the last copy. */
  failures: Schema.Int,
});
export type BackupView = typeof BackupView.Type;

/** The name of a copy, such as `wsctl-20261221T030000Z.tar`, which says when it was made. */
export const CopyName = Schema.String.check(
  Schema.isPattern(/^wsctl-\d{8}T\d{6}Z\.tar$/u, { expected: "the name of a copy" }),
);
export type CopyName = typeof CopyName.Type;

/** To the second, as copies are made once a day, and seldom more than once a minute. */
export const nameOf = (madeAt: DateTime.Utc): CopyName =>
  `wsctl-${String.replaceAll(/[-:]|\.\d{3}/gu, "")(DateTime.formatIso(madeAt))}.tar`;

/** When a copy was made, if the name is one of a copy. */
export const madeAtOf = (name: string): Option.Option<DateTime.Utc> =>
  Option.flatMap(
    String.match(/^wsctl-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.tar$/u)(name),
    ([, year, month, day, hours, minutes, seconds]) =>
      DateTime.make(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}Z`),
  );

export const CopyView = Schema.Struct({
  name: CopyName,
  size: Schema.Int,
  madeAt: Schema.DateTimeUtc,
});
export type CopyView = typeof CopyView.Type;

/**
 * What is done for a copy, one after the other: the database is written into a file, the place answers, the copy is
 * written there, and it is read again to see that it is what was written.
 */
export const BackupStep = Schema.Literals(["dump", "connect", "write", "verify"]);
export type BackupStep = typeof BackupStep.Type;

/** A step that has ended. */
export const StepTaken = Schema.Struct({
  step: BackupStep,
  /** In milliseconds. */
  took: Schema.Int,
  /** Why it did not end well. Nothing comes after such a step. */
  trouble: Schema.NullOr(Trouble),
});
export type StepTaken = typeof StepTaken.Type;

/** How a copy was made, or was not. All sizes are in bytes. */
export const BackupRun = Schema.Struct({
  id: BackupRunId,
  /** What the copy is called where it lies. */
  name: CopyName,
  /** The version of wsctl that has made it, and that can read it. */
  version: Schema.String,
  startedAt: Schema.DateTimeUtc,
  /** What the copy is made of, as soon as the database is written down. */
  databaseBytes: Schema.NullOr(Schema.Int),
  attachmentBytes: Schema.NullOr(Schema.Int),
  /** How much of it has got to the place, once that has ended. */
  writtenBytes: Schema.NullOr(Schema.Int),
  steps: Schema.Array(StepTaken),
  /** Whether it is being made now. */
  isGoingOn: Schema.Boolean,
});
export type BackupRun = typeof BackupRun.Type;

/** What has become of a copy. One that nobody works on any more, and that never came to an end, broke off. */
export const BackupState = Schema.Literals(["verified", "failed", "going_on", "broken_off"]);
export type BackupState = typeof BackupState.Type;

export const troubleIn = (steps: ReadonlyArray<StepTaken>): StepTaken["trouble"] =>
  Option.getOrNull(Option.flatMapNullishOr(Array.last(steps), ({ trouble }) => trouble));

export const stateOf = ({ isGoingOn, steps }: Pick<BackupRun, "isGoingOn" | "steps">): BackupState =>
  troubleIn(steps) !== null
    ? "failed"
    : steps.length === BackupStep.literals.length
      ? "verified"
      : isGoingOn
        ? "going_on"
        : "broken_off";

/** How long all steps took together, in milliseconds. */
export const tookOf = (steps: ReadonlyArray<StepTaken>): number =>
  Array.reduce(steps, 0, (sum, { took }) => sum + took);
