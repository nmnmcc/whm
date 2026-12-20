/** The usual rate of the value added tax in each state of the European Union, as someone publishes them. */
import { Context, type Effect, type HashMap } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import type { Rate } from "#domain/Rate";
import type { CountryCode } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";

export class StandardRates extends Context.Service<
  StandardRates,
  {
    /** Those of a day. A state for which it is not clear which rate is the usual one is left out. */
    readonly on: (day: CalendarDate) => Effect.Effect<HashMap.HashMap<CountryCode, Rate>, ModuleError>;
  }
>()("wsctl/server/modules/StandardRates") {}
