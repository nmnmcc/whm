import { assert, describe, it, layer } from "@effect/vitest";
import type { Gateway } from "@nmnmcc/wsctl/plugin";
import * as Testing from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Layer, Option, type Schema, String } from "effect";
import { Aead, KeyFormat, SecureRandom, Signature } from "effect/crypto";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import * as ApiV3 from "../src/ApiV3.ts";
import * as Fake from "../src/fake/index.ts";
import * as keys from "../src/fake/keys.ts";
import plugin, { wechatPay } from "../src/index.ts";
import * as published from "./published.ts";

/** What the fake needs, as the server gives it to plugins. */
const crypto = Layer.provideMerge(
  Layer.mergeAll(Signature.layerWebCrypto, Aead.layerWebCrypto),
  SecureRandom.layerWebCrypto,
);

/** An empty database for each test, which the modules that it opens share. */
const tables = Testing.database(new URL("../drizzle", import.meta.url));

const now = DateTime.makeUnsafe("2026-12-21T02:00:00Z");

const payable: Gateway.Payable = { ...Testing.payable, amount: Testing.money(123_45, "CNY", 2) };

const mainland: Fake.Options = { region: "mainland", signing: "publicKey", h5: true, refunds: "now" };

/** The module, opened with the settings of a fake WeChat Pay, at a moment of today. */
const opened = (options: Partial<Fake.Options> = {}, settings: { readonly [name: string]: Schema.Json } = {}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(DateTime.toEpochMillis(now));
    const fake = yield* Fake.channel({ ...mainland, ...options });
    const { opened: gateway, received } = yield* Testing.open(
      wechatPay,
      { ...fake.settings, ...settings },
      fake.answer,
    );
    return {
      fake,
      gateway: Testing.complete(gateway),
      received,
      calls: Effect.map(
        received,
        Array.map(({ method, url }) => `${method} ${url.pathname}`),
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

const paid = (reference: string): Gateway.Event => ({
  _tag: "Paid",
  payableId: payable.payableId,
  reference,
  amount: Testing.money(123_45, "CNY", 2),
  fee: null,
  kept: null,
});

const referenceOf = (events: ReadonlyArray<Gateway.Event>) =>
  Option.getOrElse(
    Option.flatMap(Array.head(events), (event) =>
      event._tag === "Paid" ? Option.some(event.reference) : Option.none(),
    ),
    () => "",
  );

/** A notification with one header put otherwise. */
const withHeader = (notification: Gateway.Notification, name: string, value: string): Gateway.Notification => ({
  ...notification,
  headers: Headers.set(notification.headers, name, value),
});

describe("The plugin", () => {
  it("loads", () => {
    assert.deepStrictEqual(Testing.problemsOf(plugin), []);
  });
});

layer(Layer.merge(crypto, tables), { buildPerTest: true })("WeChat Pay", (test) => {
  test.effect("signs a request as the example of WeChat Pay", () =>
    Effect.gen(function* () {
      const key = yield* KeyFormat.decodePrivate(KeyFormat.pem(KeyFormat.pkcs8), ApiV3.rsa, published.merchantKey);
      const header = yield* ApiV3.authorization({ ...published.request, key });
      assert.strictEqual(
        header,
        `WECHATPAY2-SHA256-RSA2048 mchid="1900007291",nonce_str="593BEC0C930BF1AFEB40B4A08C8FB242",` +
          `signature="${published.request.signature}",timestamp="1554208460",serial_no="408B07E79B8269FEC3D5D3E6AB8ED163A6A380DB"`,
      );
    }),
  );

  test.effect("believes an answer only with a fresh signature of WeChat Pay", () =>
    Effect.gen(function* () {
      const key = yield* KeyFormat.decodePublic(KeyFormat.pem(KeyFormat.spki), ApiV3.rsa, published.wechatPayKey);
      const { body, nonce, signature, timestamp } = published.answer;
      const headers = Headers.fromInput({
        "wechatpay-serial": "PUB_KEY_ID_0000000000000024101100397200000006",
        "wechatpay-timestamp": timestamp,
        "wechatpay-nonce": nonce,
        "wechatpay-signature": signature,
      });
      yield* TestClock.setTime(1_722_850_421_000);
      assert.isTrue(yield* ApiV3.isSignedBy(key, headers, body));
      assert.isFalse(yield* ApiV3.isSignedBy(key, headers, String.replace("JyC91EIz1", "JyC91EIz2")(body)));
      const probe = Headers.set(headers, "wechatpay-signature", `WECHATPAY/SIGNTEST/${signature}`);
      assert.isFalse(yield* ApiV3.isSignedBy(key, probe, body));
      yield* TestClock.adjust("301 seconds");
      assert.isFalse(yield* ApiV3.isSignedBy(key, headers, body));
    }),
  );

  test.effect("shows a code to scan on a computer, for two hours", () =>
    Effect.gen(function* () {
      const { fake, gateway, received } = yield* opened();
      const checkout = yield* gateway.checkout(payable, Testing.computer);
      const [waiting] = yield* fake.waiting;
      assert.deepStrictEqual(checkout, {
        _tag: "Scan",
        code: waiting?.code ?? "",
        text: {
          en: "Scan the code with WeChat.",
          "zh-Hans": "请用微信扫码付款。",
          "zh-Hant": "請用微信掃碼付款。",
          ja: "WeChat でコードを読み取ってください。",
          de: "Scannen Sie den Code mit WeChat.",
          fr: "Scannez le code avec WeChat.",
          "pt-BR": "Leia o código com o WeChat.",
        },
        expiresAt: DateTime.add(now, { hours: 2 }),
      });
      assert.match(waiting?.code ?? "", /^weixin:\/\/wxpay\/bizpayurl\?pr=/);
      assert.deepStrictEqual(yield* Testing.bodiesOf(yield* received), [
        {
          appid: "wx8888888888888888",
          mchid: "1900000001",
          description: "Invoice 2026-0042",
          out_trade_no: waiting?.trade ?? "",
          time_expire: "2026-12-21T12:00:00+08:00",
          notify_url: "https://my.example.com/api/gateways/any/notifications",
          amount: { total: 123_45, currency: "CNY" },
        },
      ]);
      assert.match(waiting?.trade ?? "", /^[0-9a-f]{32}$/);
    }),
  );

  test.effect("takes CNY alone", () =>
    Effect.gen(function* () {
      const { gateway } = yield* opened();
      assert.strictEqual(gateway.currencies[0], "CNY");
      const failure = yield* Testing.failureOf(gateway.checkout(Testing.payable, Testing.computer));
      assert.strictEqual(failure.reason, "Refused");
    }),
  );

  test.effect("hands the browser of a telephone on to WeChat, and back", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* opened();
      const checkout = yield* gateway.checkout(payable, Testing.telephone);
      assert.strictEqual(checkout._tag, "Redirect");
      const page = checkout._tag === "Redirect" ? checkout.url : new URL("https://nowhere.example");
      assert.strictEqual(page.host, "wx.tenpay.com");
      assert.strictEqual(page.searchParams.get("redirect_url"), "https://my.example.com/invoices/42/return");
      assert.deepStrictEqual(
        Array.map(yield* received, ({ url }) => url.pathname),
        ["/v3/pay/transactions/h5"],
      );
      const [body] = yield* Testing.bodiesOf(yield* received);
      assert.deepNestedInclude(body, { scene_info: { payer_client_ip: "203.0.113.8", h5_info: { type: "Wap" } } });
    }),
  );

  test.effect("shows the code on a telephone without H5 payment, to be scanned with another device", () =>
    Effect.gen(function* () {
      const { gateway } = yield* opened({ h5: false }, { h5: false });
      const checkout = yield* gateway.checkout(payable, Testing.telephone);
      assert.strictEqual(checkout._tag, "Scan");
      assert.strictEqual(
        checkout._tag === "Scan" ? checkout.text.en : "",
        "Scan the code with WeChat on another device, or open this page on a computer and scan it with your telephone.",
      );
    }),
  );

  test.effect("tells how to leave the browser of WeChat, which can pay neither way", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* opened();
      const inWeChat = {
        ...Testing.telephone,
        userAgent: `${Testing.telephone.userAgent} MicroMessenger/8.0.50(0x1800323a) NetType/WIFI Language/zh_CN`,
      };
      const checkout = yield* gateway.checkout(payable, inWeChat);
      assert.strictEqual(checkout._tag, "Instructions");
      assert.strictEqual(
        checkout._tag === "Instructions" ? checkout.text["zh-Hans"] : "",
        "如需使用微信支付付款，请在手机浏览器中打开本页面：点击右上角的“···”，选择在浏览器中打开。",
      );
      assert.deepStrictEqual(yield* received, []);
    }),
  );

  test.effect("books a payment that WeChat Pay tells of, as often as it tells", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const notification = yield* fake.pay(yield* numberOf(fake));
      const events = yield* gateway.notified(notification);
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.match(referenceOf(events), /^4200\d{24}$/);
      assert.deepStrictEqual(yield* gateway.notified(notification), events);
      assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
    }),
  );

  test.effect("refuses notifications that WeChat Pay did not sign, or long ago", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const notification = yield* fake.pay(yield* numberOf(fake));
      const signature = Option.getOrElse(Headers.get(notification.headers, "wechatpay-signature"), () => "");
      const forged = [
        { ...notification, body: String.replace("TRANSACTION.SUCCESS", "TRANSACTION.SUCCESS ")(notification.body) },
        withHeader(notification, "wechatpay-signature", `WECHATPAY/SIGNTEST/${signature}`),
        withHeader(notification, "wechatpay-serial", "PUB_KEY_ID_0119000000012026122100000000000002"),
        withHeader(notification, "wechatpay-timestamp", "1797818000"),
      ];
      for (const one of forged) {
        assert.deepStrictEqual(yield* Testing.failureOf(gateway.notified(one)), {
          reason: "Refused",
          detail: "The notification bears no valid signature of WeChat Pay.",
        });
      }
      yield* TestClock.adjust("6 minutes");
      assert.strictEqual((yield* Testing.failureOf(gateway.notified(notification))).reason, "Refused");
    }),
  );

  test.effect("books only its own trades, of the amount that was asked", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const number = yield* numberOf(fake);
      const told = (changed: { readonly [name: string]: Schema.Json }) =>
        Effect.flatMap(
          fake.tell(payable.notifyUrl.href, "TRANSACTION.SUCCESS", {
            appid: "wx8888888888888888",
            mchid: "1900000001",
            out_trade_no: number,
            transaction_id: "4200000000000000000000000001",
            trade_state: "SUCCESS",
            amount: { total: 123_45, currency: "CNY", payer_total: 123_45, payer_currency: "CNY" },
            ...changed,
          }),
          (notification) => Testing.failureOf(gateway.notified(notification)),
        );
      assert.deepStrictEqual(yield* told({ mchid: "1900000009" }), {
        reason: "Refused",
        detail: "WeChat Pay tells of merchant 1900000009, not of this one.",
      });
      assert.deepStrictEqual(yield* told({ amount: { total: 1, currency: "CNY" } }), {
        reason: "Refused",
        detail: `Trade ${number} was paid with 1 CNY, not 12345 CNY in the smallest unit.`,
      });
      assert.deepStrictEqual(yield* told({ out_trade_no: "0123456789abcdef" }), {
        reason: "Refused",
        detail: "Trade 0123456789abcdef is not one of wsctl.",
      });
    }),
  );

  test.effect("closes the trade of an earlier checkout, and books one that was paid meanwhile once", () =>
    Effect.gen(function* () {
      const { calls, fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const first = yield* numberOf(fake);
      yield* gateway.checkout(payable, Testing.computer);
      const second = yield* numberOf(fake);
      assert.deepStrictEqual(yield* calls, [
        "POST /v3/pay/transactions/native",
        `POST /v3/pay/transactions/out-trade-no/${first}/close`,
        "POST /v3/pay/transactions/native",
      ]);
      // The second is paid, but WeChat Pay has not told yet: a third checkout cannot close it.
      const notification = yield* fake.pay(second);
      yield* gateway.checkout(payable, Testing.computer);
      const events = yield* gateway.returned(payable, {});
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.deepStrictEqual(yield* gateway.notified(notification), events);
      assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      assert.deepStrictEqual(
        Array.map(yield* fake.waiting, ({ trade }) => trade === first || trade === second),
        [false],
      );
    }),
  );

  test.effect("finds a payment when the customer comes back, without a notification", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      yield* fake.pay(yield* numberOf(fake));
      const events = yield* gateway.returned(payable, {});
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
    }),
  );

  test.effect("pays back in parts, once for each key", () =>
    Effect.gen(function* () {
      const { fake, gateway, received } = yield* opened();
      yield* gateway.checkout(payable, Testing.computer);
      const payment = referenceOf(yield* gateway.notified(yield* fake.pay(yield* numberOf(fake))));
      const part = Testing.money(23_45, "CNY", 2);
      const events = yield* gateway.refund(payment, part, `${payment}:12345`);
      const [refund] = yield* fake.refunds;
      assert.deepStrictEqual(events, [{ _tag: "Refunded", payment, reference: refund?.id ?? "", amount: part }]);
      assert.deepStrictEqual(yield* gateway.refund(payment, part, `${payment}:12345`), events);
      assert.lengthOf(yield* fake.refunds, 1);
      const bodies = yield* Testing.bodiesOf(
        Array.filter(yield* received, ({ url }) => url.pathname === "/v3/refund/domestic/refunds"),
      );
      assert.deepNestedInclude(bodies[0], {
        transaction_id: payment,
        notify_url: "https://my.example.com/api/gateways/any/notifications",
        amount: { refund: 23_45, total: 123_45, currency: "CNY" },
      });
      const failure = yield* Testing.failureOf(
        gateway.refund(payment, Testing.money(100_01, "CNY", 2), `${payment}:10000`),
      );
      assert.deepStrictEqual(failure, { reason: "Refused", detail: "INVALID_REQUEST: 退款金额超过订单可退金额" });
    }),
  );

  test.effect("tells of a refund that WeChat Pay takes, and that fails later", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened({ refunds: "later" });
      yield* gateway.checkout(payable, Testing.computer);
      const payment = referenceOf(yield* gateway.notified(yield* fake.pay(yield* numberOf(fake))));
      assert.deepStrictEqual(yield* gateway.refund(payment, Testing.money(23_45, "CNY", 2), `${payment}:12345`), []);
      const [refund] = yield* fake.refunds;
      const events = yield* gateway.notified(yield* fake.settle(refund?.id ?? "", "ABNORMAL"));
      assert.deepStrictEqual(events, [
        { _tag: "RefundFailed", payment, reference: refund?.id ?? "", reason: "ABNORMAL" },
      ]);
    }),
  );

  test.effect("tries the account by asking for a trade that does not exist", () =>
    Effect.gen(function* () {
      const { gateway } = yield* opened();
      yield* gateway.trial;
      const { gateway: unknown } = yield* opened({}, { privateKey: keys.otherKey });
      assert.deepStrictEqual(yield* Testing.failureOf(unknown.trial), {
        reason: "Refused",
        detail:
          "WeChat Pay does not take the signature: the merchant ID, the serial number of the API certificate or its private key is wrong.",
      });
      const { gateway: misled } = yield* opened({}, { publicKey: String.replace(/\n/g, " ")(keys.merchantPublicKey) });
      assert.deepStrictEqual(yield* Testing.failureOf(misled.trial), {
        reason: "Refused",
        detail:
          "The signature of WeChat Pay does not match: the WeChat Pay public key, its ID or the APIv3 key is wrong.",
      });
    }),
  );

  test.effect("verifies with the platform certificates when there is no public key, and fetches them once", () =>
    Effect.gen(function* () {
      const { calls, fake, gateway } = yield* opened({ signing: "certificate" });
      yield* gateway.trial;
      yield* gateway.checkout(payable, Testing.computer);
      const events = yield* gateway.notified(yield* fake.pay(yield* numberOf(fake)));
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.deepStrictEqual(
        Array.filter(yield* calls, (call) => call === "GET /v3/certificates"),
        ["GET /v3/certificates"],
      );
    }),
  );

  test.effect("takes no platform certificates that the APIv3 key does not open", () =>
    Effect.gen(function* () {
      const { gateway } = yield* opened({ signing: "certificate" }, { apiV3Key: "0123456789abcdef0123456789abcdef" });
      assert.deepStrictEqual(yield* Testing.failureOf(gateway.trial), {
        reason: "Refused",
        detail: "What WeChat Pay sent cannot be decrypted with the APIv3 key.",
      });
    }),
  );

  test.effect("remembers its trades and the platform certificates when it is opened again", () =>
    Effect.gen(function* () {
      const { fake, gateway } = yield* opened({ signing: "certificate" });
      yield* gateway.checkout(payable, Testing.computer);
      const number = yield* numberOf(fake);
      const again = yield* Testing.open(wechatPay, fake.settings, fake.answer);
      yield* fake.pay(number);
      const events = yield* Testing.complete(again.opened).returned(payable, {});
      assert.deepStrictEqual(events, [paid(referenceOf(events))]);
      assert.deepStrictEqual(yield* again.calls, [`GET /v3/pay/transactions/out-trade-no/${number}`]);
    }),
  );

  test.effect("takes the public key and its ID together, and an APIv3 key of 32 characters", () =>
    Effect.gen(function* () {
      const fake = yield* Fake.channel(mainland);
      const refusal = (settings: { readonly [name: string]: Schema.Json }) =>
        Effect.map(
          Testing.failureOf(Testing.open(wechatPay, { ...fake.settings, ...settings })),
          ({ detail }) => detail,
        );
      assert.strictEqual(
        yield* refusal({ publicKey: "" }),
        "The WeChat Pay public key and its ID are entered together.",
      );
      assert.strictEqual(yield* refusal({ apiV3Key: "short" }), "The APIv3 key does not have 32 characters.");
    }),
  );
});
