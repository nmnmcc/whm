/** A picture of the business: what came in and what was ordered, step by step. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Money } from "./Money.ts";

/** How long the steps are. */
export const Step = Schema.Literals(["day", "month", "year"]);
export type Step = typeof Step.Type;

/** How many steps are shown, with the one that is not over yet. */
export const stepsShown: Readonly<Record<Step, number>> = { day: 30, month: 12, year: 5 };

/** What came in and what was ordered in each step, the first one first. */
export const Trend = Schema.Struct({
  step: Step,
  points: Schema.Array(
    Schema.Struct({
      from: CalendarDate,
      orders: Schema.Int,
      /** After refunds, in the default currency. */
      income: Money,
    }),
  ),
  /** Whether some of it was paid in another currency and is converted at the rates of now. */
  isConverted: Schema.Boolean,
});
export type Trend = typeof Trend.Type;
