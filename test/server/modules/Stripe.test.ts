import { NodeCrypto } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Array, Context, DateTime, Effect, Layer, Option, pipe, Record, Redacted, String, Struct } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import { CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { CountryCode, CurrencyCode } from "#domain/Text";
import type { Event, Keeping, Payable } from "#server/modules/Gateway";
import { stripe } from "#server/modules/gateways/Stripe";

import { failureOf, invoiceId, money, ok, otherInvoiceId, payable, play } from "../../support/gateways.ts";
import type { Reply } from "../../support/http.ts";
import { placed } from "../../support/places.ts";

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
        intent({ ...keeping, payment_method: '{"id":"pm_1","type":"alipay","customer":null}' }),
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

  it.effect("tell where the card is from, if Stripe knows that", () =>
    Effect.forEach(
      [
        ['"BR"', { ...paid, cardCountry: CountryCode.make("BR") }],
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

describe("The form of Stripe on the page", () => {
  const onPage = { ...settings, publishableKey: "pk_test_123" };
  const created = ok('{"id":"pi_1","client_secret":"pi_1_secret_abc"}');

  it.effect("begins a payment that the customer finishes there, with any way to pay that fits", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(stripe, onPage, { "POST /v1/payment_intents": created });
      assert.deepStrictEqual(yield* gateway.checkout(payable), {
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

  it.effect("lets in the hosts of Stripe only while it is used", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, onPage, {});
      assert.include(gateway.hosts, "https://js.stripe.com");
      assert.include(gateway.hosts, "https://api.stripe.com");
      const { gateway: elsewhere } = yield* play(stripe, settings, {});
      assert.deepStrictEqual(elsewhere.hosts, []);
    }),
  );

  it.effect("asks to keep cards and bank accounts, and no other way to pay", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(
        stripe,
        { ...onPage, keepMethods: true },
        {
          "GET /v1/customers": listOf(`{"id":"cus_1","metadata":{"wsctl":"${payable.customer.id}"}}`),
          "POST /v1/payment_intents": created,
        },
      );
      yield* gateway.checkout(payable);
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
    `{"id":"seti_1","status":"succeeded","customer":"cus_1","metadata":{"wsctl":"${payable.customer.id}"},` +
      `"payment_method":${visa},"last_setup_error":null${changes}}`,
  );

describe("Keeping a payment method with Stripe", () => {
  const asking: Keeping = {
    customer: payable.customer,
    onPage: true,
    currency: CurrencyCode.make("EUR"),
    description: "Payment method for Example Hosting",
    returnUrl: new URL("https://my.example.com/api/payment-methods/customer/1/return/stripe"),
    cancelUrl: new URL("https://my.example.com/account/payment-methods"),
    notifyUrl: payable.notifyUrl,
  };
  const known = { "GET /v1/customers": listOf(`{"id":"cus_1","metadata":{"wsctl":"${payable.customer.id}"}}`) };
  const kept: Event = {
    _tag: "Kept",
    customerId: payable.customer.id,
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
        "metadata[wsctl]": payable.customer.id,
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
            client_reference_id: payable.customer.id,
            locale: "en",
            success_url: `${asking.returnUrl.href}?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: asking.cancelUrl.href,
            "setup_intent_data[metadata][wsctl]": payable.customer.id,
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
      assert.deepStrictEqual(yield* gateway.kept(payable.customer, { setup_intent: "seti_1" }, null), [kept]);
      assert.deepStrictEqual(yield* gateway.kept(payable.customer, { session_id: "cs_test_2" }, null), [kept]);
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
      const other = { ...payable.customer, id: CustomerId.make("019b3a5e-0000-7000-8000-000000000008") };
      assert.deepStrictEqual(yield* failureOf(gateway.kept(other, { setup_intent: "seti_1" }, null)), {
        reason: "Refused",
        detail: "The method is for someone else.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(payable.customer, { setup_intent: "seti_1" }, null)), {
        reason: "Refused",
        detail: "Your card was declined.",
      });
      // The bank confirms it later, and Stripe tells.
      assert.deepStrictEqual(yield* gateway.kept(payable.customer, { setup_intent: "seti_1" }, null), []);
      assert.strictEqual((yield* failureOf(gateway.kept(payable.customer, {}, null))).reason, "Refused");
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
        "GET /v1/customers/cus_1": ok(`{"id":"cus_1","metadata":{"wsctl":"${payable.customer.id}"}}`),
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
      const address = placed({
        country: CountryCode.make("JP"),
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
      balance_transactions: '[{"id":"txn_2","amount":-12345,"fee":1500,"currency":"usd"}]',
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

const disputed: Event = {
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

describe("Disputes at Stripe", () => {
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

describe("Mandates at Stripe", () => {
  it.effect("that end make the bank account that they belong to lapse", () =>
    Effect.gen(function* () {
      const answers = (status: string) => ({
        "GET /v1/mandates/mandate_1": ok(mandate(status)),
        "GET /v1/payment_methods/pm_1": ok(sepa),
        "GET /v1/customers/cus_1": ok(`{"id":"cus_1","metadata":{"wsctl":"${payable.customer.id}"}}`),
      });
      const ended = yield* notify(about("mandate.updated", mandate("active")), answers("inactive"));
      assert.deepStrictEqual(ended.events, [{ _tag: "Lapsed", token: Redacted.make("cus_1|pm_1") }]);
      const going = yield* notify(about("mandate.updated", mandate("inactive")), answers("active"));
      assert.deepStrictEqual(going.events, []);
    }),
  );
});

describe("The balance at Stripe", () => {
  it.effect("is what it can pay out and what is on its way, in each currency", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(stripe, settings, {
        "GET /v1/balance": ok(
          '{"object":"balance","livemode":false,' +
            '"available":[{"amount":666670,"currency":"usd","source_types":{"card":666670}},{"amount":-1200,"currency":"jpy"}],' +
            '"pending":[{"amount":61414,"currency":"usd","source_types":{"card":61414}},{"amount":500,"currency":"eur"}]}',
        ),
      });
      assert.deepStrictEqual(yield* gateway.balance, [
        { available: money(666_670, "USD", 2), total: money(728_084, "USD", 2) },
        { available: money(-1200, "JPY", 0), total: money(-1200, "JPY", 0) },
        { available: money(0, "EUR", 2), total: money(500, "EUR", 2) },
      ]);
    }),
  );
});
