/** Opens mailboxes, to take out what has arrived in them. */
import { Context, type Effect, type Option, type Scope } from "effect";

import type { ModuleError } from "../modules/ModuleError.ts";
import type { Login } from "./Login.ts";

/** A mail that waits in a mailbox. */
export interface Waiting {
  /** Its number, which no other mail gets as long as the validity of the mailbox stays. */
  readonly uid: number;
  /** In bytes. */
  readonly size: number;
}

export interface Queue {
  /** The first mails that wait and are not known yet, the oldest first. */
  readonly mails: ReadonlyArray<Waiting>;
  /** Whether there are more than those. */
  readonly isMore: boolean;
  /** The known ones that are no longer there. */
  readonly gone: ReadonlyArray<number>;
}

export interface Mailbox {
  readonly validity: bigint;
  /** What waits there besides the mails that wsctl knows. */
  readonly besides: (known: ReadonlyArray<number>) => Effect.Effect<Queue, ModuleError>;
  /** The beginning of a mail, or all of it if it is not longer. There is none if somebody else has deleted it. */
  readonly read: (uid: number, bytes: number) => Effect.Effect<Option.Option<Uint8Array>, ModuleError>;
  /** Whether the server has not hung up. */
  readonly isOpen: Effect.Effect<boolean>;
  readonly remove: (uid: number) => Effect.Effect<void, ModuleError>;
}

export class Mailboxes extends Context.Service<
  Mailboxes,
  {
    /** Opens the inbox of an account. It closes with the scope. */
    readonly open: (login: Login) => Effect.Effect<Mailbox, ModuleError, Scope.Scope>;
  }
>()("wsctl/server/mail/Mailboxes") {}
