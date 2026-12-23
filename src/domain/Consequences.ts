/** What something that staff are about to do brings with it. They see it before they do it. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { ServiceName } from "./Reference.ts";

export const Consequence = Schema.TaggedUnion({
  /** So many mails go out. */
  Mails: { count: Schema.Int },
  /** A service is suspended on another day than before if nobody pays. Without a day it goes on. */
  Suspension: { service: ServiceName, from: Schema.NullOr(CalendarDate), to: Schema.NullOr(CalendarDate) },
});
export type Consequence = typeof Consequence.Type;

export const Consequences = Schema.Array(Consequence);
export type Consequences = typeof Consequences.Type;
