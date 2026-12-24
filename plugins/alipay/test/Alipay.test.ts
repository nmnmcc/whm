import { assert, describe, layer } from "@effect/vitest";
import type { Gateway } from "@nmnmcc/wsctl/plugin";
import {
  complete,
  computer,
  database,
  failureOf,
  money,
  open,
  payable as anyPayable,
  problemsOf,
  type Received,
  type Reply,
  telephone,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Duration, Effect, Layer, Option, Record, Schema, String } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { TestClock } from "effect/testing";

import * as Fake from "../src/fake/index.ts";
import { alipayPrivateKey, appPrivateKey, appPublicKey } from "../src/fake/keys.ts";
import plugin, { alipay } from "../src/index.ts";
import * as Signing from "../src/Signing.ts";
import { appPrivateKeyPkcs1, example, exampleSignature } from "./openssl.ts";

const crypto = Layer.provideMerge(Signature.layerWebCrypto, SecureRandom.layerWebCrypto);

const services = Layer.merge(crypto, database(new URL("../drizzle", import.meta.url)));

const payable: Gateway.Payable = { ...anyPayable, amount: money(123_45, "CNY", 2) };

const yuan = (fen: number) => money(fen, "CNY", 2);

/** The module, talking to a fake Alipay through `answer`, which may stand in front of the fake. */
const setup = Effect.fnUntraced(function* (
  settings: Partial<typeof Fake.settings> = {},
  before?: (received: Received) => Option.Option<Effect.Effect<Reply, never, Signature.Signature>>,
) {
  const fake = yield* Fake.make;
  const context = yield* Effect.context<Signature.Signature>();
  const { opened, received } = yield* open(alipay, { ...Fake.settings, ...settings }, (request) =>
    Option.getOrElse(Option.map(before?.(request) ?? Option.none(), Effect.provideContext(context)), () =>
      fake.answer(request),
    ),
  );
  return { fake, gateway: complete(opened), received };
});

/** The browser opens the page that the module sent it to, as the customer does. */
const visit = (fake: Fake.Fake, checkout: Gateway.Checkout) =>
  checkout._tag === "Redirect"
    ? fake.answer({
        method: "GET",
        url: checkout.url,
        headers: {},
        body: "",
        isVerified: true,
        isGuarded: false,
        pinned: null,
      })
    : Effect.die("The checkout is no page.");

const parametersOf = (checkout: Gateway.Checkout) =>
  checkout._tag === "Redirect" ? Record.fromEntries([...checkout.url.searchParams]) : {};

const Content = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

/** What a page or a request asks of Alipay, in `biz_content`. */
const contentOf = (parameters: Record.ReadonlyRecord<string, string>) =>
  Effect.orDie(Schema.decodeUnknownEffect(Content)(parameters["biz_content"]));

/** The number of the trade of a checkout. */
const tradeOf = (checkout: Gateway.Checkout) =>
  Effect.map(contentOf(parametersOf(checkout)), (content) => content["out_trade_no"] ?? "");

/** A notification as Alipay would sign it, with some fields changed. */
const resigned = Effect.fnUntraced(function* (
  notification: Gateway.Notification,
  changes: Record.ReadonlyRecord<string, string>,
) {
  const { sign } = yield* Signing.signing;
  const key = yield* Signing.privateKey(alipayPrivateKey, "Alipay's private key");
  const fields = { ...Record.fromEntries([...new URLSearchParams(notification.body)]), ...changes };
  const signed = Record.filter(fields, (_, name) => name !== "sign" && name !== "sign_type");
  const signature = yield* sign(key, Signing.content(signed));
  return { ...notification, body: new URLSearchParams({ ...fields, sign: signature }).toString() };
});

/** An answer of Alipay that the fake would not give, signed with Alipay's key. */
const answered = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
  const { sign } = yield* Signing.signing;
  const key = yield* Effect.orDie(Signing.privateKey(alipayPrivateKey, "Alipay's private key"));
  const text = yield* Effect.orDie(Schema.encodeEffect(Content)(content));
  return { body: `{"${String.replaceAll(".", "_")(method)}_response":${text},"sign":"${yield* sign(key, text)}"}` };
});

/** A key in Base64 alone, as Alipay's key tool shows it. */
const bare = (pem: string) => String.replace(/-----[A-Z ]+-----|\n/g, "")(pem);

const methodOf = ({ url }: Received) => url.searchParams.get("method");

