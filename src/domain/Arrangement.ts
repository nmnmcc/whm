/** The first page of the staff, which all of them arrange as they like it. */
import { Array, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId } from "./Ids.ts";
import { Money } from "./Money.ts";
import type { Need } from "./Permission.ts";
import { CustomerName } from "./Reference.ts";

/** What there is, in the order in which it stands at first, and who may see it. */
export const needsOfPart = {
  waiting: "any",
  todos: "any",
  trend: "reports",
  income: "reports",
  balances: "billing.balances",
  running: "any",
  automation: "logs",
  health: "logs",
  activity: "logs",
  customersOnline: "customers",
  staffOnline: "any",
  servers: "settings",
} satisfies Readonly<Record<string, Need | "any">>;

export const Part = Schema.Literals(Struct.keys(needsOfPart));
export type Part = typeof Part.Type;

/** A part that is folded shows its name, and one that is hidden nothing. Neither is asked for. */
export const PartLook = Schema.Literals(["open", "folded", "hidden"]);
export type PartLook = typeof PartLook.Type;

export const Arrangement = Schema.Array(Schema.Struct({ part: Part, look: PartLook })).check(
  Schema.makeFilter((all) => Array.dedupe(Array.map(all, ({ part }) => part)).length === all.length, {
    expected: "each part once",
    problem: { _tag: "Misshapen", shape: "unique" },
  }),
);
export type Arrangement = typeof Arrangement.Type;

export const Arranged = Schema.Struct({ parts: Arrangement });

/** An arrangement with those parts at its end that it does not know, as they are newer. */
export const completed = (own: Arrangement): Arrangement => [
  ...own,
  ...Array.flatMap(Part.literals, (part) =>
    Array.some(own, (one) => one.part === part) ? [] : [{ part, look: "open" as const }],
  ),
];

/** How long the steps of a picture of the business are. */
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

/** Who has used wsctl in the last minutes. */
export const OnlineCustomers = Schema.Struct({
  count: Schema.Int,
  latest: Schema.Array(Schema.Struct({ customer: CustomerName, seenAt: Schema.DateTimeUtc })),
});
export type OnlineCustomers = typeof OnlineCustomers.Type;

export const OnlineColleague = Schema.Struct({ id: AdminId, name: Schema.String, seenAt: Schema.DateTimeUtc });
