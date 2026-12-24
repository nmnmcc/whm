/** What something on sale costs: one price for each currency and cycle that it is offered in. */
import { Array, Schema } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Recurring } from "./Cycle.ts";
import { Money } from "./Money.ts";
import { expects } from "./Problem.ts";
import { CurrencyCode } from "./Text.ts";

/** A cycle that is paid for. */
export const PaidCycle = Schema.Literals(["onetime", ...Recurring.literals]);
export type PaidCycle = typeof PaidCycle.Type;

const once = Schema.makeFilter(
  (prices: ReadonlyArray<{ readonly currency: CurrencyCode; readonly cycle: PaidCycle }>) =>
    new Set(Array.map(prices, ({ currency, cycle }) => `${currency} ${cycle}`)).size === prices.length,
  expects("unique"),
);

const price = { currency: CurrencyCode, price: Price, setupFee: Price };
const limit = Schema.isMaxLength(500);

export const Prices = Schema.Array(Schema.Struct({ ...price, cycle: PaidCycle })).check(limit, once);
export type Prices = typeof Prices.Type;

export const RecurringPrices = Schema.Array(Schema.Struct({ ...price, cycle: Recurring })).check(limit, once);
export const OnetimePrices = Schema.Array(Schema.Struct({ ...price, cycle: Schema.Literal("onetime") })).check(
  limit,
  once,
);

/** A price that is agreed for later, with the first day of the first period that costs it. */
export const PlannedPrice = Schema.Struct({ price: Money, from: CalendarDate });
export type PlannedPrice = typeof PlannedPrice.Type;
