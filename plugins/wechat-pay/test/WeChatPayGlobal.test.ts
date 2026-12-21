import { assert, layer } from "@effect/vitest";
import type { Gateway } from "@nmnmcc/wsctl/plugin";
import * as Testing from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Layer, Option, type Schema, String } from "effect";
import { Aead, SecureRandom, Signature } from "effect/crypto";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import * as Fake from "../src/fake/index.ts";
import { wechatPay, wechatPayGlobal } from "../src/index.ts";

const crypto = Layer.provideMerge(
  Layer.mergeAll(Signature.layerWebCrypto, Aead.layerWebCrypto),
  SecureRandom.layerWebCrypto,
);

/** An empty database for each test, which the modules that it opens share. */
const tables = Testing.database(new URL("../drizzle", import.meta.url));

const now = DateTime.makeUnsafe("2026-12-21T02:00:00Z");

const payable: Gateway.Payable = { ...Testing.payable, amount: Testing.money(123_45, "USD", 2) };

const global: Fake.Options = { region: "global", signing: "certificate", h5: true, refunds: "later" };

const opened = (options: Partial<Fake.Options> = {}, settings: { readonly [name: string]: Schema.Json } = {}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(DateTime.toEpochMillis(now));
    const fake = yield* Fake.channel({ ...global, ...options });
    const { opened: gateway, received } = yield* Testing.open(
      wechatPayGlobal,
      { ...fake.settings, ...settings },
      fake.answer,
    );
    return {
      fake,
      gateway: Testing.complete(gateway),
      received,
      calls: Effect.map(
        received,
        Array.map(({ method, url }) => `${method} ${url.pathname}${url.search}`),
      ),
    };
  });

const numberOf = (fake: Fake.Channel) =>
  Effect.map(fake.waiting, (waiting) =>
    Option.getOrElse(
      Option.map(Array.last(waiting), ({ trade }) => trade),
      () => "",
    ),
  );

const referenceOf = (events: ReadonlyArray<Gateway.Event>) =>
  Option.getOrElse(
    Option.flatMap(Array.head(events), (event) =>
      event._tag === "Paid" ? Option.some(event.reference) : Option.none(),
    ),
    () => "",
  );

const paid = (reference: string): Gateway.Event => ({
  _tag: "Paid",
  payableId: payable.payableId,
  reference,
  amount: Testing.money(123_45, "USD", 2),
  fee: null,
  kept: null,
});

