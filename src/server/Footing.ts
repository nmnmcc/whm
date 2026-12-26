/**
 * What wsctl stands on, none of which is written in its database: the disk, the mail server, the web server in front,
 * the clocks, and what the internet knows of the domains that its mails come from.
 */
import { Context, Effect, Layer, type Option } from "effect";

import type { SenderRecord } from "#domain/MailAccounts";

import type { Named } from "./mail/Mailer.ts";

/** How much of a disk is free, in bytes. */
export interface Disk {
  readonly free: number;
  readonly size: number;
}

/** The mail server that the environment names. */
export interface MailServer extends Named {
  /** Why it does not let wsctl in, if it does not. */
  readonly trouble: string | null;
}

export class Footing extends Context.Service<
  Footing,
  {
    /** The commit of the source that runs, if it lies in a repository. */
    readonly commit: string | null;
    /** The disk that has the directory of data. */
    readonly disk: Effect.Effect<Disk | null>;
    readonly mailServer: Effect.Effect<MailServer | null>;
    /** What a domain has by which its own mails are told from forged ones, or nothing if nobody could tell. */
    readonly records: (domain: string) => Effect.Effect<Option.Option<ReadonlyArray<SenderRecord>>>;
    /** Whether wsctl believes the web server in front of it, if there has to be one. */
    readonly isProxyKnown: boolean | null;
    /** How many seconds the clock of the database is ahead. */
    readonly clockLead: Effect.Effect<number>;
  }
>()("wsctl/server/Footing") {
  /** Where there is nothing of all this, as in a browser. */
  static readonly none = Layer.succeed(this, {
    commit: null,
    disk: Effect.succeed(null),
    mailServer: Effect.succeed(null),
    records: () => Effect.succeedNone,
    isProxyKnown: null,
    clockLead: Effect.succeed(0),
  });
}
