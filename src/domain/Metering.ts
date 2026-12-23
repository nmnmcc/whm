/**
 * What is paid for by how much of it was used: what panels measure, what a unit
 * of it costs, and how a sum comes about. A meter counts what a service uses of
 * one thing until the month is over, the plan changes or the service ends, and
 * is billed once.
 *
 * Whatever a meter counts and costs is a whole number: quantities are in
 * thousandths of a unit, and prices for a unit in 1/10000 of the smallest unit
 * of the currency. So whoever multiplies what an invoice says gets what it says.
 */
import { Array, Option, pipe, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import { charged, type Taxable, type Terms } from "./Discount.ts";
import { MeterId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { expects } from "./Problem.ts";
import { InvoiceName } from "./Reference.ts";
import { CurrencyCode } from "./Text.ts";
import { Metric } from "./Vocabulary.ts";

/** How much of something was used, in thousandths of its unit, which is a gigabyte (2^30 bytes): 1500 is 1.5 GB. */
export const Quantity = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("Quantity"));
export type Quantity = typeof Quantity.Type;

/** As much as can be agreed. */
const Agreed = Quantity.check(Schema.isBetween({ minimum: 0, maximum: 1e10 }));

/** What a unit costs, in 1/10000 of the smallest unit of the currency: 12500 is 1.25 cents. */
export const UnitPrice = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("UnitPrice"));
export type UnitPrice = typeof UnitPrice.Type;

const thousandths = 1000;
/** How many decimals the price of a unit has beside those of its currency. */
export const finerDecimals = 4;
const finer = 10 ** finerDecimals;

interface Measure {
  /**
   * What a month of readings comes to. What is there at a time, such as files, is the average of its days, and is paid
   * for as long as it was there. What goes through is all of it.
   */
  readonly comesTo: "average" | "sum";
  /** How much of what panels tell is a unit. They tell megabytes. */
  readonly unit: number;
}

export const measures: Readonly<Record<Metric, Measure>> = {
  disk: { comesTo: "average", unit: 1024 },
  traffic: { comesTo: "sum", unit: 1024 },
};

/** What `count` readings that add up to `total` come to. Nothing if there is none. */
export const quantityOf = (metric: Metric, total: number, count: number): Quantity | null => {
  const { comesTo, unit } = measures[metric];
  if (count === 0) return null;
  const parts = comesTo === "average" ? count : 1;
  return Quantity.make(Amount.quotient(BigInt(total) * BigInt(thousandths), BigInt(unit) * BigInt(parts)));
};

/**
 * What the units cost. `reached`: all of them what the last step costs that was reached. `graduated`: those of each step
 * what that step costs.
 */
export const Scheme = Schema.Literals(["reached", "graduated"]);
export type Scheme = typeof Scheme.Type;

const Step = Schema.Struct({
  /** The step begins beyond this quantity of all that is used in a month. The first one begins at 0. */
  from: Quantity,
  /** What a unit costs. Of what is there at a time, such as files, it is the price for a month. */
  price: UnitPrice,
});

const agreed = {
  /** How much of each month costs nothing. */
  included: Quantity,
  scheme: Scheme,
};

/** What is agreed about something that is measured, in the currency of whoever pays. */
export const Tariff = Schema.Struct({ ...agreed, steps: Schema.NonEmptyArray(Step) });
export type Tariff = typeof Tariff.Type;

const onceEach = <A>(of: (item: A) => string) =>
  Schema.makeFilter(
    (items: ReadonlyArray<A>) => new Set(Array.map(items, of)).size === items.length,
    expects("unique"),
  );

const Priced = Schema.Struct({
  currency: CurrencyCode,
  price: UnitPrice.check(Schema.isBetween({ minimum: 0, maximum: 1e13 })),
});

const rising = Schema.makeFilter(
  (steps: ReadonlyArray<{ readonly from: Quantity }>) =>
    Array.every(steps, ({ from }, index) => (index === 0 ? from === 0 : from > (steps[index - 1]?.from ?? 0))),
  expects("rising_steps"),
);

/** What a product costs by how much of something is used, on top of what it costs in each period. */
export const UsagePrice = Schema.Struct({
  metric: Metric,
  ...agreed,
  included: Agreed,
  steps: Schema.NonEmptyArray(
    Schema.Struct({
      from: Agreed,
      /** The price in the default currency, and in any others. Where one is missing, it is what the first is worth. */
      prices: Schema.NonEmptyArray(Priced).check(
        Schema.isMaxLength(200),
        onceEach(({ currency }) => currency),
      ),
    }),
  ).check(Schema.isMaxLength(20), rising),
});
export type UsagePrice = typeof UsagePrice.Type;

