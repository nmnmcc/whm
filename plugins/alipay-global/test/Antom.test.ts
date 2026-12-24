import { assert, describe, layer } from "@effect/vitest";
import { Domain, type Gateway } from "@nmnmcc/wsctl/plugin";
import {
  complete,
  computer,
  database,
  failureOf,
  money,
  open,
  payable,
  problemsOf,
  type Received,
  type Reply,
  telephone,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Duration, Effect, Layer, Option, Record, Redacted, Schema, String } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import * as Fake from "../src/fake/index.ts";
import { antomPrivateKey, merchantPrivateKey, merchantPublicKey } from "../src/fake/keys.ts";
import plugin, { alipayGlobal } from "../src/index.ts";
import * as Signing from "../src/Signing.ts";
import { example, exampleSignature } from "./openssl.ts";

const crypto = Layer.provideMerge(Signature.layerWebCrypto, SecureRandom.layerWebCrypto);

const services = Layer.merge(crypto, database(new URL("../drizzle", import.meta.url)));

const dollars = (cents: number) => money(cents, "USD", 2);

/** Where the operator has Antom send what is not told with a request. */
const dashboard = new URL("https://my.example.com/api/gateways/alipay-global/notifications");

/** The module, talking to a fake Antom through `answer`, which may stand in front of the fake. */
const setup = Effect.fnUntraced(function* (
  settings: Partial<typeof Fake.settings> = {},
  before?: (received: Received) => Option.Option<Effect.Effect<Reply, never, Signature.Signature>>,
) {
  const fake = yield* Fake.make;
  const context = yield* Effect.context<Signature.Signature>();
  const { opened, received } = yield* open(alipayGlobal, { ...Fake.settings, ...settings }, (request) =>
    Option.getOrElse(Option.map(before?.(request) ?? Option.none(), Effect.provideContext(context)), () =>
      fake.answer(request),
    ),
  );
  return { fake, gateway: complete(opened), received };
});

const endpointOf = ({ url }: Received) => String.slice("/ams/sandbox/api".length)(url.pathname);

const Body = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json));

/** What the module asked of Antom. */
const bodyOf = ({ body }: Received) => Effect.orDie(Schema.decodeEffect(Body)(body));

/** What the module asked of Antom at an endpoint, the last time. */
const lastAt = (endpoint: string, received: ReadonlyArray<Received>) =>
  Option.match(
    Array.findLast(received, (request) => endpointOf(request) === endpoint),
    { onNone: () => Effect.die(`Nothing was asked at ${endpoint}.`), onSome: bodyOf },
  );

/** An answer of Antom that the fake would not give, signed with Antom's key. */
const answered = Effect.fnUntraced(function* (endpoint: string, body: string) {
  const { sign } = yield* Signing.signing;
  const key = yield* Effect.orDie(Signing.privateKey(antomPrivateKey, "Antom's private key"));
  const time = "2026-12-21T10:00:00+08:00";
  const signature = yield* sign(
    key,
    Signing.content(`/ams/sandbox/api${endpoint}`, Fake.settings.clientId, time, body),
  );
  return { headers: { "response-time": time, signature: Signing.header(signature) }, body } satisfies Reply;
});

const inProcess = (code: string, message: string) =>
  `{"result":{"resultCode":"${code}","resultStatus":"U","resultMessage":"${message}"}}`;

/** A notification with another text, another client or another key, signed as Antom signs. */
const resigned = Effect.fnUntraced(function* (
  { body, url }: Gateway.Notification,
  { client = Fake.settings.clientId, key = antomPrivateKey, text = body } = {},
) {
  const { sign } = yield* Signing.signing;
  const signer = yield* Effect.orDie(Signing.privateKey(key, "A private key"));
  const time = DateTime.formatIso(yield* DateTime.now);
  const signature = yield* sign(signer, Signing.content(`${url.pathname}${url.search}`, client, time, text));
  return {
    url,
    headers: Headers.fromInput({ "client-id": client, "request-time": time, signature: Signing.header(signature) }),
    body: text,
  } satisfies Gateway.Notification;
});

