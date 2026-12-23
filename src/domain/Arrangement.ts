/** The first page of the staff, which all of them arrange as they like it. Before they do, it is as their role has it. */
import { Array, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { grants, type Need, type Permission } from "./Permission.ts";
import { CustomerName } from "./Reference.ts";

/** What there is, in the order in which it stands at first, and who may see it. */
export const needsOfPart = {
  waiting: "any",
  you: "any",
  trend: "reports.income",
  income: "reports.income",
  board: "any",
  automation: "logs",
  health: "logs",
  activity: "logs",
  running: "any",
  balances: "billing.balances",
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

export const Arranged = Schema.Struct({
  /** What it does not name follows as the role has it, or else as it is at first, so that nobody misses what is new. */
  parts: Arrangement,
});

export const ArrangementView = Schema.Struct({
  parts: Arrangement,
  /** Whether they have arranged it themselves. If not, it is as their role has it. */
  isOwn: Schema.Boolean,
});
export type ArrangementView = typeof ArrangementView.Type;

const atFirst: Arrangement = Array.map(Part.literals, (part) => ({ part, look: "open" }));

/** All parts, each as the first of some arrangements has it that names it. */
export const completed = (...arrangements: ReadonlyArray<Arrangement>): Arrangement =>
  Array.dedupeWith(Array.flatten([...arrangements, atFirst]), (one, other) => one.part === other.part);

/** The parts that somebody may see, so that no name stands above nothing. */
export const visibleWith = (permissions: ReadonlyArray<Permission>, all: Arrangement): Arrangement =>
  Array.filter(all, ({ part }) => {
    const needed: Need | "any" = needsOfPart[part];
    return needed === "any" || grants(permissions, needed);
  });

/** The same with another look of a part. */
export const looking = (all: Arrangement, part: Part, look: PartLook): Arrangement =>
  Array.map(all, (one) => (one.part === part ? { part, look } : one));

/** The same with a part in the place of the one that is shown before or after it, if there is one. */
export const moved = (all: Arrangement, part: Part, by: "earlier" | "later"): Arrangement => {
  const shown = Array.filter(all, ({ look }) => look !== "hidden");
  const place = Array.takeWhile(shown, (one) => one.part !== part).length;
  const own = shown[place];
  const neighbour = shown[by === "earlier" ? place - 1 : place + 1];
  return own === undefined || neighbour === undefined
    ? all
    : Array.map(all, (one) => (one === own ? neighbour : one === neighbour ? own : one));
};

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