/** Pays the latest checkout as the customer would, and gives what Alipay then tells. */
const checkoutAndPay = Effect.fnUntraced(function* (fake: Fake.Fake, gateway: Required<Gateway.Processor>) {
  yield* visit(fake, yield* gateway.checkout(payable, computer));
  const [waiting] = yield* fake.waiting;
  assert.isDefined(waiting);
  return yield* fake.pay(waiting.trade);
});

// Each test has its own clock, as some move it, and its own tables.
layer(services, { buildPerTest: true })("Alipay", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  describe("signatures", () => {
    it.effect("sign what OpenSSL signs, sorted as Alipay's guide sorts it", () =>
      Effect.gen(function* () {
        const { sign } = yield* Signing.signing;
        const parameters = {
          timestamp: "2019-01-01 08:09:33",
          method: "alipay.trade.create",
          app_id: "20135234674",
          sign_type: "RSA2",
          biz_content: '{"total_amount":"10.08", "buyer_id":"2088123456781234", "discount_amount":""}',
        };
        assert.strictEqual(Signing.content(parameters), example);
        const pkcs8 = yield* Signing.privateKey(appPrivateKey, "The app private key");
        const pkcs1 = yield* Signing.privateKey(appPrivateKeyPkcs1, "The app private key");
        assert.strictEqual(yield* sign(pkcs8, example), exampleSignature);
        assert.strictEqual(yield* sign(pkcs1, example), exampleSignature);
      }),
    );

    it.effect("read keys in Base64 alone, as Alipay's key tool shows them", () =>
      Effect.gen(function* () {
        const { verify } = yield* Signing.signing;
        yield* Signing.privateKey(bare(appPrivateKey), "The app private key");
        const key = yield* Signing.publicKey(bare(appPublicKey), "The app public key");
        assert.isTrue(yield* verify(key, example, exampleSignature));
        assert.isFalse(yield* verify(key, `${example} `, exampleSignature));
        assert.isFalse(yield* verify(key, example, "no Base64"));
      }),
    );

    it.effect("refuse to open with a key that cannot be read", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* failureOf(open(alipay, { ...Fake.settings, privateKey: "secret" })), {
          reason: "Refused",
          detail: "The app private key cannot be read.",
        });
      }),
    );
  });

  describe("checkout", () => {
    it.effect("sends a computer to Alipay's page for computers, signed", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const checkout = yield* gateway.checkout(payable, computer);
        assert.strictEqual(
          checkout._tag === "Redirect" && checkout.url.origin,
          "https://openapi-sandbox.dl.alipaydev.com",
        );
        const parameters = parametersOf(checkout);
        assert.strictEqual(parameters["method"], "alipay.trade.page.pay");
        assert.strictEqual(parameters["notify_url"], payable.notifyUrl.href);
        assert.strictEqual(parameters["return_url"], payable.returnUrl.href);
        const content = yield* contentOf(parameters);
        assert.strictEqual(content["product_code"], "FAST_INSTANT_TRADE_PAY");
        assert.strictEqual(content["total_amount"], "123.45");
        assert.strictEqual(content["subject"], "Invoice 2026-0042");
        assert.match(content["out_trade_no"] ?? "", /^[0-9a-f]{32}$/);
        assert.strictEqual((yield* visit(fake, checkout)).status, 200);
        assert.deepStrictEqual(yield* fake.waiting, [
          {
            trade: content["out_trade_no"] ?? "",
            code: null,
            amount: "123.45",
            currency: "CNY",
            subject: "Invoice 2026-0042",
          },
        ]);
      }),
    );

    it.effect("sends a telephone to Alipay's page for telephones, which goes back to the invoice when left", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        const parameters = parametersOf(yield* gateway.checkout(payable, telephone));
        assert.strictEqual(parameters["method"], "alipay.trade.wap.pay");
        const content = yield* contentOf(parameters);
        assert.strictEqual(content["product_code"], "QUICK_WAP_WAY");
        assert.strictEqual(content["quit_url"], payable.cancelUrl.href);
      }),
    );

    it.effect("leaves out what Alipay does not take in a subject", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        const checkout = yield* gateway.checkout({ ...payable, description: "Hosting/1 year & more=fun" }, computer);
        assert.strictEqual((yield* contentOf(parametersOf(checkout)))["subject"], "Hosting 1 year   more fun");
      }),
    );

    it.effect("takes only yuan", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        assert.deepStrictEqual(gateway.currencies, [yuan(0).currency.code]);
        assert.strictEqual((yield* failureOf(gateway.checkout(anyPayable, computer))).reason, "Refused");
      }),
    );

    it.effect("is refused by Alipay with a key that does not belong to the app", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup({ privateKey: alipayPrivateKey });
        const page = yield* visit(fake, yield* gateway.checkout(payable, computer));
        assert.include(page.body ?? "", "isv.invalid-signature");
        assert.deepStrictEqual(yield* fake.waiting, []);
      }),
    );
  });

  describe("notifications", () => {
    it.effect("tell of a payment, as often as Alipay sends them", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const events = yield* gateway.notified(notification);
        const [paid] = events;
        assert.strictEqual(paid?._tag, "Paid");
        assert.deepStrictEqual(paid?._tag === "Paid" && paid.amount, yuan(123_45));
        assert.strictEqual(paid?._tag === "Paid" && paid.payableId, payable.payableId);
        assert.match(paid?._tag === "Paid" ? paid.reference : "", /^2026\d{24}$/);
        assert.deepStrictEqual(yield* gateway.notified(notification), events);
      }),
    );

    it.effect("are not believed without Alipay's signature", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const forged = {
          ...notification,
          body: String.replace("total_amount=123.45", "total_amount=1.00")(notification.body),
        };
        assert.deepStrictEqual(yield* failureOf(gateway.notified(forged)), {
          reason: "Refused",
          detail: "The notification does not bear Alipay's signature.",
        });
      }),
    );

    it.effect("are refused when they are old, for another app or account, or for another amount", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const refused = (changes: Record.ReadonlyRecord<string, string>) =>
          Effect.map(
            Effect.flatMap(resigned(notification, changes), (changed) => failureOf(gateway.notified(changed))),
            ({ reason }) => reason,
          );
        assert.strictEqual(yield* refused({ app_id: "9021000000000009" }), "Refused");
        assert.strictEqual(yield* refused({ seller_id: "2088000000000009" }), "Refused");
        assert.strictEqual(yield* refused({ total_amount: "1.00" }), "Refused");
        yield* TestClock.adjust("3 days");
        assert.strictEqual((yield* failureOf(gateway.notified(notification))).reason, "Refused");
      }),
    );

    it.effect("tell nothing of a trade that is not of this plugin, or not paid", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        assert.deepStrictEqual(
          yield* gateway.notified(yield* resigned(notification, { out_trade_no: "elsewhere" })),
          [],
        );
        assert.deepStrictEqual(
          yield* gateway.notified(yield* resigned(notification, { trade_status: "TRADE_CLOSED" })),
          [],
        );
      }),
    );
  });

  describe("older trades", () => {
    it.effect("are closed by a new checkout, and one paid before is still booked", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const first = yield* gateway.checkout(payable, computer);
        yield* visit(fake, first);
        const notification = yield* fake.pay(yield* tradeOf(first));
        const second = yield* gateway.checkout(payable, computer);
        yield* visit(fake, second);
        // Closing the paid trade fails, which is no reason to stop.
        assert.deepStrictEqual(Array.map(yield* received, methodOf), ["alipay.trade.close"]);
        const [paid] = yield* gateway.notified(notification);
        assert.strictEqual(paid?._tag, "Paid");
        assert.deepStrictEqual(
          Array.map(yield* gateway.returned(payable, {}), ({ _tag }) => _tag),
          ["Paid"],
        );
      }),
    );

    it.effect("are booked when the customer pays one that was never opened before the new checkout", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const first = yield* gateway.checkout(payable, computer);
        const second = yield* gateway.checkout(payable, computer);
        yield* visit(fake, second);
        yield* visit(fake, first);
        const notification = yield* fake.pay(yield* tradeOf(first));
        const [paid] = yield* gateway.notified(notification);
        assert.strictEqual(paid?._tag === "Paid" && paid.payableId, payable.payableId);
      }),
    );

    it.effect("that were open can no longer be paid", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const first = yield* gateway.checkout(payable, computer);
        yield* visit(fake, first);
        yield* visit(fake, yield* gateway.checkout(payable, computer));
        const closed = yield* tradeOf(first);
        assert.deepStrictEqual(
          Array.map(yield* fake.waiting, ({ trade }) => trade === closed),
          [false],
        );
      }),
    );
  });

  describe("opened again", () => {
    it.effect("knows the trades of before", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const { opened } = yield* open(alipay, Fake.settings, fake.answer);
        const again = complete(opened);
        assert.deepStrictEqual(yield* again.notified(notification), yield* gateway.notified(notification));
        assert.deepStrictEqual(
          Array.map(yield* again.returned(payable, {}), ({ _tag }) => _tag),
          ["Paid"],
        );
      }),
    );
  });

  describe("returned", () => {
    it.effect("finds a payment that no notification told of", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        yield* checkoutAndPay(fake, gateway);
        const [paid] = yield* gateway.returned(payable, { out_trade_no: "anything", total_amount: "1.00" });
        assert.deepStrictEqual(paid?._tag === "Paid" && paid.amount, yuan(123_45));
      }),
    );

    it.effect("finds nothing before the customer pays", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
        yield* gateway.checkout(payable, computer);
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
        yield* visit(fake, yield* gateway.checkout(payable, computer));
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      }),
    );
  });

  describe("refunds", () => {
    it.effect("pay back part after part, up to what was paid", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const [paid] = yield* gateway.notified(yield* checkoutAndPay(fake, gateway));
        const payment = paid?._tag === "Paid" ? paid.reference : "";
        assert.deepStrictEqual(yield* gateway.refund(payment, yuan(100_00), "t:12345"), [
          { _tag: "Refunded", payment, reference: "t:12345", amount: yuan(100_00) },
        ]);
        // The same refund again is found done, and paid only once.
        assert.deepStrictEqual(yield* gateway.refund(payment, yuan(100_00), "t:12345"), [
          { _tag: "Refunded", payment, reference: "t:12345", amount: yuan(100_00) },
        ]);
        assert.deepStrictEqual(yield* failureOf(gateway.refund(payment, yuan(23_46), "t:2345")), {
          reason: "Refused",
          detail: "退款金额超限 (ACQ.REFUND_AMT_NOT_EQUAL_TOTAL)",
        });
        assert.strictEqual((yield* gateway.refund(payment, yuan(23_45), "t:2345")).length, 1);
      }),
    );

    it.effect("that Alipay has not confirmed are not booked, and are tried again with the same key", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup({}, (request) =>
          methodOf(request) === "alipay.trade.refund"
            ? Option.some(answered("alipay.trade.refund", { code: "10000", msg: "Success", fund_change: "N" }))
            : Option.none(),
        );
        const [paid] = yield* gateway.notified(yield* checkoutAndPay(fake, gateway));
        const payment = paid?._tag === "Paid" ? paid.reference : "";
        assert.deepStrictEqual(yield* failureOf(gateway.refund(payment, yuan(10_00), "t:12345")), {
          reason: "Unreachable",
          detail: "Alipay has not confirmed the refund. Trying it again repeats it safely.",
        });
        assert.deepStrictEqual(Array.takeRight(Array.map(yield* received, methodOf), 2), [
          "alipay.trade.refund",
          "alipay.trade.fastpay.refund.query",
        ]);
      }),
    );

    it.effect("only in yuan", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        assert.strictEqual((yield* failureOf(gateway.refund("2026", money(1_00, "USD", 2), "t:1"))).reason, "Refused");
      }),
    );
  });

  describe("trial", () => {
    it.effect("passes with both keys right", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        yield* gateway.trial;
        assert.deepStrictEqual(Array.map(yield* received, methodOf), ["alipay.trade.query"]);
      }),
    );

    it.effect("says which key is wrong", () =>
      Effect.gen(function* () {
        const ours = yield* setup({ privateKey: alipayPrivateKey });
        assert.deepStrictEqual(yield* failureOf(ours.gateway.trial), {
          reason: "Refused",
          detail:
            "Alipay does not take the signature: the app private key does not belong to the app public key that Alipay has.",
        });
        const theirs = yield* setup({ alipayPublicKey: appPublicKey });
        assert.deepStrictEqual(yield* failureOf(theirs.gateway.trial), {
          reason: "Refused",
          detail: "Alipay's answer does not match Alipay's public key, which must be another.",
        });
      }),
    );

    it.effect("waits when Alipay is busy", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup({}, () =>
          Option.some(
            answered("alipay.trade.query", {
              code: "20000",
              msg: "Service Currently Unavailable",
              sub_code: "isp.unknow-error",
              sub_msg: "系统繁忙",
            }),
          ),
        );
        assert.strictEqual((yield* failureOf(gateway.trial)).reason, "Unreachable");
      }),
    );
  });

  it.effect("writes times as they are in Beijing, and lets a trade be paid for two hours", () =>
    Effect.gen(function* () {
      const { gateway } = yield* setup();
      const now = yield* DateTime.now;
      const content = yield* contentOf(parametersOf(yield* gateway.checkout(payable, computer)));
      const expires = DateTime.make(`${String.replace(" ", "T")(content["time_expire"] ?? "")}+08:00`);
      const minutes = Option.map(expires, (at) => Math.round(Duration.toMinutes(DateTime.distance(now, at))));
      assert.deepStrictEqual(minutes, Option.some(120));
    }),
  );
});
