import { assert, layer } from "@effect/vitest";
import { Domain, Gateway, Money } from "@nmnmcc/wsctl/plugin";
import {
  computer,
  database,
  failureOf,
  holder,
  money,
  ok,
  payable,
  placed,
  play,
  problemsOf,
  type Reply,
} from "@nmnmcc/wsctl/plugin/testing";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Exit,
  Layer,
  Option,
  pipe,
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import plugin from "../src/index.ts";
import { fromStripe, stripe, toStripe } from "../src/Stripe.ts";

const invoiceId = payable.payableId;
const otherInvoiceId = Option.getOrThrow(Gateway.payableIn("019b3a5e-0000-7000-8000-00000000002b"));

const settings = { secretKey: "sk_test_123", webhookSecret: "whsec_test", keepMethods: false, publishableKey: "" };
const savingCards = { ...settings, keepMethods: true };

/** When the notifications of these tests arrive, in seconds. */
const now = 1_760_000_000;

const listOf = (...items: ReadonlyArray<string>): Reply => ok(`{"object":"list","data":[${Array.join(items, ",")}]}`);
const refusal = (status: number, message: string): Reply => ({
  status,
  body: `{"error":{"type":"invalid_request_error","message":"${message}"}}`,
});

const session = (payment: string | null = "pi_1", invoice: string = invoiceId): Reply =>
  ok(
    `{"id":"cs_test_1","url":"https://checkout.stripe.com/c/pay/cs_test_1","client_reference_id":"${invoice}",` +
      `"payment_intent":${payment === null ? "null" : `"${payment}"`}}`,
  );

const visa = `{"id":"pm_1","type":"card","customer":"cus_1","card":{"brand":"visa","display_brand":"visa","last4":"4242","exp_month":4,"exp_year":2027}}`;
const visaFrom = (country: string) => String.replace('"brand":"visa"', `"brand":"visa","country":${country}`)(visa);
const detached = String.replace('"customer":"cus_1"', '"customer":null')(visa);
const sepa = `{"id":"pm_1","type":"sepa_debit","customer":"cus_1","sepa_debit":{"bank_code":"37040044","country":"DE","last4":"3000"}}`;
const usBank = `{"id":"pm_1","type":"us_bank_account","customer":"cus_1","us_bank_account":{"bank_name":"STRIPE TEST BANK","last4":"6789"}}`;
const charged = (currency: string, fee: number) =>
  `{"id":"ch_1","balance_transaction":{"id":"txn_1","fee":${fee},"currency":"${currency}"}}`;

/** A payment of the invoice, or what is changed of it, in JSON. */
const intent = (changes: Readonly<Record<string, string>> = {}): string =>
  pipe(
    {
      id: '"pi_1"',
      status: '"succeeded"',
      amount: "12345",
      amount_received: "12345",
      currency: '"usd"',
      customer: "null",
      metadata: `{"wsctl":"${invoiceId}","invoice":"2026-0042"}`,
      latest_charge: charged("usd", 388),
      payment_method: visa,
      payment_method_options: '{"card":{"request_three_d_secure":"automatic"}}',
      ...changes,
    },
    Record.toEntries,
    Array.map(([name, value]) => `"${name}":${value}`),
    Array.join(","),
    (fields) => `{${fields}}`,
  );

const foreign = { metadata: "{}" };
const keeping = { customer: '"cus_1"', payment_method_options: '{"card":{"setup_future_usage":"off_session"}}' };

const refund = (id: string, status: string, key = "", amount = 1000): string =>
  `{"id":"${id}","status":"${status}","amount":${amount},"currency":"usd","payment_intent":"pi_1","metadata":{"wsctl":"${key}"}}`;

/** A refund that Stripe could not pay back, as it describes it. */
const failedRefund = (status: string, reason: string): string =>
  `{"id":"re_1","status":"${status}","amount":1000,"currency":"usd","payment_intent":"pi_1","metadata":{"wsctl":"key"},` +
  `"failure_reason":"${reason}","failure_balance_transaction":"txn_9"}`;

const paid: Gateway.Event = {
  _tag: "Paid",
  payableId: invoiceId,
  reference: "pi_1",
  amount: money(123_45, "USD", 2),
  fee: money(3_88, "USD", 2),
  method: "Visa •••• 4242",
  kept: null,
};

const refunded: Gateway.Event = {
  _tag: "Refunded",
  payment: "pi_1",
  reference: "re_1",
  amount: money(10_00, "USD", 2),
};

const about = (type: string, object: string): string => `{"id":"evt_1","type":"${type}","data":{"object":${object}}}`;

/** Signs as Stripe does. */
const sign = Effect.fnUntraced(function* (body: string, secret: string, at: number) {
  const crypto = Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto));
  const mac = Context.get(yield* Layer.build(crypto), Mac.Mac);
  const encoder = new TextEncoder();
  const key = yield* Mac.key(Mac.hmacSha256, encoder.encode(secret));
  return `v1=${Hex.encode(yield* mac.sign(key, encoder.encode(`${at}.${body}`)))}`;
}, Effect.orDie);

const url = new URL("https://my.example.com/api/gateways/stripe/notifications");

const withHeader = (body: string, signature: string): Gateway.Notification => ({
  url,
  body,
  headers: Headers.fromInput({ "Stripe-Signature": signature }),
});

/** What the driver makes of a notification that Stripe has just signed. */
const notify = Effect.fnUntraced(function* (body: string, answers: Parameters<typeof play>[2] = {}) {
  yield* TestClock.setTime(now * 1000);
  const { calls, gateway } = yield* play(stripe, settings, answers);
  const signature = yield* sign(body, "whsec_test", now);
  const events = yield* gateway.notified(withHeader(body, `t=${now},${signature},v0=abcdef`));
  return { calls: Array.map(yield* calls, ([command]) => command), events };
});

const ofSession = (type: string, payment = '"pi_1"') =>
  about(type, `{"id":"cs_test_1","object":"checkout.session","payment_intent":${payment}}`);

/** Why Stripe opens no page, if it answers so. */
const checkoutInVain = (reply: Reply) =>
  Effect.flatMap(play(stripe, settings, { "POST /v1/checkout/sessions": reply }), ({ gateway }) =>
    failureOf(gateway.checkout(payable, computer)),
  );

const token = Redacted.make("cus_1|pm_1");
const none = { "GET /v1/payment_intents": listOf() };

/** Why Stripe does not charge the card, if it answers so. */
const chargeInVain = (reply: Reply) =>
  Effect.flatMap(play(stripe, settings, { ...none, "POST /v1/payment_intents": reply }), ({ gateway }) =>
    failureOf(gateway.charge(payable, token, "renewal")),
  );

const amount = money(10_00, "USD", 2);
const answering = (reply: Reply, ...before: ReadonlyArray<string>) => ({
  "GET /v1/payment_intents/pi_1": ok(intent()),
  "GET /v1/refunds": listOf(...before),
  "POST /v1/refunds": reply,
});

/** A refund that Stripe answers so. */
const refunding = (reply: Reply) =>
  Effect.flatMap(play(stripe, settings, answering(reply)), ({ gateway }) => gateway.refund("pi_1", amount, "key"));