export const UsagePrices = Schema.Array(UsagePrice).check(onceEach(({ metric }) => metric));
export type UsagePrices = typeof UsagePrices.Type;

/** What a customer is charged of the prices in the list, with their discount and without taxes that they do not pay. */
export const tariffFor = (tariff: Tariff, terms: Terms, what: Taxable): Tariff => ({
  ...tariff,
  steps: Array.map(tariff.steps, ({ from, price }) => ({
    from,
    price: UnitPrice.make(charged(Amount.Amount.make(price), terms, what)),
  })),
});

/** How much of a month something is about. */
export const PartOfMonth = Schema.Struct({ days: Schema.Int, of: Schema.Int });
export type PartOfMonth = typeof PartOfMonth.Type;

export const Charge = Schema.Struct({
  quantity: Quantity,
  /** What a unit costs this customer. */
  price: UnitPrice,
  amount: Amount.Amount,
});
export type Charge = typeof Charge.Type;

/** How the sum of a meter comes about. */
export const Statement = Schema.Struct({
  /** What was used: the average of the days, or all of it. Nothing if the panel never told. */
  used: Schema.NullOr(Quantity),
  /** What of it costs nothing. If the plan changed within the month, each plan has the share of its days. */
  included: Quantity,
  /** The days that the price of a month is paid for, or that a share of what is included is for. */
  part: PartOfMonth,
  /** What is charged, by step. Each amount is rounded, and they add up to the sum. */
  charges: Schema.Array(Charge),
});
export type Statement = typeof Statement.Type;

export const sumOf = ({ charges }: Pick<Statement, "charges">): Amount.Amount =>
  Amount.sumAll(Array.map(charges, Struct.get("amount")));

const share = (quantity: Quantity, { days, of }: PartOfMonth): Quantity =>
  Quantity.make(Amount.scale(Amount.Amount.make(quantity), days, of));

/** The units that each price is paid for. */
const chargeable = ({ included, scheme, steps }: Tariff, used: Quantity) => {
  const reached = Array.filter(steps, ({ from }, index) => index === 0 || from < used);
  const bands =
    scheme === "reached"
      ? Array.map(Array.takeRight(reached, 1), ({ price }) => ({ price, over: included, upTo: used }))
      : Array.map(reached, ({ from, price }, index) => ({
          price,
          over: Math.max(from, included),
          upTo: Math.min(reached[index + 1]?.from ?? used, used),
        }));
  return Array.flatMap(bands, ({ over, price, upTo }) =>
    upTo > over ? [{ quantity: Quantity.make(upTo - over), price }] : [],
  );
};

/**
 * What `used` costs. Whoever has a discount has it in the price of a unit (see
 * `tariffFor`), so that they can do the sum themselves.
 *
 * **Example** (1250 GB of traffic, of which 1000 GB are included, at 0.05 per GB, and 0.03 from 1200 GB on)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 * import { Array } from "effect";
 *
 * import { Quantity, state, Tariff, UnitPrice } from "#domain/Metering";
 *
 * const tariff = Tariff.make({
 *   included: Quantity.make(1_000_000),
 *   scheme: "graduated",
 *   steps: [
 *     { from: Quantity.make(0), price: UnitPrice.make(50_000) },
 *     { from: Quantity.make(1_200_000), price: UnitPrice.make(30_000) },
 *   ],
 * });
 * const whole = { days: 31, of: 31 };
 * const { charges } = state("traffic", tariff, Quantity.make(1_250_000), whole);
 *
 * deepStrictEqual(
 *   Array.map(charges, ({ amount }) => amount),
 *   [1000, 150],
 * );
 * ```
 */
export const state = (metric: Metric, tariff: Tariff, used: Quantity | null, part: PartOfMonth): Statement => {
  // What is there costs less if it is not there all month. Of what goes through, less is included.
  const isTimed = measures[metric].comesTo === "average";
  const held: Tariff = isTimed
    ? tariff
    : {
        ...tariff,
        included: share(tariff.included, part),
        steps: Array.map(tariff.steps, (step) => ({ ...step, from: share(step.from, part) })),
      };
  const { days, of } = isTimed ? part : { days: 1, of: 1 };
  const charges = Array.map(used === null ? [] : chargeable(held, used), ({ price, quantity }) => ({
    quantity,
    price,
    amount: Amount.quotient(
      BigInt(quantity) * BigInt(price) * BigInt(days),
      BigInt(thousandths) * BigInt(finer) * BigInt(of),
    ),
  }));
  return { used, included: held.included, part, charges };
};

