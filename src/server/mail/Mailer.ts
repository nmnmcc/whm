/** Sends mails. */
import { Context, type Effect } from "effect";

import type { Language } from "#domain/Language";
import type { Rendition } from "#domain/Templates";
import type { Email } from "#domain/Text";

import type { ModuleError } from "../modules/ModuleError.ts";
import type { Enclosure } from "./Enclosures.ts";
import type { Login } from "./Login.ts";

export interface Letter extends Rendition {
  /** Stays the same when the letter is sent again, so that programs can tell that they have it. */
  readonly id: string;
  /** Programs show letters together that have one of these in common, and repeat them when someone answers. */
  readonly references: ReadonlyArray<string>;
  /** Without an address it comes from that of the route. */
  readonly from: { readonly name: string; readonly address: Email | null };
  readonly to: { readonly address: Email; readonly name: string | null };
  /** Who gets a copy, for all to see. Each copy is a letter of its own. */
  readonly copies: ReadonlyArray<Email>;
  /** Who gets this very letter: the one whom it is to, or whoever gets a copy. */
  readonly recipient: Email;
  readonly replyTo: Email | null;
  readonly language: Language;
  /** What programs call for a reader who wants no more letters of this kind. */
  readonly unsubscribe: URL | null;
  readonly enclosures: ReadonlyArray<Enclosure>;
}

/** A mail server that takes letters from wsctl, and the address from which they come. */
export interface Route {
  readonly login: Login;
  readonly from: Email;
}

/** A route as people know it: the mail server with its port, and the address from which letters come. */
export interface Named {
  readonly address: string;
  readonly from: Email;
}

export const named = ({ from, login: { hostname, port } }: Route): Named => ({
  address: `${hostname}:${port}`,
  from,
});

export class Mailer extends Context.Service<
  Mailer,
  {
    /** Sends a letter on a route, or on the one that the environment names. */
    readonly send: (route: Route | null, letter: Letter) => Effect.Effect<void, ModuleError>;
    /** Finds out whether a mail server lets wsctl in. */
    readonly check: (route: Route) => Effect.Effect<void, ModuleError>;
    /** What the environment names. Without it, letters leave only on the route of a mail account. */
    readonly usual: Named | null;
  }
>()("wsctl/server/mail/Mailer") {}
