/** What a part of a period costs. Days are charged alike, whatever their month. */
import { Array, Option, Struct } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import * as Cycle from "./Cycle.ts";

/** Some days of a cycle, and what they cost of its price. */
export interface Share {
  readonly price: Amount.Amount;
  readonly days: number;
  /** How many days the cycle has. */
  readonly of: number;
  readonly amount: Amount.Amount;
}

const share = (price: Amount.Amount, days: number, of: number): Share => ({
  price,
  days,
  of,
  amount: Amount.scale(price, days, of),
});

/** The share of `price` that pays for the days of `period` since `from`. */
const shareSince = (price: Amount.Amount, period: Cycle.Period, from: CalendarDate.CalendarDate): Share =>
  share(
    price,
    Math.max(0, CalendarDate.daysUntil(CalendarDate.max(from, period.start), period.end)),
    Cycle.daysOf(period),
  );

export const since = (price: Amount.Amount, period: Cycle.Period, from: CalendarDate.CalendarDate): Amount.Amount =>
  shareSince(price, period, from).amount;

/** The share of `price` that pays for the days of `period` before `to`. */
export const before = (price: Amount.Amount, period: Cycle.Period, to: CalendarDate.CalendarDate): Amount.Amount =>
  Amount.subtract(price, since(price, period, to));

/**
 * The days from `due` until a later day that is wanted instead, at `price` for
 * each cycle. That day is at most one cycle away.
 */
export const until = (
  price: Amount.Amount,
  cycle: Cycle.Cycle,
  due: CalendarDate.CalendarDate,
  anchor: number,
  day: CalendarDate.CalendarDate,
): Option.Option<Part> =>
  Cycle.next(cycle, due, anchor).pipe(
    Option.filter((end) => CalendarDate.isAfter(day, due) && !CalendarDate.isAfter(day, end)),
    Option.map((end) =>
      part([share(price, CalendarDate.daysUntil(due, day), Cycle.daysOf({ start: due, end }))], {
        start: due,
        end: day,
      }),
    ),
  );

/**
 * What the time from `today` to `due` costs at `price` for each cycle, the last one first. It is
 * several cycles long if renewals were paid in advance.
 */
export const shares = (
  price: Amount.Amount,
  cycle: Cycle.Recurring,
  due: CalendarDate.CalendarDate,
  anchor: number,
  today: CalendarDate.CalendarDate,
): ReadonlyArray<Share> =>
  Array.unfold(due, (end) => {
    if (!CalendarDate.isAfter(end, today)) return Option.none();
    const start = CalendarDate.addMonths(end, -Cycle.monthsOf(cycle), anchor);
    return Option.some([shareSince(price, { start, end }, today), start]);
  });

export const sum = (all: ReadonlyArray<Share>): Amount.Amount => Amount.sumAll(Array.map(all, Struct.get("amount")));

/** What the time from `today` to `due` costs at `price` for each cycle. */
export const remaining = (...time: Parameters<typeof shares>): Amount.Amount => sum(shares(...time));

/** The same shares at what a buyer is charged, which is `amount` for all of them. */
export const charged = (
  all: ReadonlyArray<Share>,
  amount: Amount.Amount,
  charge: (price: Amount.Amount) => Amount.Amount,
): ReadonlyArray<Share> => {
  const listed = sum(all);
  return listed === 0
    ? []
    : Array.zipWith(all, Amount.shares(amount, Array.map(all, Struct.get("amount")), listed), (one, part) => ({
        ...one,
        price: charge(one.price),
        amount: part,
      }));
};

interface Named extends Share {
  /** What the days are for. */
  readonly name: string;
}

export const named = (name: string, all: ReadonlyArray<Share>): ReadonlyArray<Named> =>
  Array.map(all, (one) => ({ name, ...one }));

/** What a line of an invoice says of how its amount comes about. The price of one whole cycle explains itself. */
export const explained = (parts: ReadonlyArray<Named>): ReadonlyArray<Named> =>
  parts.length === 1 && Array.every(parts, ({ days, of }) => days === of) ? [] : parts;

/** A period, what it costs, and how that comes about. */
export interface Part {
  readonly amount: Amount.Amount;
  readonly period: Cycle.Period;
  readonly shares: ReadonlyArray<Share>;
}

const part = (all: ReadonlyArray<Share>, period: Cycle.Period): Part => ({ amount: sum(all), period, shares: all });

/**
 * The first period of something billed to everyone on the same day of the
 * month. It lasts until that day and costs its share of the full cycle that
 * ends then. If it has fewer than `chargeNext` days, the cycle that follows is
 * charged with it, so that nobody gets two invoices within a week.
 *
 * **Example** (Billed on the first, begun on 21 June)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { first } from "#domain/Proration";
 *
 * const start = CalendarDate.make("2026-06-21");
 *
 * // Ten of the thirty days of June.
 * deepStrictEqual(first(Amount.make(900), "monthly", start, 1, 7), {
 *   amount: 300,
 *   period: { start: "2026-06-21", end: "2026-07-01" },
 *   shares: [{ price: 900, days: 10, of: 30, amount: 300 }],
 * });
 * ```
 */
export const first = (
  price: Amount.Amount,
  cycle: Cycle.Recurring,
  start: CalendarDate.CalendarDate,
  billingDay: number,
  chargeNext: number,
): Part => {
  const months = Cycle.monthsOf(cycle);
  const after = (day: CalendarDate.CalendarDate) => CalendarDate.addMonths(day, months, billingDay);
  const thisMonth = CalendarDate.addMonths(start, 0, billingDay);
  const whole = (period: Cycle.Period) => shareSince(price, period, period.start);
  if (thisMonth === start) {
    const period = { start, end: after(start) };
    return part([whole(period)], period);
  }
  const next = CalendarDate.isBefore(thisMonth, start) ? CalendarDate.addMonths(start, 1, billingDay) : thisMonth;
  const begun = shareSince(price, { start: CalendarDate.addMonths(next, -months, billingDay), end: next }, start);
  const following = { start: next, end: after(next) };
  return CalendarDate.daysUntil(start, next) < chargeNext
    ? part([begun, whole(following)], { start, end: following.end })
    : part([begun], { start, end: next });
};
