import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Exit, HashMap, Layer, Option, Order } from "effect";

import { CurrencyCode } from "#domain/Text";
import { ecb } from "#server/modules/authorities/Ecb";

import { type Reply, simulate } from "../../support/http.ts";

/** The file as the bank publishes it, with fewer currencies. */
const daily = (...cubes: ReadonlyArray<string>): Reply => ({
  headers: { "content-type": "text/xml" },
  body:
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">\n' +
    "\t<gesmes:subject>Reference rates</gesmes:subject>\n" +
    "\t<gesmes:Sender>\n\t\t<gesmes:name>European Central Bank</gesmes:name>\n\t</gesmes:Sender>\n" +
    `\t<Cube>\n\t\t<Cube time='2026-12-18'>\n${Array.join(cubes, "\n")}\n\t\t</Cube>\n\t</Cube>\n</gesmes:Envelope>`,
});

const cube = (currency: string, rate: string) => `\t\t\t<Cube currency='${currency}' rate='${rate}'/>`;

const ask = Effect.fnUntraced(function* (reply: Reply) {
  const { http, received } = yield* simulate(() => reply);
  const { latest } = yield* Effect.provide(ecb, yield* Layer.build(http));
  return { published: yield* Effect.exit(latest), received: yield* received };
});

describe("The European Central Bank", () => {
  it.effect("is asked for the file of the day, over a connection whose certificate is checked", () =>
    Effect.gen(function* () {
      const { received } = yield* ask(daily(cube("USD", "1.0704")));
      const [request] = received;
      assert(request !== undefined);
      assert.strictEqual(
        `${request.method} ${request.url.href}`,
        "GET https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml",
      );
      assert.isTrue(request.isVerified);
    }),
  );

  it.effect("tells the day and what a euro is worth in each currency, the euro among them", () =>
    Effect.gen(function* () {
      const { published } = yield* ask(daily(cube("USD", "1.0704"), cube("JPY", "172.87"), cube("GBP", "0.83648")));
      assert(Exit.isSuccess(published));
      const { day, rates } = published.value;
      assert.strictEqual(day, "2026-12-18");
      assert.deepStrictEqual(
        Array.map(["EUR", "USD", "JPY", "GBP", "CHF"], (code) =>
          Option.getOrNull(HashMap.get(rates, CurrencyCode.make(code))),
        ),
        [1, 1.0704, 172.87, 0.83648, null],
      );
    }),
  );

  it.effect("leaves out what is no rate of a currency", () =>
    Effect.gen(function* () {
      const { published } = yield* ask(
        daily(cube("USD", "1.0704"), cube("usd", "2"), cube("ISK", "none"), cube("TRY", "0")),
      );
      assert(Exit.isSuccess(published));
      assert.deepStrictEqual(Array.sort(HashMap.keys(published.value.rates), Order.String), ["EUR", "USD"]);
    }),
  );

  it.effect("has not answered if it sends anything else", () =>
    Effect.gen(function* () {
      for (const reply of [
        { status: 503, body: "" },
        { body: "<html>Maintenance<br></html>" },
        { body: '<gesmes:Envelope xmlns:gesmes="x"><Cube/></gesmes:Envelope>' },
      ]) {
        const { published } = yield* ask(reply);
        assert.isTrue(Exit.isFailure(published));
      }
    }),
  );
});