/** Pays the latest checkout as the customer would, and gives what Antom then tells. */
const checkoutAndPay = Effect.fnUntraced(function* (fake: Fake.Fake, gateway: Required<Gateway.Processor>) {
  yield* gateway.checkout(payable, computer);
  const [waiting] = yield* fake.waiting;
  assert.isDefined(waiting);
  return yield* fake.pay(waiting.trade);
});

const referenceOf = (events: ReadonlyArray<Gateway.Event>) => {
  const [paid] = events;
  return paid?._tag === "Paid" ? paid.reference : "";
};

/** Keeps the holder's Alipay account as the holder would, and gives its token. */
const kept = Effect.fnUntraced(function* (fake: Fake.Fake, gateway: Required<Gateway.Processor>) {
  const begun = yield* gateway.keep({
    customer: payable.customer,
    onPage: true,
    currency: payable.amount.currency.code,
    description: "Renewals",
    returnUrl: new URL("https://my.example.com/account/methods/kept"),
    cancelUrl: new URL("https://my.example.com/account/methods"),
    notifyUrl: payable.notifyUrl,
  });
  assert.strictEqual(begun._tag, "Redirect");
  const back = yield* fake.authorize(begun._tag === "Redirect" ? begun.url : new URL("https://nowhere.example"));
  const [event] = yield* gateway.kept(payable.customer, Record.fromEntries([...back.searchParams]), begun.held ?? null);
  return event?._tag === "Kept" ? event.kept : yield* Effect.die("Nothing was kept.");
});

