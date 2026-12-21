/**
 * Copies of everything that wsctl keeps, made once a day and kept for some
 * days on a server that takes files by SFTP, or in a bucket of an object store.
 */
import { DateTime, Option, Schema, String } from "effect";

import { StoreId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { HostName, Line, OptionalLine } from "./Text.ts";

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
});
export type BackupPlan = typeof BackupPlan.Type;

export const BackupView = Schema.Struct({
  ...BackupPlan.fields,
  /** The key with which wsctl signs in to an SFTP server, as `authorized_keys` takes it, once there is one. */
  publicKey: Schema.NullOr(Schema.String),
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
