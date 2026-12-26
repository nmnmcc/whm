/**
 * The reference rates of the European Central Bank, which it publishes on
 * working days at about 16:00 in Frankfurt.
 *
 * @see https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
 */
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import { exchangeRates } from "#domain/Outgoing";
import { CurrencyCode } from "#domain/Text";

import { elementsAt, elementsIn } from "../Elements.ts";
import type { ExchangeRates } from "../ExchangeRates.ts";
import { exchange, Http, isSuccess } from "../Http.ts";
import { unreachable } from "../ModuleError.ts";

const address = `${exchangeRates}/stats/eurofxref/eurofxref-daily.xml`;

/** One of the currencies, such as `<Cube currency='USD' rate='1.0704'/>`. */
const Quote = Schema.Struct({
  currency: CurrencyCode,
  rate: Schema.FiniteFromString.check(Schema.isGreaterThan(0)),
});

const euro = CurrencyCode.make("EUR");

export const ecb: Effect.Effect<ExchangeRates["Service"], never, Http> = Effect.map(Http, ({ verifying: client }) => ({
  latest: Effect.gen(function* () {
    const answer = yield* exchange(client, HttpClientRequest.get(address));
    if (!isSuccess(answer))
      return yield* unreachable(`The European Central Bank answered with status ${answer.status}.`);
    // The rates of a day are in a cube of their own, inside one that holds it.
    const days = yield* Effect.catch(elementsAt(["*", "Cube", "Cube"], answer.text), () =>
      unreachable("The answer makes no sense."),
    );
    const found = Option.flatMap(Array.head(days), (cube) =>
      Option.map(Schema.decodeUnknownOption(CalendarDate)(cube.attributes["time"]), (day) => ({ cube, day })),
    );
    if (Option.isNone(found)) return yield* unreachable("The answer tells no day.");
    const { cube, day } = found.value;
    const quotes = Array.getSomes(
      Array.map(elementsIn(cube), ({ attributes }) => Schema.decodeUnknownOption(Quote)(attributes)),
    );
    return {
      day,
      rates: HashMap.fromIterable([[euro, 1], ...Array.map(quotes, ({ currency, rate }) => [currency, rate] as const)]),
    };
  }).pipe(Effect.withSpan("Ecb.latest")),
}));