layer(database())("Stripe", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("sends the customer to a page of Stripe", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(stripe, settings, { "POST /v1/checkout/sessions": session() });
      assert.deepStrictEqual(yield* gateway.checkout(payable, computer), {
        _tag: "Redirect",
        url: new URL("https://checkout.stripe.com/c/pay/cs_test_1"),
      });
      // Which ways to pay there are is left to the operator, so nothing is said about them.
      assert.deepStrictEqual(yield* calls, [
        [
          "POST /v1/checkout/sessions",
          {
            customer_email: "ada@example.com",
            mode: "payment",
            client_reference_id: invoiceId,
            locale: "en",
            success_url: "https://my.example.com/invoices/42/return?session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://my.example.com/invoices/42",
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": "usd",
            "line_items[0][price_data][unit_amount]": "12345",
            "line_items[0][price_data][product_data][name]": "Invoice 2026-0042",
            "payment_intent_data[capture_method]": "automatic",
            "payment_intent_data[description]": "Invoice 2026-0042",
            "payment_intent_data[metadata][wsctl]": invoiceId,
            "payment_intent_data[metadata][invoice]": "2026-0042",
          },
        ],
      ]);
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "api.stripe.com");
      assert.strictEqual(request?.headers["authorization"], "Bearer sk_test_123");
      assert.strictEqual(request?.headers["stripe-version"], "2026-12-16.endive");
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect("asks for the amount as Stripe counts it, and for no other", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, { "POST /v1/checkout/sessions": session() });
      yield* gateway.checkout({ ...payable, amount: money(5000, "JPY", 0) }, computer);
      const [[, parameters] = []] = yield* calls;
      assert.deepInclude(parameters, {
        "line_items[0][price_data][currency]": "jpy",
        "line_items[0][price_data][unit_amount]": "5000",
      });
      const { reason } = yield* failureOf(gateway.checkout({ ...payable, amount: money(5050, "JPY", 2) }, computer));
      assert.strictEqual(reason, "Refused");
      assert.lengthOf(yield* calls, 1);
    }),
  );

  it.effect("shows its page in the language of the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, { "POST /v1/checkout/sessions": session() });
      const languages: ReadonlyArray<Domain.Language> = ["zh-Hans", "zh-Hant", "ja", "de", "fr", "pt-BR"];
      yield* Effect.forEach(languages, (language) =>
        gateway.checkout({ ...payable, payer: { ...payable.payer, language } }, computer),
      );
      const hongKong: Gateway.Payer = {
        ...payable.payer,
        name: "陳大文",
        language: "zh-Hant",
        country: Domain.CountryCode.make("HK"),
      };
      yield* gateway.checkout({ ...payable, description: "發票 2026-0042", payer: hongKong }, computer);
      const sent = Array.map(yield* calls, ([, parameters]) => parameters);
      assert.deepStrictEqual(Array.map(sent, Struct.get("locale")), [
        "zh",
        "zh-TW",
        "ja",
        "de",
        "fr",
        "pt-BR",
        "zh-HK",
      ]);
      assert.deepInclude(sent[6], { "line_items[0][price_data][product_data][name]": "發票 2026-0042" });
    }),
  );

  it.effect("asks to keep the card of the customer, whom it looks for by address and number", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, savingCards, {
        "GET /v1/customers": listOf(
          '{"id":"cus_other","metadata":{"wsctl":"019b3a5e-0000-7000-8000-000000000008"}}',
          `{"id":"cus_mine","metadata":{"wsctl":"${holder.id}"}}`,
        ),
        "POST /v1/checkout/sessions": session(),
      });
      yield* gateway.checkout(payable, computer);
      const [[search, sought] = [], [, parameters] = []] = yield* calls;
      assert.strictEqual(search, "GET /v1/customers");
      assert.deepStrictEqual(sought, { email: "ada@example.com", limit: "100" });
      assert.deepInclude(parameters, {
        customer: "cus_mine",
        "payment_method_options[card][setup_future_usage]": "off_session",
      });
      assert.notProperty(parameters, "customer_email");
    }),
  );

  it.effect("keeps nothing of somebody who pays for the customer", () =>
    Effect.gen(function* () {
      const forOthers = { ...payable, holder: null };
      const page = yield* play(stripe, savingCards, { "POST /v1/checkout/sessions": session() });
      yield* page.gateway.checkout(forOthers, computer);
      const [[, session1] = []] = yield* page.calls;
      assert.deepInclude(session1, { customer_email: "ada@example.com" });
      assert.notProperty(session1, "customer");
      assert.notProperty(session1, "payment_method_options[card][setup_future_usage]");

      const form = yield* play(
        stripe,
        { ...savingCards, publishableKey: "pk_live_1" },
        { "POST /v1/payment_intents": ok('{"client_secret":"pi_1_secret_1"}') },
      );
      yield* form.gateway.checkout(forOthers, computer);
      const [[, intent1] = []] = yield* form.calls;
      assert.deepInclude(intent1, { receipt_email: "ada@example.com" });
      assert.notProperty(intent1, "customer");
      assert.notProperty(intent1, "payment_method_options[card][setup_future_usage]");
    }),
  );

  it.effect("makes the customer at Stripe if there is none", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, savingCards, {
        "GET /v1/customers": listOf(),
        "POST /v1/customers": ok('{"id":"cus_new","metadata":{}}'),
        "POST /v1/checkout/sessions": session(),
      });
      yield* gateway.checkout(payable, computer);
      const [, [, created] = [], [, parameters] = []] = yield* calls;
      assert.deepStrictEqual(created, {
        email: "ada@example.com",
        name: "Ada",
        "metadata[wsctl]": holder.id,
      });
      assert.deepInclude(parameters, { customer: "cus_new" });
    }),
  );

  it.effect("is tried without changing anything", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, { "GET /v1/checkout/sessions": listOf() });
      yield* gateway.trial;
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["GET /v1/checkout/sessions"],
      );
      const { gateway: strange } = yield* play(stripe, settings, {
        "GET /v1/checkout/sessions": refusal(401, "Invalid API Key provided"),
      });
      assert.deepInclude(yield* Effect.flip(strange.trial), { reason: "Refused" });
    }),
  );

  it.effect("is for tests if its key is one of the test mode", () =>
    Effect.gen(function* () {
      const { offered, open } = yield* play(stripe, settings, {});
      assert.isTrue(offered.isTest);
      assert.isTrue((yield* open({ ...settings, secretKey: "rk_test_123" })).isTest);
      assert.isFalse((yield* open({ ...settings, secretKey: "sk_live_123" })).isTest);
    }),
  );

  it.effect("says why Stripe refuses, and never with the key", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* checkoutInVain(refusal(400, "Invalid currency: xts")), {
        reason: "Refused",
        detail: "Invalid currency: xts",
      });
      assert.deepStrictEqual(yield* checkoutInVain(refusal(401, "Invalid API Key provided: sk_test_***123")), {
        reason: "Refused",
        detail: "Stripe does not accept the secret key.",
      });
      assert.deepStrictEqual(yield* checkoutInVain(refusal(429, "Too many requests")), {
        reason: "Unreachable",
        detail: "Too many requests",
      });
      assert.strictEqual((yield* checkoutInVain({ status: 502, body: "<html>" })).reason, "Unreachable");
      assert.strictEqual((yield* checkoutInVain(ok('{"url":"javascript:alert(1)"}'))).reason, "Unreachable");
      assert.strictEqual((yield* checkoutInVain(ok('{"url":"http://checkout.stripe.com/"}'))).reason, "Unreachable");
    }),
  );
});

