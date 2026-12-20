/** Sends mails. */
import { Context, type Effect } from "effect";

import type { Language } from "#domain/Language";
import type { Rendition } from "#domain/Templates";
import type { Email } from "#domain/Text";

import type { ModuleError } from "../modules/ModuleError.ts";
import type { Enclosure } from "./Enclosures.ts";

export interface Letter extends Rendition {
  /** Stays the same when the letter is sent again, so that programs can tell that they have it. */
  readonly id: string;
  /** Letters of one conversation have the same. */
  readonly thread: string | null;
  readonly sender: string;
  readonly to: { readonly address: Email; readonly name: string | null };
  readonly replyTo: Email | null;
  readonly language: Language;
  /** What programs call for a reader who wants no more letters of this kind. */
  readonly unsubscribe: URL | null;
  readonly enclosures: ReadonlyArray<Enclosure>;
}

export class Mailer extends Context.Service<
  Mailer,
  {
    readonly send: (letter: Letter) => Effect.Effect<void, ModuleError>;
    /** Whether letters leave, and are not only written into the log of the program. */
    readonly isReal: boolean;
  }
>()("whm/server/mail/Mailer") {}
