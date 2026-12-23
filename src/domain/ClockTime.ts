/** A time on the clocks of the operator, written `HH:MM`. Times in this form compare as text. */
import { Schema } from "effect";

import { expects } from "./Problem.ts";

export const ClockTime = Schema.String.check(
  Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/, expects("clock_time")),
).pipe(Schema.brand("ClockTime"));
export type ClockTime = typeof ClockTime.Type;