/** The first day of the month after the one that a day is in. */
export const nextMonth = (day: CalendarDate.CalendarDate): CalendarDate.CalendarDate =>
  CalendarDate.addMonths(day, 1, 1);

const monthOf = (day: CalendarDate.CalendarDate) => CalendarDate.addMonths(day, 0, 1);

/**
 * The part of a month that a meter is for which counts from `start` until the
 * day `end`. What is there at a time is paid for by the day. What goes through
 * has all that a month includes, unless the plan changed: then each plan has a
 * share, and the last one what is left until the month is over.
 */
export const partOf = (
  metric: Metric,
  { end, start }: { readonly start: CalendarDate.CalendarDate; readonly end: CalendarDate.CalendarDate },
  {
    changes,
    since,
  }: {
    /** The first day of the month that any meter of the service counts for the same. */
    readonly since: CalendarDate.CalendarDate;
    /** Whether the plan changes with the end of it. */
    readonly changes: boolean;
  },
): PartOfMonth => {
  const monthEnd = nextMonth(start);
  return measures[metric].comesTo === "average"
    ? {
        days: CalendarDate.daysUntil(start, CalendarDate.min(end, monthEnd)),
        of: CalendarDate.daysUntil(monthOf(start), monthEnd),
      }
    : {
        days: CalendarDate.daysUntil(start, changes ? end : monthEnd),
        of: CalendarDate.daysUntil(since, monthEnd),
      };
};

/** The shares of what is included at which the customer gets a mail, in percent. */
export const warnings = [80, 100] as const;
export const Warning = Schema.Literals(warnings);
export type Warning = typeof Warning.Type;

/** The highest warning that what was used calls for, if anything is included. */
export const warningFor = ({ included, used }: Pick<Statement, "included" | "used">): Warning | null =>
  used === null || included === 0
    ? null
    : pipe(
        warnings,
        Array.findLast((percent) => used * 100 >= included * percent),
        Option.getOrNull,
      );

/** What the use of a service may cost in a month, as its customer has decided. */
export const UsageLimit = Schema.Struct({
  /** The customer gets a mail as soon as the use of a month comes to this, without the taxes that are added. */
  amount: Amount.Positive,
  /** Whether the service is suspended then, until the month is over or the limit is another. */
  stops: Schema.Boolean,
});
export type UsageLimit = typeof UsageLimit.Type;

const counting = {
  id: MeterId,
  metric: Metric,
  /** The first day that it counts. */
  from: CalendarDate.CalendarDate,
  /** How its sum comes about, up to now if it still counts. */
  statement: Statement,
  /** What was used comes to this, without the taxes that are added. */
  cost: Money,
};

/** A meter that counts, as its customer sees it. */
export const RunningMeter = Schema.Struct({
  ...counting,
  /** What this customer pays for it. New prices of the product hold from the next month on. */
  tariff: Tariff,
});
export type RunningMeter = typeof RunningMeter.Type;

/** A meter that has counted. */
export const ClosedMeter = Schema.Struct({
  ...counting,
  /** The last day that it counted. */
  until: CalendarDate.CalendarDate,
  /** The invoice that it is on. Nothing if it is not invoiced yet, or if there was nothing to pay. */
  invoice: Schema.NullOr(InvoiceName),
});
export type ClosedMeter = typeof ClosedMeter.Type;

/** What a service uses of what is paid for by how much of it is used. */
export const ServiceUse = Schema.Struct({
  /** What is being counted. Nothing if its product has no such prices. */
  running: Schema.Array(RunningMeter),
  /** What was counted in the last twelve months, the latest first. */
  past: Schema.Array(ClosedMeter),
  /** What the use of this month comes to until now, also with a plan that it had before. Taxes may be added. */
  cost: Money,
  limit: Schema.NullOr(UsageLimit),
});
export type ServiceUse = typeof ServiceUse.Type;

/** What a product costs by how much is used, as a customer finds it before an order. */
export const UsageOffer = Schema.Struct({
  metric: Metric,
  /** The prices that this customer pays, with their discount. */
  tariff: Tariff,
});
export type UsageOffer = typeof UsageOffer.Type;
