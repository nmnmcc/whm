/**
 * TEDB, in which the European Commission publishes the taxes of the member
 * states as these report them.
 *
 * @see https://ec.europa.eu/taxation_customs/tedb/
 */
import { Array, Effect, HashMap, Option, pipe, Result, Schema } from "effect";
import type { Xml } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { CalendarDate } from "#domain/CalendarDate";
import { memberStates } from "#domain/EuropeanUnion";
import * as Rate from "#domain/Rate";
import type { CountryCode } from "#domain/Text";

import { contentOf, element, elementsAt, write } from "../Elements.ts";
import { exchange, Http, isSuccess } from "../Http.ts";
import { unreachable } from "../ModuleError.ts";
import type { StandardRates } from "../StandardRates.ts";

const address = "https://ec.europa.eu/taxation_customs/tedb/ws/";
const operation = "urn:ec.europa.eu:taxud:tedb:services:v1:VatRetrievalService/RetrieveVatRates";

/** Greece has another code here than anywhere else. */
const codeOf = (country: CountryCode): string => (country === "GR" ? "EL" : country);

/** Hosting, by the statistical classification of products. Without it, the answer has the reduced rates of everything. */
const hosting = "63.11";

const question = (day: CalendarDate): Xml.Element => ({
  ...element(
    "e:Envelope",
    element(
      "e:Body",
      element(
        "s:retrieveVatRatesReqMsg",
        element("t:memberStates", ...Array.map(memberStates, (state) => element("t:isoCode", codeOf(state)))),
        element("t:situationOn", day),
        element("t:cpaCodes", element("t:value", hosting)),
      ),
    ),
  ),
  attributes: {
    "xmlns:e": "http://schemas.xmlsoap.org/soap/envelope/",
    "xmlns:s": "urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService",
    "xmlns:t": "urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService:types",
  },
});

/** The usual rate of a state. Many others are sent with it, for some goods or for some places. */
const Standard = Schema.Struct({
  memberState: Schema.String,
  type: Schema.Literal("STANDARD"),
  rate: Schema.Struct({ type: Schema.Literal("DEFAULT"), value: Schema.String }),
  comment: Schema.optionalKey(Schema.String),
});

/** Says that a rate is only for a part of the state or for some deals: `VAT - Canary Islands -`. Other comments name a law. */
const isSpecial = ({ comment = "" }: typeof Standard.Type): boolean => /^VAT - .* -$/.test(comment);

const rateIn = (found: ReadonlyArray<typeof Standard.Type>, state: CountryCode): Option.Option<Rate.Rate> =>
  pipe(
    found,
    Array.filter((entry) => entry.memberState === codeOf(state) && !isSpecial(entry)),
    Array.map(({ rate }) => rate.value),
    Array.dedupe,
    Option.liftPredicate((rates) => rates.length === 1),
    Option.flatMap(Array.head),
    Option.flatMap(Rate.parse),
  );

export const tedb: Effect.Effect<StandardRates["Service"], never, Http> = Effect.map(Http, ({ verifying: client }) => ({
  on: Effect.fn("Tedb.on")(function* (day: CalendarDate) {
    const asked = yield* Effect.orDie(write(question(day)));
    const answer = yield* exchange(
      client,
      HttpClientRequest.post(address).pipe(
        HttpClientRequest.setHeader("SOAPAction", `"${operation}"`),
        HttpClientRequest.bodyText(asked, "text/xml; charset=utf-8"),
      ),
    );
    if (!isSuccess(answer)) return yield* unreachable(`TEDB answered with status ${answer.status}.`);
    const results = yield* Effect.catch(elementsAt(["*", "*", "*", "vatRateResults"], answer.text), () =>
      unreachable("The answer makes no sense."),
    );
    const standard = Array.getSomes(
      Array.map(results, (result) => Schema.decodeUnknownOption(Standard)(contentOf(result))),
    );
    return HashMap.fromIterable(
      Array.filterMap(memberStates, (state) =>
        Result.fromOption(
          Option.map(rateIn(standard, state), (rate) => [state, rate] as const),
          () => state,
        ),
      ),
    );
  }),
}));