// Each test has its own clock, as some move it, and its own tables.
layer(services, { buildPerTest: true })("Alipay through Antom", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  describe("signatures", () => {
    it.effect("sign what OpenSSL signs, as Antom's guide builds it", () =>
      Effect.gen(function* () {
        const { sign, verify } = yield* Signing.signing;
        const { body, client, path, time } = example;
        const signed = Signing.content(path, client, time, body);
        const key = yield* Signing.privateKey(merchantPrivateKey, "The private key");
        assert.strictEqual(yield* sign(key, signed), exampleSignature);
        const merchants = yield* Signing.publicKey(merchantPublicKey, "The public key");
        assert.isTrue(yield* verify(merchants, signed, exampleSignature));
        assert.isFalse(
          yield* verify(
            merchants,
            Signing.content("/ams/api/v1/payments/refund", client, time, body),
            exampleSignature,
          ),
        );
      }),
    );

    it.effect("read the signature of a header, encoded in capitals or not", () =>
      Effect.sync(() => {
        const header = Signing.header("a/b+c=");
        assert.strictEqual(header, "algorithm=RSA256,keyVersion=1,signature=a%2Fb%2Bc%3D");
        assert.deepStrictEqual(Signing.signatureIn(header), Option.some("a/b+c="));
        assert.deepStrictEqual(
          Signing.signatureIn("algorithm=RSA256, keyVersion=1, signature=a%2fb%2bc%3d"),
          Option.some("a/b+c="),
        );
        assert.deepStrictEqual(Signing.signatureIn("algorithm=RSA256"), Option.none());
      }),
    );

    it.effect("go with every request, over its path, client and time", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        yield* TestClock.adjust(Duration.millis(1_685_599_933_871));
        yield* gateway.checkout(payable, computer);
        const [request] = yield* received;
        assert.strictEqual(request?.url.href, "https://open-sea-global.alipay.com/ams/sandbox/api/v1/payments/pay");
        assert.strictEqual(request?.headers["client-id"], Fake.settings.clientId);
        // In milliseconds, as Antom's guide writes it.
        assert.strictEqual(request?.headers["request-time"], "1685599933871");
        const { verify } = yield* Signing.signing;
        const merchants = yield* Signing.publicKey(merchantPublicKey, "The public key");
        const signed = Signing.content(
          "/ams/sandbox/api/v1/payments/pay",
          Fake.settings.clientId,
          "1685599933871",
          request?.body ?? "",
        );
        const signature = Signing.signatureIn(request?.headers["signature"]);
        assert.isTrue(Option.isSome(signature) && (yield* verify(merchants, signed, signature.value)));
      }),
    );

    it.effect("go to the API of the account's region, without the test mode's path for a live client", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup({ clientId: "2188120000000001", region: "unitedStates" });
        yield* Effect.ignore(gateway.trial);
        assert.deepStrictEqual(
          Array.map(yield* received, ({ url }) => url.href),
          ["https://open.antglobal-us.com/ams/api/v1/payments/inquiryPayment"],
        );
      }),
    );

    it.effect("refuse an answer that is not Antom's", () =>
      Effect.gen(function* () {
        const success = '{"result":{"resultCode":"SUCCESS","resultStatus":"S","resultMessage":"success"}}';
        const unsigned = yield* setup({}, () => Option.some(Effect.succeed({ body: success })));
        assert.deepStrictEqual(yield* failureOf(unsigned.gateway.trial), {
          reason: "Refused",
          detail: "Antom's answer bears no signature.",
        });
        const forged = yield* setup({}, () =>
          Option.some(
            Effect.map(answered("/v1/payments/inquiryPayment", success), (reply) => ({
              ...reply,
              body: String.replace("success", "Success")(success),
            })),
          ),
        );
        assert.deepStrictEqual(yield* failureOf(forged.gateway.trial), {
          reason: "Refused",
          detail: "Antom's answer does not match Antom's public key, which must be another.",
        });
      }),
    );

    it.effect("refuse to open with a key that cannot be read", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* failureOf(open(alipayGlobal, { ...Fake.settings, privateKey: "secret" })), {
          reason: "Refused",
          detail: "The private key cannot be read.",
        });
      }),
    );
  });

  describe("checkout", () => {
    it.effect("shows a computer Alipay's code to scan", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const checkout = yield* gateway.checkout(payable, computer);
        const [waiting] = yield* fake.waiting;
        assert.strictEqual(checkout._tag, "Scan");
        assert.strictEqual(checkout._tag === "Scan" && checkout.code, waiting?.code);
        assert.strictEqual(checkout._tag === "Scan" && checkout.text.en, "Scan the code with Alipay.");
        assert.strictEqual(checkout._tag === "Scan" && checkout.text["zh-Hans"], "请用支付宝扫码。");
        assert.deepStrictEqual(
          checkout._tag === "Scan" && checkout.expiresAt,
          DateTime.add(yield* DateTime.now, { minutes: 14 }),
        );
        assert.deepStrictEqual(waiting, {
          trade: waiting?.trade ?? "",
          code: waiting?.code ?? null,
          amount: "123.45",
          currency: "USD",
          subject: "Invoice 2026-0042",
        });
        const asked = yield* lastAt("/v1/payments/pay", yield* received);
        assert.deepStrictEqual(asked, {
          productCode: "CASHIER_PAYMENT",
          paymentRequestId: waiting?.trade ?? "",
          order: {
            referenceOrderId: payable.payableId,
            orderDescription: "Invoice 2026-0042",
            orderAmount: { currency: "USD", value: "12345" },
          },
          paymentAmount: { currency: "USD", value: "12345" },
          settlementStrategy: { settlementCurrency: "USD" },
          paymentMethod: { paymentMethodType: "ALIPAY_CN" },
          paymentRedirectUrl: payable.returnUrl.href,
          paymentNotifyUrl: payable.notifyUrl.href,
          env: { terminalType: "WEB", clientIp: computer.ip },
          locale: "en_US",
        });
      }),
    );

    it.effect("sends a telephone to Antom's page, which opens Alipay", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        const checkout = yield* gateway.checkout(payable, telephone);
        assert.strictEqual(checkout._tag === "Redirect" && checkout.url.host, "open-sea-global.alipay.com");
        const asked = yield* lastAt("/v1/payments/pay", yield* received);
        assert.deepStrictEqual(asked["env"], { terminalType: "WAP", osType: "IOS", clientIp: telephone.ip });
      }),
    );

    it.effect("lets customers in Hong Kong pay with AlipayHK", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        const checkout = yield* gateway.checkout(
          {
            ...payable,
            customer: { ...payable.customer, country: Domain.CountryCode.make("HK"), language: "zh-Hant" },
          },
          computer,
        );
        assert.strictEqual(checkout._tag === "Scan" && checkout.text["zh-Hant"], "請用 AlipayHK 掃碼。");
        const asked = yield* lastAt("/v1/payments/pay", yield* received);
        assert.deepStrictEqual(asked["paymentMethod"], { paymentMethodType: "ALIPAY_HK" });
        assert.strictEqual(asked["locale"], "zh_HK");
      }),
    );

    it.effect("takes only the settlement currency", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup({ settlementCurrency: "JPY" });
        assert.deepStrictEqual(gateway.currencies, [money(0, "JPY", 0).currency.code]);
        assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
          reason: "Refused",
          detail: "Antom takes only JPY, the settlement currency.",
        });
      }),
    );
  });

  describe("notifications", () => {
    it.effect("tell of a payment, as often as Antom sends them", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const events = yield* gateway.notified(notification);
        assert.deepStrictEqual(events, [
          {
            _tag: "Paid",
            payableId: payable.payableId,
            reference: referenceOf(events),
            amount: dollars(123_45),
            fee: null,
            kept: null,
          },
        ]);
        assert.match(referenceOf(events), /^2026\d{24}$/);
        assert.deepStrictEqual(yield* gateway.notified(notification), events);
      }),
    );

    it.effect("are not believed without Antom's signature over their path", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const refusal = { reason: "Refused", detail: "The notification does not bear Antom's signature." };
        const changed = { ...notification, body: String.replace('"12345"', '"100"')(notification.body) };
        assert.deepStrictEqual(yield* failureOf(gateway.notified(changed)), refusal);
        const moved = { ...notification, url: new URL("https://my.example.com/api/gateways/other/notifications") };
        assert.deepStrictEqual(yield* failureOf(gateway.notified(moved)), refusal);
        const ours = yield* resigned(notification, { key: merchantPrivateKey });
        assert.deepStrictEqual(yield* failureOf(gateway.notified(ours)), refusal);
      }),
    );

    it.effect("are refused when they are old, for another client, or for another amount", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const reasonOf = (changed: Gateway.Notification) =>
          Effect.map(failureOf(gateway.notified(changed)), ({ reason }) => reason);
        assert.strictEqual(
          yield* reasonOf(yield* resigned(notification, { client: "SANDBOX_5X00000000000009" })),
          "Refused",
        );
        assert.deepStrictEqual(
          yield* failureOf(
            gateway.notified(
              yield* resigned(notification, { text: String.replace('"12345"', '"100"')(notification.body) }),
            ),
          ),
          { reason: "Refused", detail: "Antom tells of 100 USD for a payment of 12345 USD, in the smallest unit." },
        );
        yield* TestClock.adjust("3 days");
        assert.strictEqual(yield* reasonOf(notification), "Refused");
      }),
    );

    it.effect("tell nothing of a payment that is not of this plugin, nor of one that is not done", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const elsewhere = String.replace(
          /"paymentRequestId":"\w+"/,
          '"paymentRequestId":"elsewhere"',
        )(notification.body);
        assert.deepStrictEqual(yield* gateway.notified(yield* resigned(notification, { text: elsewhere })), []);
        const pending = String.replace('"PAYMENT_RESULT"', '"PAYMENT_PENDING"')(notification.body);
        assert.deepStrictEqual(yield* gateway.notified(yield* resigned(notification, { text: pending })), []);
        const failed = String.replace('"resultStatus":"S"', '"resultStatus":"F"')(notification.body);
        assert.deepStrictEqual(yield* gateway.notified(yield* resigned(notification, { text: failed })), []);
      }),
    );
  });

  describe("older checkouts", () => {
    it.effect("are cancelled by a new one, unless they were paid, which is still booked", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        yield* gateway.checkout(payable, computer);
        const [first] = yield* fake.waiting;
        yield* gateway.checkout(payable, computer);
        assert.deepStrictEqual(Array.map(yield* received, endpointOf), [
          "/v1/payments/pay",
          "/v1/payments/inquiryPayment",
          "/v1/payments/cancel",
          "/v1/payments/pay",
        ]);
        assert.deepStrictEqual(
          Array.map(yield* fake.waiting, ({ trade }) => trade === first?.trade),
          [false],
        );
        const [second] = yield* fake.waiting;
        const notification = yield* fake.pay(second?.trade ?? "");
        yield* gateway.checkout(payable, computer);
        // A paid one is asked about, and not cancelled, as that would pay it back.
        assert.deepStrictEqual(Array.takeRight(Array.map(yield* received, endpointOf), 3), [
          "/v1/payments/inquiryPayment",
          "/v1/payments/inquiryPayment",
          "/v1/payments/pay",
        ]);
        assert.notStrictEqual(referenceOf(yield* gateway.notified(notification)), "");
        assert.deepStrictEqual(
          Array.map(yield* gateway.returned(payable, {}), ({ _tag }) => _tag),
          ["Paid"],
        );
      }),
    );

    it.effect("that ended long ago are no more asked about", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        yield* gateway.checkout(payable, computer);
        yield* TestClock.adjust("2 hours");
        yield* gateway.checkout(payable, computer);
        yield* TestClock.adjust("2 days");
        yield* gateway.checkout(payable, computer);
        assert.deepStrictEqual(Array.map(yield* received, endpointOf), [
          "/v1/payments/pay",
          "/v1/payments/pay",
          "/v1/payments/pay",
        ]);
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
        assert.deepStrictEqual(Array.takeRight(Array.map(yield* received, endpointOf), 1), [
          "/v1/payments/inquiryPayment",
        ]);
      }),
    );
  });

  describe("returned", () => {
    it.effect("finds a payment that no notification told of", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
        const notification = yield* checkoutAndPay(fake, gateway);
        const found = yield* gateway.returned(payable, { paymentRequestId: "anything" });
        assert.deepStrictEqual(found, yield* gateway.notified(notification));
      }),
    );

    it.effect("finds nothing before the customer pays", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        yield* gateway.checkout(payable, telephone);
        assert.deepStrictEqual(yield* gateway.returned(payable, {}), []);
      }),
    );
  });

  describe("refunds", () => {
    it.effect("pay back part after part, up to what was paid", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const payment = referenceOf(yield* gateway.notified(yield* checkoutAndPay(fake, gateway)));
        const refunded: ReadonlyArray<Gateway.Event> = [
          { _tag: "Refunded", payment, reference: "t:12345", amount: dollars(100_00) },
        ];
        assert.deepStrictEqual(yield* gateway.refund(payment, dollars(100_00), "t:12345"), refunded);
        assert.deepStrictEqual(yield* lastAt("/v1/payments/refund", yield* received), {
          refundRequestId: "t:12345",
          paymentId: payment,
          refundAmount: { currency: "USD", value: "10000" },
        });
        // The same refund again is found done, and paid only once.
        assert.deepStrictEqual(yield* gateway.refund(payment, dollars(100_00), "t:12345"), refunded);
        assert.deepStrictEqual(yield* failureOf(gateway.refund(payment, dollars(23_46), "t:2345")), {
          reason: "Refused",
          detail: "The total refund amount exceeds the payment amount. (REFUND_AMOUNT_EXCEED)",
        });
        assert.strictEqual((yield* gateway.refund(payment, dollars(23_45), "t:2345")).length, 1);
      }),
    );

    it.effect("in process are told by notification, also when they fail late", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup({}, (request) =>
          endpointOf(request) === "/v1/payments/refund"
            ? Option.some(
                answered("/v1/payments/refund", inProcess("REFUND_IN_PROCESS", "The refund is being processed.")),
              )
            : Option.none(),
        );
        const payment = referenceOf(yield* gateway.notified(yield* checkoutAndPay(fake, gateway)));
        assert.deepStrictEqual(yield* gateway.refund(payment, dollars(10_00), "t:12345"), []);
        assert.deepStrictEqual(yield* gateway.refund(payment, dollars(20_00), "t:22345"), []);
        const told = (refundRequestId: string, refundStatus: string, value: string) =>
          Effect.flatMap(
            fake.notify(dashboard, {
              notifyType: "REFUND_RESULT",
              result:
                refundStatus === "SUCCESS"
                  ? { resultCode: "SUCCESS", resultStatus: "S", resultMessage: "success" }
                  : { resultCode: "REFUND_FAIL", resultStatus: "F", resultMessage: "The account is closed." },
              refundStatus,
              refundId: "20270000000000000000000001",
              refundRequestId,
              refundAmount: { currency: "USD", value },
            }),
            gateway.notified,
          );
        assert.deepStrictEqual(yield* told("t:12345", "SUCCESS", "1000"), [
          { _tag: "Refunded", payment, reference: "t:12345", amount: dollars(10_00) },
        ]);
        assert.deepStrictEqual(yield* told("t:22345", "FAIL", "2000"), [
          { _tag: "RefundFailed", payment, reference: "t:22345", reason: "The account is closed." },
        ]);
        assert.deepStrictEqual(yield* told("t:elsewhere", "SUCCESS", "1000"), []);
      }),
    );

    it.effect("wait when Antom does not know yet", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup({}, (request) =>
          Option.some(answered(endpointOf(request), inProcess("UNKNOWN_EXCEPTION", "An API call has failed."))),
        );
        assert.deepStrictEqual(yield* failureOf(gateway.refund("2026", dollars(1_00), "t:1")), {
          reason: "Unreachable",
          detail: "An API call has failed. (UNKNOWN_EXCEPTION)",
        });
      }),
    );
  });

  describe("kept accounts", () => {
    it.effect("are kept once the holder authorises auto debit in Alipay", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        assert.isTrue(gateway.keepsFromHolder);
        const account = yield* kept(fake, gateway);
        assert.strictEqual(account.label, "Alipay 159****5620");
        // Alipay's tokens last 92 years from the start of the clock of the tests.
        assert.strictEqual(account.expires, "2062-01");
        assert.match(Redacted.value(account.token), /^28100103_\d{24}$/);
        assert.deepStrictEqual(Array.map(yield* received, endpointOf), [
          "/v1/authorizations/consult",
          "/v1/authorizations/applyToken",
        ]);
        const asked = yield* lastAt("/v1/authorizations/consult", yield* received);
        assert.deepStrictEqual(asked["scopes"], ["AGREEMENT_PAY"]);
        assert.strictEqual(asked["customerBelongsTo"], "ALIPAY_CN");
      }),
    );

    it.effect("are refused when the visit did not begin it", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup();
        const parameters = { authState: "elsewhere", authCode: "28100113_1" };
        assert.strictEqual((yield* failureOf(gateway.kept(payable.customer, parameters, null))).reason, "Refused");
        assert.strictEqual((yield* failureOf(gateway.kept(payable.customer, parameters, "ours"))).reason, "Refused");
      }),
    );

    it.effect("are charged once, however often the charge is repeated", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const { token } = yield* kept(fake, gateway);
        const events = yield* gateway.charge(payable, token, "renewal");
        assert.deepStrictEqual(events, [
          {
            _tag: "Paid",
            payableId: payable.payableId,
            reference: referenceOf(events),
            amount: dollars(123_45),
            fee: null,
            kept: null,
          },
        ]);
        assert.deepStrictEqual(yield* gateway.charge(payable, token, "renewal"), events);
        const requests = yield* Effect.forEach(
          Array.filter(yield* received, (request) => endpointOf(request) === "/v1/payments/pay"),
          bodyOf,
        );
        assert.deepStrictEqual(
          Array.map(requests, (request) => request["paymentRequestId"]),
          [requests[0]?.["paymentRequestId"], requests[0]?.["paymentRequestId"]],
        );
        assert.deepStrictEqual(requests[0]?.["paymentMethod"], {
          paymentMethodType: "ALIPAY_CN",
          paymentMethodId: Redacted.value(token),
        });
        assert.strictEqual(requests[0]?.["productCode"], "AGREEMENT_PAYMENT");
      }),
    );

    it.effect("are declined when Alipay declines, and charged anew next time", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const { token } = yield* kept(fake, gateway);
        yield* gateway.forget(token);
        assert.deepStrictEqual(yield* failureOf(gateway.charge(payable, token, "renewal")), {
          reason: "Refused",
          detail: "The access token is expired, revoked, or does not exist. (INVALID_ACCESS_TOKEN)",
        });
        yield* Effect.ignore(gateway.charge(payable, token, "renewal"));
        const requests = yield* Effect.forEach(
          Array.filter(yield* received, (request) => endpointOf(request) === "/v1/payments/pay"),
          bodyOf,
        );
        assert.notStrictEqual(requests[0]?.["paymentRequestId"], requests[1]?.["paymentRequestId"]);
      }),
    );

    it.effect("tell by notification how a charge in process ends", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup({}, (request) =>
          endpointOf(request) === "/v1/payments/pay"
            ? Option.some(answered("/v1/payments/pay", inProcess("PAYMENT_IN_PROCESS", "payment in process")))
            : Option.none(),
        );
        const { token } = yield* kept(fake, gateway);
        assert.deepStrictEqual(yield* gateway.charge(payable, token, "renewal"), []);
        const request = yield* lastAt("/v1/payments/pay", yield* received);
        const notification = yield* fake.notify(payable.notifyUrl, {
          notifyType: "PAYMENT_RESULT",
          result: {
            resultCode: "USER_BALANCE_NOT_ENOUGH",
            resultStatus: "F",
            resultMessage: "The balance is not enough.",
          },
          paymentRequestId: request["paymentRequestId"] ?? "",
          paymentId: "20260000000000000000000009",
          paymentAmount: { currency: "USD", value: "12345" },
        });
        assert.deepStrictEqual(yield* gateway.notified(notification), [
          {
            _tag: "Failed",
            payableId: payable.payableId,
            reference: "20260000000000000000000009",
            reason: "The balance is not enough.",
          },
        ]);
        yield* gateway.charge(payable, token, "renewal");
        const again = yield* lastAt("/v1/payments/pay", yield* received);
        assert.notStrictEqual(again["paymentRequestId"], request["paymentRequestId"]);
      }),
    );

    it.effect("are forgotten at Antom, also when Antom has forgotten them already", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const { token } = yield* kept(fake, gateway);
        yield* gateway.forget(token);
        yield* gateway.forget(token);
        assert.deepStrictEqual(yield* lastAt("/v1/authorizations/revoke", yield* received), {
          accessToken: Redacted.value(token),
        });
      }),
    );

    it.effect("lapse when the holder takes back the authorisation in Alipay", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const { token } = yield* kept(fake, gateway);
        const notification = yield* fake.notify(dashboard, {
          authorizationNotifyType: "TOKEN_CANCELED",
          accessToken: Redacted.value(token),
          reason: "The user cancelled the authorization.",
          result: { resultCode: "SUCCESS", resultStatus: "S", resultMessage: "success" },
        });
        const [lapsed] = yield* gateway.notified(notification);
        assert.strictEqual(lapsed?._tag === "Lapsed" && Redacted.value(lapsed.token), Redacted.value(token));
      }),
    );

    it.effect("are not offered without the setting", () =>
      Effect.gen(function* () {
        const { fake } = yield* setup();
        const { opened } = yield* open(alipayGlobal, { ...Fake.settings, keepAccounts: false }, fake.answer);
        assert.isUndefined(opened.keep);
        assert.isUndefined(opened.charge);
      }),
    );
  });

  describe("opened again", () => {
    it.effect("knows the payment requests of before", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup();
        const notification = yield* checkoutAndPay(fake, gateway);
        const { opened } = yield* open(alipayGlobal, Fake.settings, fake.answer);
        const again = complete(opened);
        assert.deepStrictEqual(yield* again.notified(notification), yield* gateway.notified(notification));
        assert.deepStrictEqual(
          Array.map(yield* again.returned(payable, {}), ({ _tag }) => _tag),
          ["Paid"],
        );
      }),
    );

    it.effect("repeats a charge with the request of before", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setup();
        const { token } = yield* kept(fake, gateway);
        const events = yield* gateway.charge(payable, token, "renewal");
        const again = yield* open(alipayGlobal, Fake.settings, fake.answer);
        assert.deepStrictEqual(yield* complete(again.opened).charge(payable, token, "renewal"), events);
        assert.strictEqual(
          (yield* lastAt("/v1/payments/pay", yield* again.received))["paymentRequestId"],
          (yield* lastAt("/v1/payments/pay", yield* received))["paymentRequestId"],
        );
      }),
    );

    it.effect("knows the payments of refunds in process", () =>
      Effect.gen(function* () {
        const { fake, gateway } = yield* setup({}, (request) =>
          endpointOf(request) === "/v1/payments/refund"
            ? Option.some(
                answered("/v1/payments/refund", inProcess("REFUND_IN_PROCESS", "The refund is being processed.")),
              )
            : Option.none(),
        );
        const payment = referenceOf(yield* gateway.notified(yield* checkoutAndPay(fake, gateway)));
        assert.deepStrictEqual(yield* gateway.refund(payment, dollars(10_00), "t:12345"), []);
        const { opened } = yield* open(alipayGlobal, Fake.settings, fake.answer);
        const notification = yield* fake.notify(dashboard, {
          notifyType: "REFUND_RESULT",
          result: { resultCode: "SUCCESS", resultStatus: "S", resultMessage: "success" },
          refundStatus: "SUCCESS",
          refundId: "20270000000000000000000001",
          refundRequestId: "t:12345",
          refundAmount: { currency: "USD", value: "1000" },
        });
        assert.deepStrictEqual(yield* complete(opened).notified(notification), [
          { _tag: "Refunded", payment, reference: "t:12345", amount: dollars(10_00) },
        ]);
      }),
    );
  });

  describe("trial", () => {
    it.effect("passes with both keys right", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setup();
        yield* gateway.trial;
        assert.deepStrictEqual(Array.map(yield* received, endpointOf), ["/v1/payments/inquiryPayment"]);
      }),
    );

    it.effect("says which key is wrong", () =>
      Effect.gen(function* () {
        const ours = yield* setup({ privateKey: antomPrivateKey });
        assert.deepStrictEqual(yield* failureOf(ours.gateway.trial), {
          reason: "Refused",
          detail:
            "Antom does not take the signature: the private key does not belong to the public key in Antom Dashboard.",
        });
        const theirs = yield* setup({ antomPublicKey: merchantPublicKey });
        assert.deepStrictEqual(yield* failureOf(theirs.gateway.trial), {
          reason: "Refused",
          detail: "Antom's answer does not match Antom's public key, which must be another.",
        });
      }),
    );

    it.effect("waits when Antom is busy", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setup({}, (request) =>
          Option.some(
            answered(
              endpointOf(request),
              inProcess("REQUEST_TRAFFIC_EXCEED_LIMIT", "The request traffic exceeds the limit."),
            ),
          ),
        );
        assert.strictEqual((yield* failureOf(gateway.trial)).reason, "Unreachable");
      }),
    );
  });

  it.effect("lets a payment be paid for 14 minutes, as Antom does", () =>
    Effect.gen(function* () {
      const { gateway } = yield* setup();
      const checkout = yield* gateway.checkout(payable, computer);
      const now = yield* DateTime.now;
      const ends = checkout._tag === "Scan" ? checkout.expiresAt : null;
      assert.deepStrictEqual(
        Option.map(Option.fromNullOr(ends), (at) => Duration.toMinutes(DateTime.distance(now, at))),
        Option.some(14),
      );
    }),
  );
});