layer(database())("Notifications of Stripe", (it) => {
  it.effect("report a payment as Stripe tells it when it is asked", () =>
    Effect.gen(function* () {
      const bodies = [
        ofSession("checkout.session.completed"),
        ofSession("checkout.session.async_payment_succeeded"),
        // What the notification says of the payment does not count.
        about("payment_intent.succeeded", intent({ amount_received: "1" })),
      ];
      const told = yield* Effect.forEach(bodies, (body) =>
        notify(body, { "GET /v1/payment_intents/pi_1": ok(intent()) }),
      );
      assert.deepStrictEqual(
        told,
        Array.map(bodies, () => ({ calls: ["GET /v1/payment_intents/pi_1"], events: [paid] })),
      );
    }),
  );

  it.effect("report the card that was kept", () =>
    Effect.gen(function* () {
      const { events } = yield* notify(ofSession("checkout.session.completed"), {
        "GET /v1/payment_intents/pi_1": ok(intent(keeping)),
      });
      const kept = { token: Redacted.make("cus_1|pm_1"), label: "Visa •••• 4242", expires: "2027-04" };
      assert.deepStrictEqual(events, [{ ...paid, kept }]);
    }),
  );

  it.effect("report no card where none was to be kept, or where something else was paid with", () =>
    Effect.gen(function* () {
      const unnamed = Struct.omit(paid, ["method"]);
      const payments = [
        [intent({ customer: '"cus_1"' }), paid],
        [intent({ ...keeping, payment_method: '{"id":"pm_1","type":"alipay","customer":null}' }), unnamed],
        [intent({ ...keeping, payment_method: "null" }), unnamed],
      ] as const;
      yield* Effect.forEach(payments, ([payment, event]) =>
        Effect.gen(function* () {
          const { events } = yield* notify(ofSession("checkout.session.completed"), {
            "GET /v1/payment_intents/pi_1": ok(payment),
          });
          assert.deepStrictEqual(events, [event]);
        }),
      );
    }),
  );

  it.effect("tell where the card is from, if Stripe knows that", () =>
    Effect.forEach(
      [
        ['"BR"', { ...paid, cardCountry: Domain.CountryCode.make("BR") }],
        ["null", paid],
        ['"nowhere"', paid],
      ] as const,
      ([country, event]) =>
        Effect.gen(function* () {
          const { events } = yield* notify(ofSession("checkout.session.completed"), {
            "GET /v1/payment_intents/pi_1": ok(intent({ payment_method: visaFrom(country) })),
          });
          assert.deepStrictEqual(events, [event]);
        }),
    ),
  );

  it.effect("tell the currency and the amount of Stripe, whatever the invoice says", () =>
    Effect.gen(function* () {
      const { events } = yield* notify(ofSession("checkout.session.completed"), {
        "GET /v1/payment_intents/pi_1": ok(
          intent({ currency: '"jpy"', amount_received: "5000", latest_charge: charged("jpy", 180) }),
        ),
      });
      assert.deepStrictEqual(events, [{ ...paid, amount: money(5000, "JPY", 0), fee: money(180, "JPY", 0) }]);
    }),
  );

  it.effect("tell no fee that is not known, or that is in another currency than the payment", () =>
    Effect.gen(function* () {
      const charges = [charged("eur", 360), '{"id":"ch_1","balance_transaction":null}', "null"];
      yield* Effect.forEach(charges, (charge) =>
        Effect.gen(function* () {
          const { events } = yield* notify(ofSession("checkout.session.completed"), {
            "GET /v1/payment_intents/pi_1": ok(intent({ latest_charge: charge })),
          });
          assert.deepStrictEqual(events, [{ ...paid, fee: null }]);
        }),
      );
    }),
  );

  it.effect("report a debit that takes some days, and one that did not go through", () =>
    Effect.gen(function* () {
      const payment = { payableId: payable.payableId, reference: "pi_1" };
      const states = [
        [{ status: '"processing"' }, { _tag: "Pending", ...payment }],
        [
          {
            status: '"requires_payment_method"',
            last_payment_error: '{"code":"account_closed","message":"The account is closed."}',
          },
          { _tag: "Failed", ...payment, reason: "The account is closed.", cause: "closed" },
        ],
        [
          { status: '"canceled"', last_payment_error: "null" },
          { _tag: "Failed", ...payment, reason: "canceled", cause: undefined },
        ],
      ] as const;
      const bodies = [
        ofSession("checkout.session.completed"),
        ofSession("checkout.session.async_payment_failed"),
        about("payment_intent.processing", '{"id":"pi_1"}'),
        about("payment_intent.payment_failed", '{"id":"pi_1"}'),
      ];
      yield* Effect.forEach(states, ([state, event]) =>
        Effect.forEach(bodies, (body) =>
          Effect.gen(function* () {
            const { events } = yield* notify(body, {
              "GET /v1/payment_intents/pi_1": ok(intent({ ...state, amount_received: "0" })),
            });
            assert.deepStrictEqual(events, [event]);
          }),
        ),
      );
    }),
  );

  it.effect("report nothing before the customer has paid, and nothing that is not ours", () =>
    Effect.gen(function* () {
      const payments = [intent({ status: '"requires_action"', amount_received: "0" }), intent(foreign)];
      yield* Effect.forEach(payments, (payment) =>
        Effect.gen(function* () {
          const { events } = yield* notify(ofSession("checkout.session.completed"), {
            "GET /v1/payment_intents/pi_1": ok(payment),
          });
          assert.deepStrictEqual(events, []);
        }),
      );
      const nothing = { calls: [], events: [] };
      assert.deepStrictEqual(yield* notify(ofSession("checkout.session.completed", "null")), nothing);
      assert.deepStrictEqual(yield* notify(about("customer.created", '{"id":"cus_1"}')), nothing);
    }),
  );

  it.effect("report the refunds that have succeeded", () =>
    Effect.gen(function* () {
      const bodies = [
        about("charge.refunded", '{"id":"ch_1","payment_intent":"pi_1"}'),
        about("refund.created", '{"id":"re_1","payment_intent":"pi_1"}'),
        about("refund.updated", '{"id":"re_1","payment_intent":"pi_1"}'),
      ];
      yield* Effect.forEach(bodies, (body) =>
        Effect.gen(function* () {
          const { events } = yield* notify(body, {
            "GET /v1/payment_intents/pi_1": ok(intent()),
            "GET /v1/refunds": listOf(refund("re_1", "succeeded"), refund("re_2", "pending"), refund("re_3", "failed")),
          });
          assert.deepStrictEqual(events, [refunded]);
        }),
      );
    }),
  );

  it.effect("report a refund that Stripe could not pay back after all, as Stripe tells it when it is asked", () =>
    Effect.gen(function* () {
      // What the notification says of the refund does not count.
      const told = yield* notify(about("refund.failed", refund("re_1", "succeeded")), {
        "GET /v1/refunds/re_1": ok(failedRefund("failed", "expired_or_canceled_card")),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      assert.deepStrictEqual(told, {
        calls: ["GET /v1/refunds/re_1", "GET /v1/payment_intents/pi_1"],
        events: [{ _tag: "RefundFailed", payment: "pi_1", reference: "re_1", reason: "expired_or_canceled_card" }],
      });
      const cancelled = yield* notify(about("refund.failed", refund("re_1", "canceled")), {
        "GET /v1/refunds/re_1": ok(failedRefund("canceled", "merchant_request")),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      assert.deepStrictEqual(cancelled.events, [
        { _tag: "RefundFailed", payment: "pi_1", reference: "re_1", reason: "merchant_request" },
      ]);
    }),
  );

  it.effect("report no failed refund that has not failed, or whose payment is not ours", () =>
    Effect.gen(function* () {
      const body = about("refund.failed", failedRefund("failed", "declined"));
      const standing = yield* notify(body, { "GET /v1/refunds/re_1": ok(refund("re_1", "succeeded")) });
      assert.deepStrictEqual(standing, { calls: ["GET /v1/refunds/re_1"], events: [] });
      const strangers = yield* notify(body, {
        "GET /v1/refunds/re_1": ok(failedRefund("failed", "declined")),
        "GET /v1/payment_intents/pi_1": ok(intent(foreign)),
      });
      assert.deepStrictEqual(strangers.events, []);
      const named = yield* failureOf(notify(about("refund.failed", '{"id":"re_1/../../charges"}')));
      assert.strictEqual(named.reason, "Unreachable");
    }),
  );

  it.effect("report no refund of a payment that is not ours", () =>
    Effect.gen(function* () {
      const { calls, events } = yield* notify(about("charge.refunded", '{"id":"ch_1","payment_intent":"pi_1"}'), {
        "GET /v1/payment_intents/pi_1": ok(intent(foreign)),
      });
      assert.deepStrictEqual(events, []);
      assert.deepStrictEqual(calls, ["GET /v1/payment_intents/pi_1"]);
    }),
  );

  it.effect("are signed with HMAC-SHA256 over the time and the body", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(now * 1000);
      const { gateway } = yield* play(stripe, settings, {});
      // Computed with another program.
      const signature = "1d1caeb0cf5ccbf6626e679e27b3ae496e39a02b4f421565e22a5822a94e075c";
      const notification = withHeader('{"type":"customer.created"}', `t=${now},v1=${signature}`);
      assert.deepStrictEqual(yield* gateway.notified(notification), []);
    }),
  );

  it.effect("may have a second signature while the secret is being replaced", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(now * 1000);
      const { gateway } = yield* play(stripe, settings, {});
      const body = about("customer.created", "{}");
      const before = yield* sign(body, "whsec_before", now);
      const after = yield* sign(body, "whsec_test", now);
      assert.deepStrictEqual(yield* gateway.notified(withHeader(body, `t=${now},${before},${after}`)), []);
    }),
  );

  it.effect("are refused without a signature of Stripe", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(now * 1000);
      const { calls, gateway } = yield* play(stripe, settings, { "GET /v1/payment_intents/pi_1": ok(intent()) });
      const body = ofSession("checkout.session.completed");
      const signature = yield* sign(body, "whsec_test", now);
      const forged = [
        withHeader(body, `t=${now},${yield* sign(body, "whsec_other", now)}`),
        withHeader(ofSession("checkout.session.completed", '"pi_2"'), `t=${now},${signature}`),
        withHeader(body, `t=${now - 1},${signature}`),
        withHeader(body, signature),
        withHeader(body, `t=${now}`),
        withHeader(body, `t=${now},v1=`),
        withHeader(body, `t=${now},v1=nonsense`),
        withHeader(body, ""),
        { url, body, headers: Headers.empty },
      ];
      yield* Effect.forEach(forged, (notification) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* failureOf(gateway.notified(notification)), {
            reason: "Refused",
            detail: "The notification is not signed by Stripe, or it is too old.",
          });
        }),
      );
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("are refused after five minutes", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, settings, {});
      const body = about("customer.created", "{}");
      const notification = withHeader(body, `t=${now},${yield* sign(body, "whsec_test", now)}`);
      yield* TestClock.setTime((now + 300) * 1000);
      assert.deepStrictEqual(yield* gateway.notified(notification), []);
      yield* TestClock.adjust("1 second");
      assert.strictEqual((yield* failureOf(gateway.notified(notification))).reason, "Refused");
    }),
  );
});

