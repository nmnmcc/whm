/** The backups of a service at its panel: which there are, having one made, and going back to one. */
import { Array, Option, Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";

/** What a backup can hold. Each is brought back by itself, as far as the panel can do that. */
export const BackupPart = Schema.Literals(["files", "databases", "mail"]);
export type BackupPart = typeof BackupPart.Type;

/** When a backup was made. Some panels tell only the day. */
export const BackupTime = Schema.Union([CalendarDate, Schema.DateTimeUtc]);
export type BackupTime = typeof BackupTime.Type;

/** A backup of a service, as its panel tells. */
export const SiteBackup = Schema.Struct({
  /** What the panel calls it. */
  id: Schema.String,
  madeAt: BackupTime,
  /** What can be brought back from it. */
  parts: Schema.Array(BackupPart),
  /** Nothing if the panel does not tell. */
  megabytes: Schema.NullOr(Schema.Finite),
});
export type SiteBackup = typeof SiteBackup.Type;

/** Whether a backup is still made, or what comes from one is still brought back, or what has become of that. */
export const BackupStep = Schema.Literals(["making", "restoring", "done", "failed"]);
export type BackupStep = typeof BackupStep.Type;

/** What is brought back, and from which backup. */
export const Restoration = Schema.Struct({ id: Schema.String, madeAt: BackupTime, parts: Schema.Array(BackupPart) });
export type Restoration = typeof Restoration.Type;

/** What was last ordered at the backups of a service: one that is made, one that is gone back to, or both. */
export const SiteBackupRun = Schema.Struct({
  step: BackupStep,
  /** Nothing if a backup is only made. */
  restores: Schema.NullOr(Restoration),
  startedAt: Schema.DateTimeUtc,
  /** Nothing as long as it goes on. */
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type SiteBackupRun = typeof SiteBackupRun.Type;

/** The backups of a service, and what can be done with them. */
export const SiteBackups = Schema.Struct({
  /** The latest first. */
  backups: Schema.Array(SiteBackup),
  /** How many are kept. The oldest goes for a new one then. Nothing if the panel does not tell. */
  most: Schema.NullOr(Schema.Int),
  /** Whether the panel makes one at any time. */
  makes: Schema.Boolean,
  /** What comes back from every backup that is gone back to, whatever else is chosen. */
  always: Schema.Array(BackupPart),
  /**
   * With what the passwords of that day come back: with the files those of the control panel and of FTP, with the
   * databases those of who gets into them, and with the mail those of the mailboxes. Whoever knew one can use it again.
   */
  passwords: Schema.Array(BackupPart),
  run: Schema.NullOr(SiteBackupRun),
});
export type SiteBackups = typeof SiteBackups.Type;

/** What is brought back from a backup. What has changed there since is lost. */
export const Restoring = Schema.Struct({
  parts: Schema.Array(BackupPart).check(Schema.isMinLength(1), Schema.isUnique()),
  /** Whether a backup is made before, so that this can be taken back as well. */
  savesFirst: Schema.Boolean,
});
export type Restoring = typeof Restoring.Type;

/**
 * Whether a new backup would be kept in place of one, as no more than some are kept. They are given with the latest
 * first.
 */
export const givesWay = ({ backups, most }: Pick<SiteBackups, "backups" | "most">, id: string): boolean =>
  most !== null &&
  Option.exists(
    Array.findFirstIndex(backups, (one) => one.id === id),
    (index) => index >= most - 1,
  );
