import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Exit, HashMap, Layer, Option, String, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { CountryCode } from "#domain/Text";
import { tedb } from "#server/modules/authorities/Tedb";

import { type Reply, simulate } from "../../support/http.ts";

const day = CalendarDate.make("2026-07-01");

const entry = (state: string, value: string, comment = "", type = "STANDARD", rateType = "DEFAULT") =>
  `<vatRateResults><memberState>${state}</memberState><type>${type}</type>` +
  `<rate><type>${rateType}</type><value>${value}</value></rate><situationOn>2026-07-01+02:00</situationOn>` +
  `${comment === "" ? "" : `<comment>${comment}</comment>`}</vatRateResults>`;

const answer = (...entries: ReadonlyArray<string>): Reply => ({
  body:
    '<env:Envelope xmlns:env="http://schemas.xmlsoap.org/soap/envelope/"><env:Header/><env:Body>' +
    '<ns0:retrieveVatRatesRespMsg xmlns="urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService:types" ' +
    'xmlns:ns0="urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService"><additionalInformation><countries>' +
    "<country><isoCode>AT</isoCode><cnCodeProvided>false</cnCodeProvided></country></countries></additionalInformation>" +
    `${Array.join(entries, "")}</ns0:retrieveVatRatesRespMsg></env:Body></env:Envelope>`,
});

const ask = Effect.fnUntraced(function* (reply: Reply) {
  const { http, received } = yield* simulate(() => reply);
  const { on } = yield* Effect.provide(tedb, yield* Layer.build(http));
  return { rates: yield* Effect.exit(on(day)), received: yield* received };
});

const ratesOf = Effect.fnUntraced(function* (...entries: ReadonlyArray<string>) {
  const rates = yield* Effect.map(ask(answer(...entries)), Struct.get("rates"));
  assert(Exit.isSuccess(rates));
  return (state: string): number | null => Option.getOrNull(HashMap.get(rates.value, CountryCode.make(state)));
});

describe("TEDB", () => {
  it.effect("is asked about all member states, by the codes that it has for them", () =>
    Effect.gen(function* () {
      const { received } = yield* ask(answer());
      const [request] = received;
      assert(request !== undefined);
      const { body, headers, method, url } = request;
      assert.strictEqual(`${method} ${url.href}`, "POST https://ec.europa.eu/taxation_customs/tedb/ws/");
      assert.strictEqual(
        headers["soapaction"],
        '"urn:ec.europa.eu:taxud:tedb:services:v1:VatRetrievalService/RetrieveVatRates"',
      );
      assert.lengthOf(Array.fromIterable(String.matchAll(/<t:isoCode>/gu)(body)), 27);
      assert.include(body, "<t:isoCode>EL</t:isoCode>");
      assert.notInclude(body, ">GR<");
      assert.include(
        body,
        "<t:situationOn>2026-07-01</t:situationOn><t:cpaCodes><t:value>63.11</t:value></t:cpaCodes>",
      );
    }),
  );

  it.effect("tells the usual rate of each state", () =>
    Effect.gen(function* () {
      const rateIn = yield* ratesOf(
        entry("AT", "19.0", "Jungholz, Mittelberg", "REDUCED", "REDUCED_RATE"),
        entry("AT", "20.0"),
        entry("EL", "24.0"),
        entry("FI", "25.5"),
        entry("BE", "21.0", "&lt;p&gt;Article 1, paragraph 1, of the Royal Decree&lt;/p&gt;"),
      );
      assert.deepStrictEqual(Array.map(["AT", "GR", "FI", "BE"], rateIn), [20_000, 24_000, 25_500, 21_000]);
    }),
  );

  it.effect("has other rates for islands and for imports, which are not the usual ones", () =>
    Effect.gen(function* () {
      const rateIn = yield* ratesOf(
        entry("ES", "7.0", "VAT - Canary Islands - "),
        entry("ES", "21.0"),
        entry("DE", "19.0", "VAT - Import - "),
        entry("DE", "19.0"),
      );
      assert.deepStrictEqual(Array.map(["ES", "DE"], rateIn), [21_000, 19_000]);
    }),
  );

  it.effect("leaves out a state whose usual rate is not clear", () =>
    Effect.gen(function* () {
      const rateIn = yield* ratesOf(
        entry("PT", "23.0"),
        entry("PT", "22.0"),
        entry("SE", "a quarter"),
        entry("IT", "22.0"),
      );
      assert.deepStrictEqual(Array.map(["PT", "SE", "FR", "IT"], rateIn), [null, null, null, 22_000]);
    }),
  );

  it.effect("has not answered if it sends anything else", () =>
    Effect.gen(function* () {
      const fault = "<env:Envelope><env:Body><env:Fault/></env:Body></env:Envelope>";
      for (const reply of [{ status: 500, body: fault }, { body: "<html>Maintenance<br></html>" }]) {
        const { rates } = yield* ask(reply);
        assert.isTrue(Exit.isFailure(rates));
      }
    }),
  );
});