layer(database())("Coming back from Stripe", (it) => {
  it.effect("reports the payment", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, settings, {
        "GET /v1/checkout/sessions/cs_test_1": session(),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      assert.deepStrictEqual(yield* gateway.returned(payable, { session_id: "cs_test_1" }), [paid]);
    }),
  );

  it.effect("reports nothing while it is not paid", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, settings, { "GET /v1/checkout/sessions/cs_test_1": session(null) });
      assert.deepStrictEqual(yield* gateway.returned(payable, { session_id: "cs_test_1" }), []);
    }),
  );

  it.effect("is refused with the payment for something else, or with a name that is none", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/checkout/sessions/cs_test_1": session("pi_1", otherInvoiceId),
      });
      assert.deepStrictEqual(yield* failureOf(gateway.returned(payable, { session_id: "cs_test_1" })), {
        reason: "Refused",
        detail: "The payment is for something else.",
      });
      const names = [{}, { session_id: "" }, { session_id: "cs_1/../../customers" }, { session_id: "cs_1?expand=x" }];
      yield* Effect.forEach(names, (parameters) =>
        Effect.gen(function* () {
          assert.strictEqual((yield* failureOf(gateway.returned(payable, parameters))).reason, "Refused");
        }),
      );
      assert.lengthOf(yield* calls, 1);
    }),
  );
});

layer(database())("Charging a card that Stripe keeps", (it) => {
  const declined = { status: '"requires_payment_method"', amount_received: "0", latest_charge: "null" };
  const automatic = { metadata: `{"wsctl":"${invoiceId}","charged":"kept"}` };

  it.effect("takes the amount without the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(stripe, settings, {
        ...none,
        "POST /v1/payment_intents": ok(intent()),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, token, "renewal"), [paid]);
      assert.deepStrictEqual(yield* calls, [
        ["GET /v1/payment_intents", { customer: "cus_1", limit: "100" }],
        [
          "POST /v1/payment_intents",
          {
            payment_method: "pm_1",
            off_session: "true",
            return_url: "https://my.example.com/invoices/42/return",
            "expand[]": "payment_method",
            capture_method: "automatic",
            confirm: "true",
            customer: "cus_1",
            amount: "12345",
            currency: "usd",
            description: "Invoice 2026-0042",
            "metadata[wsctl]": invoiceId,
            "metadata[invoice]": "2026-0042",
            "metadata[charged]": "kept",
          },
        ],
      ]);
      const [, request] = yield* received;
      assert.strictEqual(request?.headers["idempotency-key"], `charge/${invoiceId}/12345`);
      assert.include(request?.body, "latest_charge.balance_transaction");
    }),
  );

  it.effect("takes it in the flow of a customer who pays on the page", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, { ...none, "POST /v1/payment_intents": ok(intent()) });
      assert.deepStrictEqual(yield* gateway.charge(payable, token, "customer"), [paid]);
      const [, [, body] = []] = yield* calls;
      assert.notProperty(body, "off_session");
      assert.deepInclude(body, { payment_method: "pm_1", error_on_requires_action: "true", confirm: "true" });
    }),
  );

  it.effect("charges once, however often it is asked to", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_intents": listOf(intent()),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, token, "renewal"), [paid]);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["GET /v1/payment_intents", "GET /v1/payment_intents/pi_1"],
      );
    }),
  );

  it.effect("is not content with a payment of something else", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_intents": listOf(
          intent({ metadata: `{"wsctl":"${otherInvoiceId}"}` }),
          intent({ amount: "12344" }),
          intent({ currency: '"eur"' }),
          intent(foreign),
          intent({ status: '"canceled"' }),
          intent(declined),
        ),
        "POST /v1/payment_intents": ok(intent()),
      });
      yield* gateway.charge(payable, token, "renewal");
      const [, [command] = []] = yield* calls;
      assert.strictEqual(command, "POST /v1/payment_intents");
    }),
  );

  it.effect("tries a payment again that was declined before", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_intents": listOf(intent({ ...declined, ...automatic })),
        "POST /v1/payment_intents/pi_1/confirm": ok(intent(automatic)),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, Redacted.make("cus_1|pm_2"), "renewal"), [paid]);
      const [, [, parameters] = []] = yield* calls;
      assert.deepInclude(parameters, { payment_method: "pm_2", off_session: "true" });
    }),
  );

  it.effect("tells that the bank needs some days", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, settings, {
        ...none,
        "POST /v1/payment_intents": ok(intent({ status: '"processing"', amount_received: "0" })),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, token, "renewal"), [
        { _tag: "Pending", payableId: payable.payableId, reference: "pi_1" },
      ]);
    }),
  );

  it.effect("fails if the card is declined or the customer has to be there", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* chargeInVain(refusal(402, "Your card was declined.")), {
        reason: "Refused",
        detail: "Your card was declined.",
      });
      assert.deepStrictEqual(yield* chargeInVain(ok(intent({ status: '"requires_action"' }))), {
        reason: "Refused",
        detail: "The payment needs the customer (requires_action).",
      });
    }),
  );

  it.effect.each([
    ["insufficient_funds", "funds"],
    ["authentication_required", "unconfirmed"],
    ["do_not_honor", "declined"],
    // Whoever has it in hand shall not learn that it was reported.
    ["stolen_card", "declined"],
    ["__proto__", "declined"],
  ])("says of a card that was declined with %s only what its holder can act on", ([code, cause]) =>
    Effect.gen(function* () {
      const body = `{"error":{"type":"card_error","code":"card_declined","decline_code":"${code}","message":"No."}}`;
      const { gateway } = yield* play(stripe, settings, {
        ...none,
        "POST /v1/payment_intents": { status: 402, body },
      });
      const failure = yield* Effect.flip(gateway.charge(payable, token, "renewal"));
      assert.strictEqual(failure.cause, cause);
    }),
  );

  it.effect("accepts no other token than its own", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {});
      const tokens = ["pm_1", "cus_|pm_1", "cus_1|", "cus_1|pm_1|x", "pm_1|cus_1", "cus_1&amount=1|pm_1", ""];
      yield* Effect.forEach(tokens, (text) =>
        Effect.gen(function* () {
          const failure = yield* failureOf(gateway.charge(payable, Redacted.make(text), "renewal"));
          assert.deepStrictEqual(failure, { reason: "Refused", detail: "The processor does not use such names." });
        }),
      );
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("ends when the card is forgotten", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_methods/pm_1": [ok(visa), ok(detached)],
        "POST /v1/payment_methods/pm_1/detach": ok(detached),
      });
      yield* gateway.forget(token);
      yield* gateway.forget(token);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["GET /v1/payment_methods/pm_1", "POST /v1/payment_methods/pm_1/detach", "GET /v1/payment_methods/pm_1"],
      );
    }),
  );
});

