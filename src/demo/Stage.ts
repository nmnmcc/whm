/** What the page around the demo asks of the thread in which the world is. */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { Transferable } from "effect/workers";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";
import { ZoneName } from "#domain/Text";

import { Answer, Request } from "./Exchange.ts";

/** How a world begins. */
export const Opening = Schema.fromJsonString(
  Schema.Struct({
    /** Where the pages of wsctl are for this visitor. */
    url: Schema.URLFromString,
    /** Where the files of the demo are. */
    files: Schema.URLFromString,
    /** The language and the time zone of the visitor, whom everyone in the demo resembles in that. */
    language: Language,
    timeZone: ZoneName,
  }),
);
export type Opening = typeof Opening.Type;

/** A mail as it would have left the house. */
export const Letter = Schema.Struct({
  id: Schema.String,
  sender: Schema.String,
  recipient: Schema.String,
  subject: Schema.String,
  html: Schema.String,
  enclosures: Schema.Array(Schema.String),
});
export type Letter = typeof Letter.Type;

export const Stage = RpcGroup.make(
  Rpc.make("Answer", { payload: Request, success: Answer }),
  Rpc.make("Today", { success: CalendarDate }),
  /** Lets a day pass, and answers which one it is then. */
  Rpc.make("PassDay", { success: CalendarDate }),
  /** Lets another customer sit down at the window for customers. Nobody else does, as only they get in there. */
  Rpc.make("Welcome", { payload: { email: Schema.String } }),
  /** The mails since the world was opened, the latest first. */
  Rpc.make("Letters", { success: Schema.Array(Letter), stream: true }),
  /** A file that came with a mail. */
  Rpc.make("Enclosure", {
    payload: { letter: Schema.String, name: Schema.String },
    success: Schema.Struct({ type: Schema.String, content: Transferable.Uint8Array }),
  }),
);
