/** What one euro is worth in other currencies, as a central bank publishes it. */
import { Context, type Effect, type HashMap } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import type { CurrencyCode } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";

export interface Published {
  /** The day that they are of, which is the last working day that they were published on. */
  readonly day: CalendarDate;
  /** The euro is among them, at 1. */
  readonly rates: HashMap.HashMap<CurrencyCode, number>;
}

export class ExchangeRates extends Context.Service<
  ExchangeRates,
  {
    readonly latest: Effect.Effect<Published, ModuleError>;
  }
>()("wsctl/server/modules/ExchangeRates") {}

/** The log of calls has them under its name. */
export const bank = "ECB";