layer(database())("Refunds through Stripe", (it) => {
  it.effect("pay the amount back", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(stripe, settings, answering(ok(refund("re_1", "succeeded"))));
      assert.deepStrictEqual(yield* gateway.refund("pi_1", amount, "key"), [refunded]);
      const [, , [command, parameters] = []] = yield* calls;
      assert.strictEqual(command, "POST /v1/refunds");
      assert.deepStrictEqual(parameters, { payment_intent: "pi_1", amount: "1000", "metadata[wsctl]": "key" });
      const [, , request] = yield* received;
      assert.strictEqual(request?.headers["idempotency-key"], "refund/key/1000/0");
    }),
  );

  it.effect("are made once for the same key", () =>
    Effect.gen(function* () {
      const before = [refund("re_0", "succeeded", "other"), refund("re_1", "succeeded", "key")];
      const { calls, gateway } = yield* play(stripe, settings, answering(refusal(500, "must not be asked"), ...before));
      assert.deepStrictEqual(yield* gateway.refund("pi_1", amount, "key"), [refunded]);
      assert.notInclude(
        Array.map(yield* calls, ([command]) => command),
        "POST /v1/refunds",
      );
    }),
  );

  it.effect("are tried again if they failed before", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* play(
        stripe,
        settings,
        answering(ok(refund("re_1", "succeeded", "key")), refund("re_0", "failed", "key")),
      );
      assert.deepStrictEqual(yield* gateway.refund("pi_1", amount, "key"), [refunded]);
      // With the first name Stripe would only repeat that it failed.
      const [, , request] = yield* received;
      assert.strictEqual(request?.headers["idempotency-key"], "refund/key/1000/1");
    }),
  );

  it.effect("report nothing while they are pending, and fail if Stripe does", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* refunding(ok(refund("re_1", "pending"))), []);
      assert.deepStrictEqual(yield* refunding(ok(refund("re_1", "requires_action"))), []);
      assert.deepStrictEqual(yield* failureOf(refunding(ok(refund("re_1", "failed")))), {
        reason: "Refused",
        detail: "The refund is failed.",
      });
      assert.deepStrictEqual(yield* failureOf(refunding(refusal(400, "Charge ch_1 has already been refunded."))), {
        reason: "Refused",
        detail: "Charge ch_1 has already been refunded.",
      });
    }),
  );

  it.effect("are refused in another currency and for a name that is none", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, answering(ok(refund("re_1", "succeeded"))));
      assert.deepStrictEqual(yield* failureOf(gateway.refund("pi_1", money(10_00, "EUR", 2), "key")), {
        reason: "Refused",
        detail: "The payment was made in USD.",
      });
      const { reason } = yield* failureOf(gateway.refund("pi_1/../../charges", amount, "key"));
      assert.strictEqual(reason, "Refused");
      assert.lengthOf(yield* calls, 1);
    }),
  );
});

layer(database())("The form of Stripe on the page", (it) => {
  const onPage = { ...settings, publishableKey: "pk_test_123" };
  const created = ok('{"id":"pi_1","client_secret":"pi_1_secret_abc"}');

  it.effect("begins a payment that the customer finishes there, with any way to pay that fits", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, { "POST /v1/payment_intents": created });
      assert.deepStrictEqual(yield* gateway.checkout(payable, computer), {
        _tag: "Embedded",
        element: {
          _tag: "Stripe",
          publishableKey: "pk_test_123",
          clientSecret: "pi_1_secret_abc",
          locale: "en",
          intent: "payment",
          returnUrl: "https://my.example.com/invoices/42/return",
        },
      });
      assert.deepStrictEqual(yield* calls, [
        [
          "POST /v1/payment_intents",
          {
            receipt_email: "ada@example.com",
            capture_method: "automatic",
            amount: "12345",
            currency: "usd",
            description: "Invoice 2026-0042",
            "metadata[wsctl]": invoiceId,
            "metadata[invoice]": "2026-0042",
            "automatic_payment_methods[enabled]": "true",
          },
        ],
      ]);
    }),
  );

  it.effect("is shown only with a publishable key", () =>
    Effect.gen(function* () {
      const { offered } = yield* play(stripe, onPage, {});
      assert.strictEqual(offered.element, "Stripe");
      const { offered: elsewhere } = yield* play(stripe, settings, {});
      assert.notProperty(elsewhere, "element");
    }),
  );

  it.effect("takes only a publishable key", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        (yield* failureOf(play(stripe, { ...settings, publishableKey: "sk_live_123" }, {}))).reason,
        "Refused",
      );
    }),
  );

  it.effect("asks to keep cards and bank accounts, and no other way to pay", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(
        stripe,
        { ...onPage, keepMethods: true },
        {
          "GET /v1/customers": listOf(`{"id":"cus_1","metadata":{"wsctl":"${holder.id}"}}`),
          "POST /v1/payment_intents": created,
        },
      );
      yield* gateway.checkout(payable, computer);
      const [, [, parameters] = []] = yield* calls;
      assert.deepInclude(parameters, {
        customer: "cus_1",
        "payment_method_options[card][setup_future_usage]": "off_session",
        "payment_method_options[sepa_debit][setup_future_usage]": "off_session",
        "payment_method_options[us_bank_account][setup_future_usage]": "off_session",
      });
      assert.notProperty(parameters, "setup_future_usage");
      assert.notProperty(parameters, "receipt_email");
    }),
  );

  it.effect("reports the payment that the form names when the customer comes back", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, {
        "GET /v1/payment_intents/pi_1": [ok(intent()), ok(intent({ metadata: `{"wsctl":"${otherInvoiceId}"}` }))],
      });
      const parameters = { payment_intent: "pi_1", payment_intent_client_secret: "pi_1_secret_abc" };
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [paid]);
      assert.deepStrictEqual(yield* failureOf(gateway.returned(payable, parameters)), {
        reason: "Refused",
        detail: "The payment is for something else.",
      });
      assert.strictEqual(
        (yield* failureOf(gateway.returned(payable, { payment_intent: "pi_1/../x" }))).reason,
        "Refused",
      );
      assert.lengthOf(yield* calls, 2);
    }),
  );

  it.effect("keeps bank accounts, which have no end", () =>
    Effect.gen(function* () {
      const accounts = [
        [sepa, '{"sepa_debit":{"setup_future_usage":"off_session"}}', "IBAN •••• 3000"],
        [usBank, '{"us_bank_account":{"setup_future_usage":"off_session"}}', "STRIPE TEST BANK •••• 6789"],
      ] as const;
      yield* Effect.forEach(accounts, ([method, options, label]) =>
        Effect.gen(function* () {
          const { gateway } = yield* play(stripe, onPage, {
            "GET /v1/payment_intents/pi_1": ok(
              intent({ customer: '"cus_1"', payment_method: method, payment_method_options: options }),
            ),
          });
          const [event] = yield* gateway.returned(payable, { payment_intent: "pi_1" });
          assert.deepStrictEqual(event?._tag === "Paid" ? event.kept : null, {
            token: Redacted.make("cus_1|pm_1"),
            label,
            expires: null,
          });
        }),
      );
    }),
  );
});

/** A method to keep that the customer has given, or what is changed of it, in JSON. */
const setupOf = (changes = "") =>
  ok(
    `{"id":"seti_1","status":"succeeded","customer":"cus_1","metadata":{"wsctl":"${holder.id}"},` +
      `"payment_method":${visa},"last_setup_error":null${changes}}`,
  );

