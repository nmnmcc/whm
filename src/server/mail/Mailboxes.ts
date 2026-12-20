/** Opens mailboxes, to take out what has arrived in them. */
import { Context, type Effect, type Scope } from "effect";

import type { ModuleError } from "../modules/ModuleError.ts";
import type { Login } from "./Login.ts";

/** A mail that waits in a mailbox. */
export interface Waiting {
  /** Its number, which no other mail gets as long as the validity of the mailbox stays. */
  readonly uid: number;
  /** In bytes. */
  readonly size: number;
}

export interface Mailbox {
  readonly validity: bigint;
  /** The first ones that wait, the oldest first. */
  readonly waiting: ReadonlyArray<Waiting>;
  /** Whether there are more than those. */
  readonly isMore: boolean;
  /** The beginning of a mail, or all of it if it is not longer. */
  readonly read: (uid: number, bytes: number) => Effect.Effect<Uint8Array, ModuleError>;
  readonly remove: (uid: number) => Effect.Effect<void, ModuleError>;
}

export class Mailboxes extends Context.Service<
  Mailboxes,
  {
    /** Opens the inbox of an account. It closes with the scope. */
    readonly open: (login: Login) => Effect.Effect<Mailbox, ModuleError, Scope.Scope>;
  }
>()("wsctl/server/mail/Mailboxes") {}
