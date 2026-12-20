import { NodeCrypto } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Array, Context, Effect, Layer, pipe, Record, Redacted, Struct } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import type { Language } from "#domain/Language";
import { CountryCode } from "#domain/Text";
import type { Event, Payable } from "#server/modules/Gateway";
import { stripe } from "#server/modules/gateways/Stripe";

import { failureOf, invoiceId, money, ok, otherInvoiceId, payable, play } from "../../support/gateways.ts";
import type { Reply } from "../../support/http.ts";

const settings = { secretKey: "sk_test_123", webhookSecret: "whsec_test", saveCards: false };
const savingCards = { ...settings, saveCards: true };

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

const visa = `{"id":"pm_1","type":"card","card":{"brand":"visa","display_brand":"visa","last4":"4242","exp_month":4,"exp_year":2027}}`;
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

const paid: Event = {
  _tag: "Paid",
  payableId: invoiceId,
  reference: "pi_1",
  amount: money(123_45, "USD", 2),
  fee: money(3_88, "USD", 2),
  kept: null,
};

const refunded: Event = { _tag: "Refunded", payment: "pi_1", reference: "re_1", amount: money(10_00, "USD", 2) };

const about = (type: string, object: string): string => `{"id":"evt_1","type":"${type}","data":{"object":${object}}}`;

/** Signs as Stripe does. */
const sign = Effect.fnUntraced(function* (body: string, secret: string, at: number) {
  const mac = Context.get(yield* Layer.build(NodeCrypto.layer), Mac.Mac);
  const encoder = new TextEncoder();
  const key = yield* Mac.key(Mac.hmacSha256, encoder.encode(secret));
  return `v1=${Hex.encode(yield* mac.sign(key, encoder.encode(`${at}.${body}`)))}`;
});

const withHeader = (body: string, signature: string) => ({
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
    failureOf(gateway.checkout(payable)),
  );

const token = Redacted.make("cus_1|pm_1");
const none = { "GET /v1/payment_intents": listOf() };

/** Why Stripe does not charge the card, if it answers so. */
const chargeInVain = (reply: Reply) =>
  Effect.flatMap(play(stripe, settings, { ...none, "POST /v1/payment_intents": reply }), ({ gateway }) =>
    failureOf(gateway.charge(payable, token)),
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

describe("Stripe", () => {
  it.effect("sends the customer to a page of Stripe", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(stripe, settings, { "POST /v1/checkout/sessions": session() });
      assert.deepStrictEqual(yield* gateway.checkout(payable), {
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
      yield* gateway.checkout({ ...payable, amount: money(5000, "JPY", 0) });
      const [[, parameters] = []] = yield* calls;
      assert.deepInclude(parameters, {
        "line_items[0][price_data][currency]": "jpy",
        "line_items[0][price_data][unit_amount]": "5000",
      });
      const { reason } = yield* failureOf(gateway.checkout({ ...payable, amount: money(5050, "JPY", 2) }));
      assert.strictEqual(reason, "Refused");
      assert.lengthOf(yield* calls, 1);
    }),
  );

  it.effect("shows its page in the language of the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, { "POST /v1/checkout/sessions": session() });
      const languages: ReadonlyArray<Language> = ["zh-Hans", "zh-Hant", "ja", "de", "fr", "pt-BR"];
      yield* Effect.forEach(languages, (language) =>
        gateway.checkout({ ...payable, customer: { ...payable.customer, language } }),
      );
      const hongKong: Payable["customer"] = {
        ...payable.customer,
        name: "陳大文",
        language: "zh-Hant",
        country: CountryCode.make("HK"),
      };
      yield* gateway.checkout({ ...payable, description: "發票 2026-0042", customer: hongKong });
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
          `{"id":"cus_mine","metadata":{"wsctl":"${payable.customer.id}"}}`,
        ),
        "POST /v1/checkout/sessions": session(),
      });
      yield* gateway.checkout(payable);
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

  it.effect("makes the customer at Stripe if there is none", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, savingCards, {
        "GET /v1/customers": listOf(),
        "POST /v1/customers": ok('{"id":"cus_new","metadata":{}}'),
        "POST /v1/checkout/sessions": session(),
      });
      yield* gateway.checkout(payable);
      const [, [, created] = [], [, parameters] = []] = yield* calls;
      assert.deepStrictEqual(created, {
        email: "ada@example.com",
        name: "Ada",
        "metadata[wsctl]": payable.customer.id,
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

describe("Notifications of Stripe", () => {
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
      const payments = [
        intent({ customer: '"cus_1"' }),
        intent({ ...keeping, payment_method: '{"id":"pm_1","type":"alipay"}' }),
        intent({ ...keeping, payment_method: "null" }),
      ];
      yield* Effect.forEach(payments, (payment) =>
        Effect.gen(function* () {
          const { events } = yield* notify(ofSession("checkout.session.completed"), {
            "GET /v1/payment_intents/pi_1": ok(payment),
          });
          assert.deepStrictEqual(events, [paid]);
        }),
      );
    }),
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
          { status: '"requires_payment_method"', last_payment_error: '{"message":"The account is closed."}' },
          { _tag: "Failed", ...payment, reason: "The account is closed." },
        ],
        [
          { status: '"canceled"', last_payment_error: "null" },
          { _tag: "Failed", ...payment, reason: "canceled" },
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
        { body, headers: Headers.empty },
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

describe("Coming back from Stripe", () => {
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

describe("Charging a card that Stripe keeps", () => {
  const declined = { status: '"requires_payment_method"', amount_received: "0", latest_charge: "null" };
  const automatic = { metadata: `{"wsctl":"${invoiceId}","charged":"automatically"}` };

  it.effect("takes the amount without the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(stripe, settings, {
        ...none,
        "POST /v1/payment_intents": ok(intent()),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, token), [paid]);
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
            "metadata[charged]": "automatically",
          },
        ],
      ]);
      const [, request] = yield* received;
      assert.strictEqual(request?.headers["idempotency-key"], `charge/${invoiceId}/12345`);
      assert.include(request?.body, "latest_charge.balance_transaction");
    }),
  );

  it.effect("charges once, however often it is asked to", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_intents": listOf(intent()),
        "GET /v1/payment_intents/pi_1": ok(intent()),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, token), [paid]);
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
      yield* gateway.charge(payable, token);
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
      assert.deepStrictEqual(yield* gateway.charge(payable, Redacted.make("cus_1|pm_2")), [paid]);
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
      assert.deepStrictEqual(yield* gateway.charge(payable, token), [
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

  it.effect("accepts no other token than its own", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {});
      const tokens = ["pm_1", "cus_|pm_1", "cus_1|", "cus_1|pm_1|x", "pm_1|cus_1", "cus_1&amount=1|pm_1", ""];
      yield* Effect.forEach(tokens, (text) =>
        Effect.gen(function* () {
          const failure = yield* failureOf(gateway.charge(payable, Redacted.make(text)));
          assert.deepStrictEqual(failure, { reason: "Refused", detail: "The processor does not use such names." });
        }),
      );
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("ends when the card is forgotten", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, settings, {
        "GET /v1/payment_methods/pm_1": [ok('{"id":"pm_1","customer":"cus_1"}'), ok('{"id":"pm_1","customer":null}')],
        "POST /v1/payment_methods/pm_1/detach": ok('{"id":"pm_1","customer":null}'),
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

describe("Refunds through Stripe", () => {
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
