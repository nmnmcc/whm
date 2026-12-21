/** What the page around the demo asks of the thread in which the world is. */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { Transferable } from "effect/workers";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";
import { Money } from "#domain/Money";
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

/** What is done before the world is open, one after the other. */
export const Step = Schema.Literals(["files", "database", "server", "guests"]);
export type Step = typeof Step.Type;

/** How far the world is. */
export const Progress = Schema.TaggedUnion({
  Underway: { step: Step },
  Open: { today: CalendarDate },
});
export type Progress = typeof Progress.Type;

/** What wsctl has done in a day, which is then over. */
export const Day = Schema.Struct({
  today: CalendarDate,
  invoices: Schema.Int,
  payments: Schema.Int,
  mails: Schema.Int,
});
export type Day = typeof Day.Type;

/** The channels that customers pay through by scanning a code, by the providers that reach them. */
export const Channel = Schema.Literals(["alipay-global", "wechat-pay-global"]);
export type Channel = typeof Channel.Type;

/** A code that waits on a screen to be scanned and paid. */
export const Code = Schema.Struct({ channel: Channel, trade: Schema.String, amount: Money, subject: Schema.String });
export type Code = typeof Code.Type;

export const Stage = RpcGroup.make(
  /** Until it is open. Everything else that is asked before is answered then. */
  Rpc.make("Progress", { success: Progress, stream: true }),
  Rpc.make("Answer", { payload: Request, success: Answer }),
  /** Lets a day pass. */
  Rpc.make("PassDay", { success: Day }),
  /** Lets another customer sit down at the window for customers. Nobody else does, as only they get in there. */
  Rpc.make("Welcome", { payload: { email: Schema.String } }),
  /** The mails since the world was opened, the latest first. */
  Rpc.make("Letters", { success: Schema.Array(Letter), stream: true }),
  /** The codes that wait to be scanned, the latest first, whenever they change. */
  Rpc.make("Codes", { success: Schema.Array(Code), stream: true }),
  /** Pays what a code asks for, as the customer would in the app of the channel, which then tells wsctl. */
  Rpc.make("Scan", { payload: { channel: Channel, trade: Schema.String } }),
  /** A file that came with a mail. */
  Rpc.make("Enclosure", {
    payload: { letter: Schema.String, name: Schema.String },
    success: Schema.Struct({ type: Schema.String, content: Transferable.Uint8Array }),
  }),
);