layer(database())("Keeping a payment method with Stripe", (it) => {
  const asking: Gateway.Keeping = {
    customer: holder,
    onPage: true,
    currency: Domain.CurrencyCode.make("EUR"),
    description: "Payment method for Example Hosting",
    returnUrl: new URL("https://my.example.com/api/payment-methods/customer/1/return/stripe"),
    cancelUrl: new URL("https://my.example.com/account/payment-methods"),
    notifyUrl: payable.notifyUrl,
  };
  const known = { "GET /v1/customers": listOf(`{"id":"cus_1","metadata":{"wsctl":"${holder.id}"}}`) };
  const kept: Gateway.Event = {
    _tag: "Kept",
    customerId: holder.id,
    kept: { token: Redacted.make("cus_1|pm_1"), label: "Visa •••• 4242", expires: "2027-04" },
  };
  const onPage = { ...savingCards, publishableKey: "pk_test_123" };

  it.effect("begins in the form on the page of the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, {
        ...known,
        "POST /v1/setup_intents": ok('{"id":"seti_1","client_secret":"seti_1_secret_abc"}'),
      });
      assert.deepInclude(yield* gateway.keep(asking), {
        _tag: "Embedded",
        element: {
          _tag: "Stripe",
          publishableKey: "pk_test_123",
          clientSecret: "seti_1_secret_abc",
          locale: "en",
          intent: "setup",
          returnUrl: asking.returnUrl.href,
        },
      });
      const [, [command, parameters] = []] = yield* calls;
      assert.strictEqual(command, "POST /v1/setup_intents");
      assert.deepStrictEqual(parameters, {
        customer: "cus_1",
        usage: "off_session",
        "metadata[wsctl]": holder.id,
        "automatic_payment_methods[enabled]": "true",
      });
    }),
  );

  it.effect("begins on a page of Stripe for staff, and without a publishable key", () =>
    Effect.gen(function* () {
      const page = ok('{"id":"cs_test_2","url":"https://checkout.stripe.com/c/pay/cs_test_2"}');
      const ways = [
        [onPage, { ...asking, onPage: false }],
        [savingCards, asking],
      ] as const;
      yield* Effect.forEach(ways, ([chosen, asked]) =>
        Effect.gen(function* () {
          const { calls, gateway } = yield* play(stripe, chosen, { ...known, "POST /v1/checkout/sessions": page });
          assert.deepStrictEqual(yield* gateway.keep(asked), {
            _tag: "Redirect",
            url: new URL("https://checkout.stripe.com/c/pay/cs_test_2"),
          });
          const [, [, parameters] = []] = yield* calls;
          assert.deepStrictEqual(parameters, {
            mode: "setup",
            customer: "cus_1",
            currency: "eur",
            client_reference_id: holder.id,
            locale: "en",
            success_url: `${asking.returnUrl.href}?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: asking.cancelUrl.href,
            "setup_intent_data[metadata][wsctl]": holder.id,
          });
        }),
      );
    }),
  );

  it.effect("reports what was kept when someone comes back, from the form or from the page", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, {
        "GET /v1/setup_intents/seti_1": setupOf(),
        "GET /v1/checkout/sessions/cs_test_2": ok(
          '{"client_reference_id":null,"payment_intent":null,"setup_intent":"seti_1"}',
        ),
      });
      assert.deepStrictEqual(yield* gateway.kept(holder, { setup_intent: "seti_1" }, null), [kept]);
      assert.deepStrictEqual(yield* gateway.kept(holder, { session_id: "cs_test_2" }, null), [kept]);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command, parameters]) => [command, parameters]),
        [
          ["GET /v1/setup_intents/seti_1", { "expand[]": "payment_method" }],
          ["GET /v1/checkout/sessions/cs_test_2", {}],
          ["GET /v1/setup_intents/seti_1", { "expand[]": "payment_method" }],
        ],
      );
    }),
  );

  it.effect("is refused for someone else, and tells why the bank declined", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, onPage, {
        "GET /v1/setup_intents/seti_1": [
          setupOf(),
          setupOf(',"status":"requires_payment_method","last_setup_error":{"message":"Your card was declined."}'),
          setupOf(',"status":"processing"'),
        ],
      });
      const other = { ...holder, id: Gateway.CustomerId.make("019b3a5e-0000-7000-8000-000000000008") };
      assert.deepStrictEqual(yield* failureOf(gateway.kept(other, { setup_intent: "seti_1" }, null)), {
        reason: "Refused",
        detail: "The method is for someone else.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, { setup_intent: "seti_1" }, null)), {
        reason: "Refused",
        detail: "Your card was declined.",
      });
      // The bank confirms it later, and Stripe tells.
      assert.deepStrictEqual(yield* gateway.kept(holder, { setup_intent: "seti_1" }, null), []);
      assert.strictEqual((yield* failureOf(gateway.kept(holder, {}, null))).reason, "Refused");
    }),
  );

  it.effect("is told by a notification, as is a card that the bank sent anew", () =>
    Effect.gen(function* () {
      const told = yield* notify(about("setup_intent.succeeded", '{"id":"seti_1"}'), {
        "GET /v1/setup_intents/seti_1": setupOf(),
      });
      assert.deepStrictEqual(told.events, [kept]);
      const renewed = `{"id":"pm_1","type":"card","customer":"cus_1","card":{"display_brand":"visa","last4":"4242","exp_month":9,"exp_year":2031}}`;
      const updated = yield* notify(about("payment_method.automatically_updated", renewed), {
        "GET /v1/payment_methods/pm_1": ok(renewed),
        "GET /v1/customers/cus_1": ok(`{"id":"cus_1","metadata":{"wsctl":"${holder.id}"}}`),
      });
      assert.deepStrictEqual(updated.events, [{ _tag: "Renewed", kept: { ...kept.kept, expires: "2031-09" } }]);
      const strangers = yield* notify(about("payment_method.automatically_updated", renewed), {
        "GET /v1/payment_methods/pm_1": ok(renewed),
        "GET /v1/customers/cus_1": ok('{"id":"cus_1","metadata":{}}'),
      });
      assert.deepStrictEqual(strangers.events, []);
    }),
  );

  it.effect("tells Stripe the new end of a card and the address of its bills", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, {
        "GET /v1/payment_methods/pm_1": ok(visa),
        "POST /v1/payment_methods/pm_1": ok(visa),
      });
      const address = yield* placed({
        country: Domain.CountryCode.make("JP"),
        area: "13",
        locality: "Chiyoda-ku",
        district: "Marunouchi",
        postcode: "100-0005",
        sortingCode: "",
        lines: ["1-1-1"],
      });
      yield* gateway.change(token, { expires: "2030-11", address });
      yield* gateway.change(token, { expires: "2030-11", address: null });
      const sent = Array.filter(yield* calls, ([command]) => command === "POST /v1/payment_methods/pm_1");
      assert.deepStrictEqual(
        Array.map(sent, ([, parameters]) => parameters),
        [
          {
            "card[exp_month]": "11",
            "card[exp_year]": "2030",
            "billing_details[address][line1]": "1-1-1",
            "billing_details[address][line2]": "Marunouchi",
            "billing_details[address][city]": "Chiyoda-ku",
            "billing_details[address][state]": "13",
            "billing_details[address][postal_code]": "100-0005",
            "billing_details[address][country]": "JP",
          },
          { "card[exp_month]": "11", "card[exp_year]": "2030", "billing_details[address]": "" },
        ],
      );
    }),
  );
});

/** A dispute as Stripe describes it, with what is changed of it. */
const dispute = (changes: Readonly<Record<string, string>> = {}): string =>
  pipe(
    {
      id: '"du_1"',
      object: '"dispute"',
      amount: "12345",
      currency: '"usd"',
      charge: '"ch_1"',
      payment_intent: '"pi_1"',
      reason: '"fraudulent"',
      status: '"needs_response"',
      evidence_details: `{"due_by":${now + 7 * 86_400},"has_evidence":false,"past_due":false,"submission_count":0}`,
      balance_transactions:
        '[{"id":"txn_2","amount":-12345,"fee":1500,"net":-13845,"currency":"usd","created":1760000000,"status":"available"}]',
      is_charge_refundable: "false",
      livemode: "false",
      metadata: "{}",
      ...changes,
    },
    Record.toEntries,
    Array.map(([name, value]) => `"${name}":${value}`),
    Array.join(","),
    (fields) => `{${fields}}`,
  );

const disputed: Gateway.Event = {
  _tag: "Disputed",
  payment: "pi_1",
  reference: "du_1",
  amount: money(123_45, "USD", 2),
  reason: "fraudulent",
  state: "answer",
  dueBy: DateTime.makeUnsafe((now + 7 * 86_400) * 1000),
  fee: null,
  takesBack: true,
};

const evidence = {
  productDescription: "Web hosting, plan S, set up on order",
  customerName: "Lena Weber",
  customerEmailAddress: "lena@example.com",
  billingAddress: "",
  serviceDate: "2026-11",
  accessActivityLog: "",
  cancellationPolicyDisclosure: "",
  refundPolicyDisclosure: "",
  uncategorizedText: "",
};

/** Where a dispute stands, as the driver reports it after Stripe changed it so. */
const stateAfter = (changes: Readonly<Record<string, string>>) =>
  Effect.map(
    notify(about("charge.dispute.closed", dispute(changes)), {
      "GET /v1/disputes/du_1": ok(dispute(changes)),
      "GET /v1/payment_intents/pi_1": ok(intent()),
    }),
    ({ events }) => Array.map(events, (event) => (event._tag === "Disputed" ? [event.state, event.fee] : [])),
  );

const mandate = (status: string) =>
  `{"id":"mandate_1","object":"mandate","payment_method":"pm_1","status":"${status}","type":"multi_use"}`;

layer(database())("Disputes at Stripe", (it) => {
  it.effect("are reported as Stripe tells them when it is asked, if their payment is ours", () =>
    Effect.gen(function* () {
      const asked = {
        "GET /v1/disputes/du_1": ok(dispute()),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      };
      // What the notification says of the dispute does not count.
      const told = yield* notify(about("charge.dispute.created", dispute({ status: '"lost"' })), asked);
      assert.deepStrictEqual(told, {
        calls: ["GET /v1/disputes/du_1", "GET /v1/payment_intents/pi_1"],
        events: [disputed],
      });
      const strangers = yield* notify(about("charge.dispute.updated", dispute()), {
        ...asked,
        "GET /v1/payment_intents/pi_1": ok(intent(foreign)),
      });
      assert.deepStrictEqual(strangers.events, []);
    }),
  );

  it.effect("are where Stripe says, and a lost one tells the fee", () =>
    Effect.gen(function* () {
      const noAnswer = '{"due_by":0,"has_evidence":false,"past_due":false,"submission_count":0}';
      const states = yield* Effect.forEach(
        [
          { status: '"warning_needs_response"' },
          // A bank debit that the bank lets nobody answer.
          { status: '"needs_response"', evidence_details: noAnswer },
          { status: '"under_review"' },
          { status: '"won"' },
          { status: '"warning_closed"' },
          { status: '"lost"' },
        ],
        stateAfter,
      );
      assert.deepStrictEqual(states, [
        [["answer", null]],
        [["waits", null]],
        [["waits", null]],
        [["won", null]],
        [["won", null]],
        [["lost", money(15_00, "USD", 2)]],
      ]);
    }),
  );

  it.effect("are answered with evidence, which Stripe sends to the bank if asked to", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "POST /v1/disputes/du_1": ok(dispute({ status: '"under_review"' })),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      const events = yield* gateway.answer("du_1", evidence, true);
      assert.deepStrictEqual(events, [{ ...disputed, state: "waits", dueBy: null }]);
      const sent = Array.findFirst(yield* calls, ([command]) => command === "POST /v1/disputes/du_1");
      assert.deepInclude(Option.getOrUndefined(sent)?.[1], {
        "evidence[product_description]": "Web hosting, plan S, set up on order",
        "evidence[customer_name]": "Lena Weber",
        "evidence[customer_email_address]": "lena@example.com",
        "evidence[service_date]": "2026-11",
        "evidence[uncategorized_text]": "",
        submit: "true",
      });
    }),
  );

  it.effect("are given up by closing them", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "POST /v1/disputes/du_1/close": ok(dispute({ status: '"lost"' })),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      const events = yield* gateway.accept("du_1");
      assert.deepStrictEqual(events, [{ ...disputed, state: "lost", dueBy: null, fee: money(15_00, "USD", 2) }]);
      assert.include(
        Array.map(yield* calls, ([command]) => command),
        "POST /v1/disputes/du_1/close",
      );
      const wrong = yield* Effect.flip(gateway.accept("../charges"));
      assert.strictEqual(wrong._tag, "ModuleError");
    }),
  );
});

layer(database())("Mandates at Stripe", (it) => {
  it.effect("that end make the bank account that they belong to lapse", () =>
    Effect.gen(function* () {
      const answers = (status: string) => ({
        "GET /v1/mandates/mandate_1": ok(mandate(status)),
        "GET /v1/payment_methods/pm_1": ok(sepa),
        "GET /v1/customers/cus_1": ok(`{"id":"cus_1","metadata":{"wsctl":"${holder.id}"}}`),
      });
      const ended = yield* notify(about("mandate.updated", mandate("active")), answers("inactive"));
      assert.deepStrictEqual(ended.events, [{ _tag: "Lapsed", token: Redacted.make("cus_1|pm_1") }]);
      const going = yield* notify(about("mandate.updated", mandate("inactive")), answers("active"));
      assert.deepStrictEqual(going.events, []);
    }),
  );
});

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const json = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

/** What moved at Stripe, with when it did and when it can be paid out. */
const moved = (changes: { readonly [key: string]: Schema.Json }): string =>
  json({
    object: "balance_transaction",
    id: "txn_1",
    amount: 990,
    fee: 55,
    net: 935,
    currency: "usd",
    created: now,
    available_on: now + 7 * 86_400,
    status: "pending",
    type: "charge",
    source: { id: "ch_1", object: "charge", payment_intent: "pi_1" },
    ...changes,
  });
const listed = (items: ReadonlyArray<string>, more = false): string =>
  `{"object":"list","has_more":${more},"data":[${Array.join(items, ",")}]}`;

const schedule = (chosen: Schema.JsonObject): string =>
  json({
    object: "balance_settings",
    payments: { debit_negative_balances: true, payouts: { schedule: chosen, status: "enabled" } },
  });

const on = (day: string): Gateway.NextPayout => ({ _tag: "On", day: Domain.CalendarDate.make(day) });

const pending = [
  { amount: 1945, currency: "eur", source_types: { card: 1945 } },
  { amount: 935, currency: "usd", source_types: { card: 935 } },
];
const balance = json({
  object: "balance",
  livemode: false,
  available: [
    { amount: -2000, currency: "eur", source_types: { card: -2000 } },
    { amount: 0, currency: "usd", source_types: { card: 0 } },
  ],
  pending,
});

layer(database())("The balance at Stripe", (it) => {
  const unasked = refusal(403, "The key may not do this.");
  /** Asks for the balance with these answers. Whatever is not among them, the key may not ask for. */
  const holdings = Effect.fnUntraced(function* (answers: Readonly<Record<string, string>>) {
    yield* TestClock.setTime(now * 1000);
    const { gateway } = yield* play(stripe, settings, {
      "GET /v1/balance_transactions": unasked,
      "GET /v1/disputes": unasked,
      "GET /v1/balance_settings": unasked,
      ...Record.map(answers, (answer) => ok(answer)),
    });
    return yield* gateway.balance;
  });
  const payoutsOf = (chosen: Schema.JsonObject, answers: Readonly<Record<string, string>> = {}) =>
    Effect.map(
      holdings({
        "GET /v1/balance": balance,
        "GET /v1/balance_transactions": listed([moved({})]),
        "GET /v1/balance_settings": schedule(chosen),
        ...answers,
      }),
      ({ balances }) => Array.map(balances, ({ payout }) => payout),
    );

  it.effect("has what it can pay out, what is on its way and what open disputes have taken", () =>
    Effect.gen(function* () {
      const holds = yield* holdings({
        "GET /v1/balance": balance,
        "GET /v1/balance_transactions": listed([
          moved({}),
          moved({
            id: "txn_2",
            currency: "eur",
            amount: 2000,
            net: 1945,
            source: { id: "ch_2", payment_intent: "pi_2" },
          }),
          moved({ id: "txn_3", currency: "eur", status: "available" }),
        ]),
        "GET /v1/disputes": listed([
          dispute({
            balance_transactions: `[{"id":"txn_4","amount":-500,"fee":1500,"net":-2000,"currency":"eur","created":${now},"status":"available"}]`,
          }),
          // The money of this one is gone for good, and this one has taken none.
          dispute({ id: '"du_2"', status: '"lost"' }),
          dispute({ id: '"du_3"', status: '"warning_needs_response"', balance_transactions: "[]" }),
        ]),
      });
      assert.deepStrictEqual(holds, {
        balances: [
          {
            available: money(0, "EUR", 2),
            inTransit: money(1945, "EUR", 2),
            held: money(-2000, "EUR", 2),
            total: money(-55, "EUR", 2),
            payout: null,
          },
          {
            available: money(0, "USD", 2),
            inTransit: money(935, "USD", 2),
            held: money(0, "USD", 2),
            total: money(935, "USD", 2),
            payout: null,
          },
        ],
        movements: [
          {
            kind: "inTransit",
            reference: "pi_1",
            day: Domain.CalendarDate.make("2025-10-09"),
            gross: money(990, "USD", 2),
            fee: money(55, "USD", 2),
            net: money(935, "USD", 2),
          },
          {
            kind: "inTransit",
            reference: "pi_2",
            day: Domain.CalendarDate.make("2025-10-09"),
            gross: money(2000, "EUR", 2),
            fee: money(55, "EUR", 2),
            net: money(1945, "EUR", 2),
          },
          {
            kind: "held",
            reference: "du_1",
            day: Domain.CalendarDate.make("2025-10-09"),
            gross: money(-500, "EUR", 2),
            fee: money(1500, "EUR", 2),
            net: money(-2000, "EUR", 2),
          },
        ],
      });
    }),
  );

  it.effect("is told also to a key that may see nothing else of it", () =>
    Effect.gen(function* () {
      const holds = yield* holdings({ "GET /v1/balance": balance });
      assert.deepStrictEqual(holds, {
        balances: [
          {
            available: money(-2000, "EUR", 2),
            inTransit: money(1945, "EUR", 2),
            held: null,
            total: money(-55, "EUR", 2),
            payout: null,
          },
          {
            available: money(0, "USD", 2),
            inTransit: money(935, "USD", 2),
            held: null,
            total: money(935, "USD", 2),
            payout: null,
          },
        ],
        movements: [],
      });
    }),
  );

  it.effect("goes to the bank on the days that were chosen at Stripe, once there is something to send", () =>
    Effect.gen(function* () {
      // It is Thursday, and the only payment can be sent a week later. Of what is owed to Stripe nothing is sent.
      assert.deepStrictEqual(yield* payoutsOf({ interval: "daily" }), [null, on("2025-10-16")]);
      assert.deepStrictEqual(yield* payoutsOf({ interval: "weekly", weekly_payout_days: ["friday", "wednesday"] }), [
        null,
        on("2025-10-17"),
      ]);
      assert.deepStrictEqual(yield* payoutsOf({ interval: "monthly", monthly_payout_days: [2, 15] }), [
        null,
        on("2025-11-02"),
      ]);
      assert.deepStrictEqual(yield* payoutsOf({ interval: "manual" }), [null, { _tag: "ByHand" }]);
      const ready = json({ available: [{ amount: 100, currency: "usd" }], pending: [] });
      assert.deepStrictEqual(yield* payoutsOf({ interval: "daily" }, { "GET /v1/balance": ready }), [on("2025-10-09")]);
      // February has no 31st, so its last day takes the place of that.
      const february = listed([moved({ available_on: 1_769_904_000 })]);
      assert.deepStrictEqual(
        yield* payoutsOf(
          { interval: "monthly", monthly_payout_days: [31] },
          { "GET /v1/balance_transactions": february },
        ),
        [null, on("2026-02-28")],
      );
    }),
  );

  it.effect("looks for what is on its way until nothing more of it comes", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(now * 1000);
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/balance": ok(balance),
        "GET /v1/balance_transactions": [
          ok(listed([moved({}), moved({ id: "txn_2", source: { id: "re_1", payment_intent: null } })], true)),
          ok(listed([moved({ id: "txn_3", source: null }), moved({ id: "txn_4", status: "available" })], true)),
          ok(listed([moved({ id: "txn_5", status: "available" })], true)),
        ],
        "GET /v1/disputes": unasked,
        "GET /v1/balance_settings": unasked,
      });
      const { movements } = yield* gateway.balance;
      assert.deepStrictEqual(Array.map(movements, Struct.get("reference")), ["pi_1", "re_1", "txn_3"]);
      const asked = Array.filter(yield* calls, ([command]) => command === "GET /v1/balance_transactions");
      assert.deepStrictEqual(
        Array.map(asked, ([, parameters]) => parameters["starting_after"]),
        [undefined, "txn_2", "txn_4"],
      );
    }),
  );
});

/** What Stripe sends to a bank account, on the 9th of October. */
const payout = (changes: { readonly [key: string]: Schema.Json }): string =>
  json({
    object: "payout",
    id: "po_1",
    amount: 2890,
    currency: "usd",
    arrival_date: 1_759_968_000,
    automatic: true,
    statement_descriptor: null,
    status: "paid",
    ...changes,
  });

layer(database())("What Stripe sends to the bank", (it) => {
  it.effect("has the payments that are in it, and what the bank writes beside it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payouts": [
          ok(
            listed(
              [payout({}), payout({ id: "po_2", status: "failed" }), payout({ id: "po_3", status: "canceled" })],
              true,
            ),
          ),
          ok(
            listed([
              payout({
                id: "po_4",
                automatic: false,
                statement_descriptor: "HOSTING",
                status: "in_transit",
                currency: "eur",
              }),
            ]),
          ),
        ],
        "GET /v1/balance_transactions": [
          ok(
            listed(
              [
                moved({ type: "payout", source: { id: "po_1" } }),
                moved({}),
                moved({ type: "refund", source: { id: "re_1", payment_intent: "pi_0" } }),
              ],
              true,
            ),
          ),
          ok(listed([moved({ id: "txn_9", type: "payment", source: { id: "py_1", payment_intent: "pi_2" } })])),
        ],
      });
      const day = Domain.CalendarDate.make("2025-10-09");
      assert.deepStrictEqual(yield* gateway.settlements(Domain.CalendarDate.make("2025-10-01")), [
        { reference: "po_1", day, amount: money(2890, "USD", 2), statement: "Stripe", payments: ["pi_1", "pi_2"] },
        { reference: "po_4", day, amount: money(2890, "EUR", 2), statement: "HOSTING", payments: [] },
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["GET /v1/payouts", { limit: "100", "arrival_date[gte]": "1759276800" }],
        ["GET /v1/payouts", { limit: "100", "arrival_date[gte]": "1759276800", starting_after: "po_3" }],
        ["GET /v1/balance_transactions", { limit: "100", payout: "po_1", "expand[]": "data.source" }],
        [
          "GET /v1/balance_transactions",
          { limit: "100", payout: "po_1", "expand[]": "data.source", starting_after: "txn_1" },
        ],
      ]);
    }),
  );
});

/** Any amount, in currencies of every kind, with any number of decimals that an operator may choose. */
const AnyMoney = Schema.Struct({
  amount: Schema.Int.check(Schema.isBetween({ minimum: -1e12, maximum: 1e12 })),
  code: Schema.Literals(["USD", "JPY", "KWD", "CLF", "ISK", "UGX", "MGA", "HUF", "TWD", "XTS"]),
  decimals: Schema.Literals([0, 1, 2, 3, 4]),
});

const succeeds = <A, E>(effect: Effect.Effect<A, E>) => Effect.map(Effect.exit(effect), Exit.isSuccess);

layer(database())("Amounts at Stripe", (it) => {
  it.effect("are whole numbers of the units that Stripe counts in", () =>
    Effect.gen(function* () {
      const told = yield* Effect.forEach(
        [
          money(12_345, "USD", 2),
          money(5000, "JPY", 0),
          money(500_000, "JPY", 2),
          money(5, "ISK", 0),
          money(5, "UGX", 0),
          money(5, "MGA", 0),
          money(1500, "HUF", 0),
          money(1500, "TWD", 0),
          money(1_045, "HUF", 2),
          money(1500, "IDR", 0),
          money(5_120, "KWD", 3),
          money(51, "KWD", 1),
        ],
        toStripe,
      );
      assert.deepStrictEqual<ReadonlyArray<number>>(
        told,
        [12_345, 5000, 5000, 500, 500, 5, 150_000, 150_000, 1_045, 150_000, 5_120, 5_100],
      );
    }),
  );

  it.effect("are refused if Stripe has nothing so small", () =>
    Effect.gen(function* () {
      const tooSmall = [money(550, "JPY", 2), money(550, "ISK", 2), money(1, "UGX", 1), money(5_124, "KWD", 3)];
      assert.deepStrictEqual(yield* Effect.forEach(tooSmall, (small) => succeeds(toStripe(small))), [
        false,
        false,
        false,
        false,
      ]);
      assert.deepStrictEqual(yield* failureOf(toStripe(money(5_124, "KWD", 3))), {
        reason: "Refused",
        detail: "The provider does not take 5.124 KWD exactly.",
      });
    }),
  );

  it.effect.prop("come back as they were sent", [AnyMoney], ([{ amount: minor, code, decimals }]) =>
    Effect.gen(function* () {
      const sent = money(minor, code, decimals);
      const units = yield* Effect.option(toStripe(sent));
      if (Option.isSome(units))
        assert.deepStrictEqual(
          Money.inDecimals(fromStripe(units.value, sent.currency.code), decimals),
          Option.some(sent.amount),
        );
    }),
  );

  it.effect.prop("are converted whenever that is exact", [AnyMoney], ([{ amount: minor, code, decimals }]) =>
    Effect.gen(function* () {
      // Hundredths exist of these, so a whole number of them has to pass.
      const isPlain = Array.contains(["USD", "HUF", "TWD", "XTS"], code);
      const hasHundredths = (BigInt(minor) * 100n) % 10n ** BigInt(decimals) === 0n;
      if (isPlain) assert.strictEqual(yield* succeeds(toStripe(money(minor, code, decimals))), hasHundredths);
    }),
  );
});