layer(Layer.merge(crypto, tables), { buildPerTest: true })("WeChat Pay outside mainland China", (test) => {
  test.effect("shows a code to scan, priced in the currency of the merchant ID", () =>
    Effect.gen(function* () {
      const { fake, gateway, received } = yield* opened();
      assert.strictEqual(gateway.currencies[0], "USD");
      const checkout = yield* gateway.checkout(payable, Testing.computer);
      const [waiting] = yield* fake.waiting;
      assert.deepNestedInclude(checkout, { _tag: "Scan", code: waiting?.code ?? "" });
      const orders = Array.filter(yield* received, ({ url }) => url.pathname === "/v3/global/transactions/native");
      assert.deepStrictEqual(yield* Testing.bodiesOf(orders), [
        {
          appid: "wx8888888888888888",
          mchid: "1900000001",
          out_trade_no: waiting?.trade ?? "",
          trade_type: "NATIVE",
          notify_url: "https://my.example.com/api/gateways/any/notifications",
          description: "Invoice 2026-0042",
          time_expire: "2026-12-21T12:00:00+08:00",
          merchant_category_code: "5734",
          amount: { total: 123_45, currency: "USD" },
        },
      ]);
      assert.isTrue(Array.every(yield* received, ({ url }) => url.host === "apihk.mch.weixin.qq.com"));
    }),
  );

  test.effect("hands the browser of a telephone on to WeChat", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* opened();
      const checkout = yield* gateway.checkout(payable, Testing.telephone);
      assert.strictEqual(checkout._tag, "Redirect");
      const orders = Array.filter(yield* received, ({ url }) => url.pathname === "/v3/global/transactions/mweb");
      const [body] = yield* Testing.bodiesOf(orders);
      assert.deepNestedInclude(body, { trade_type: "MWEB", scene_info: { payer_client_ip: "203.0.113.8" } });
    }),
  );

  test.effect("books in the pricing currency what a sub-merchant of an institution is paid", () =>
    Effect.gen(function* () {
      const { calls, fake, gateway, received } = yield* opened({ region: "institution" });
      yield* gateway.checkout(payable, Testing.computer);
      const [body] = yield* Testing.bodiesOf(Array.filter(yield* received, ({ method }) => method === "POST"));
      assert.deepNestedInclude(body, {
        sp_appid: "wx8888888888888888",
        sp_mchid: "1900000001",
        sub_mchid: "1900000002",
      });
      assert.notProperty(body, "mchid");
      const number = yield* numberOf(fake);
      yield* fake.pay(number);
      const events = yield* gateway.returned(payable, {});
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.include(
        yield* calls,
        `GET /v3/global/transactions/out-trade-no/${number}?sp_mchid=1900000001&sub_mchid=1900000002`,
      );
    }),
  );

  test.effect("books a trade once that could not be closed in its first five minutes, and closes it later", () =>
    Effect.gen(function* () {
      const { calls, fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const first = yield* numberOf(fake);
      yield* gateway.checkout(payable, Testing.computer);
      const second = yield* numberOf(fake);
      const events = yield* gateway.notified(yield* fake.pay(first));
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      yield* TestClock.adjust("6 minutes");
      yield* gateway.checkout(payable, Testing.computer);
      assert.deepStrictEqual(Array.filter(yield* calls, String.endsWith("/close")), [
        `POST /v3/global/transactions/out-trade-no/${first}/close`,
        `POST /v3/global/transactions/out-trade-no/${second}/close`,
      ]);
      assert.lengthOf(yield* fake.waiting, 1);
    }),
  );

  test.effect("tells of refunds when WeChat Pay tells how they ended", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const payment = referenceOf(yield* gateway.notified(yield* fake.pay(yield* numberOf(fake))));
      const part = Testing.money(23_45, "USD", 2);
      assert.deepStrictEqual(yield* gateway.refund(payment, part, `${payment}:12345`), []);
      assert.deepStrictEqual(yield* gateway.refund(payment, part, `${payment}:10000`), []);
      const [done, failed] = yield* fake.refunds;
      assert.deepStrictEqual(yield* gateway.notified(yield* fake.settle(done?.id ?? "", "SUCCESS")), [
        { _tag: "Refunded", payment, reference: done?.id ?? "", amount: part },
      ]);
      assert.deepStrictEqual(yield* gateway.notified(yield* fake.settle(failed?.id ?? "", "CLOSED")), [
        { _tag: "RefundFailed", payment, reference: failed?.id ?? "", reason: "CLOSED" },
      ]);
    }),
  );

  test.effect("fetches the platform certificates for a name that is not known once a minute at most", () =>
    Effect.gen(function* () {
      const { calls, fake, gateway } = yield* opened();
      yield* gateway.trial;
      yield* gateway.checkout(payable, Testing.computer);
      const notification = yield* fake.pay(yield* numberOf(fake));
      const unknown = {
        ...notification,
        headers: Headers.set(notification.headers, "wechatpay-serial", "7132D72A03E93CDDF8C03BBD1F37EEDF4D2B9BFE"),
      };
      const fetches = Effect.map(
        calls,
        Array.filter((call) => call === "GET /v3/global/certificates"),
      );
      assert.strictEqual((yield* Testing.failureOf(gateway.notified(unknown))).reason, "Refused");
      assert.lengthOf(yield* fetches, 1);
      yield* TestClock.adjust("61 seconds");
      assert.strictEqual((yield* Testing.failureOf(gateway.notified(unknown))).reason, "Refused");
      assert.lengthOf(yield* fetches, 2);
      const events = yield* gateway.notified(notification);
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
    }),
  );

  test.effect("keeps its trades apart from those of WeChat Pay in mainland China", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(now));
      const mainland = yield* Fake.channel({ region: "mainland", signing: "publicKey", h5: true, refunds: "now" });
      const inMainland = yield* Testing.open(wechatPay, mainland.settings, mainland.answer);
      yield* Testing.complete(inMainland.opened).checkout(
        { ...payable, amount: Testing.money(123_45, "CNY", 2) },
        Testing.computer,
      );
      const { calls, fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const number = yield* numberOf(fake);
      assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      assert.deepStrictEqual(Array.filter(yield* calls, String.includes("/out-trade-no/")), [
        `GET /v3/global/transactions/out-trade-no/${number}?mchid=1900000001`,
      ]);
    }),
  );

  test.effect("takes the code of a currency, and a merchant category code of four digits", () =>
    Effect.gen(function* () {
      const fake = yield* Fake.channel(global);
      const refusal = (settings: { readonly [name: string]: Schema.Json }) =>
        Effect.map(
          Testing.failureOf(Testing.open(wechatPayGlobal, { ...fake.settings, ...settings })),
          ({ detail }) => detail,
        );
      assert.strictEqual(yield* refusal({ currency: "Dollar" }), "Dollar is not the code of a currency, such as HKD.");
      assert.strictEqual(yield* refusal({ merchantCategoryCode: "57" }), "The merchant category code has four digits.");
    }),
  );
});
