import { assert, layer } from "@effect/vitest";
import { Domain, type Gateway } from "@nmnmcc/wsctl/plugin";
import {
  computer,
  database,
  failureOf,
  holder,
  money,
  ok,
  payable,
  play,
  problemsOf,
  type Reply,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Redacted, Schema } from "effect";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import plugin from "../src/index.ts";
import { mollie } from "../src/Mollie.ts";

const settings = { apiKey: "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM", keepMethods: false };
const keeping = { ...settings, keepMethods: true };

const invoiceId = payable.payableId;
const customerId = holder.id;
const id = "tr_5B8cwPMGnU6qLbRvo7qEZo";
const checkoutPage = "https://www.mollie.com/checkout/select-method/7UhSN1zuXS";

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

/** A payment as Mollie describes it, of $123.45 for the payable unless said otherwise. */
const payment = (fields: Readonly<Record<string, unknown>> = {}): Reply =>
  ok(
    written({
      resource: "payment",
      id,
      mode: "live",
      amount: { value: "123.45", currency: "USD" },
      description: "Invoice 2026-0042",
      sequenceType: "oneoff",
      redirectUrl: payable.returnUrl.href,
      webhookUrl: payable.notifyUrl.href,
      metadata: { wsctl: invoiceId },
      profileId: "pfl_QkEhN94Ba",
      status: "open",
      isCancelable: false,
      createdAt: "2026-11-02T10:00:00+00:00",
      expiresAt: "2026-11-02T10:15:00+00:00",
      _links: {
        self: { href: `https://api.mollie.com/v2/payments/${id}`, type: "application/hal+json" },
        checkout: { href: checkoutPage, type: "text/html" },
      },
      ...fields,
    }),
  );

const refund = (status: string, refundId = "re_4qqhO89gsT") => ({
  resource: "refund",
  id: refundId,
  mode: "live",
  description: "Invoice 2026-0042",
  amount: { currency: "USD", value: "10.00" },
  status,
  metadata: { wsctl: "back-1" },
  paymentId: id,
  createdAt: "2026-11-12T10:00:00+00:00",
});

const chargeback = (reversedAt: string | null) => ({
  resource: "chargeback",
  id: "chb_xFzwUN4ci8HAmSGUACS4J",
  amount: { currency: "USD", value: "123.45" },
  settlementAmount: { currency: "EUR", value: "-112.07" },
  reason: { code: "AC01", description: "Account identifier incorrect (i.e. invalid IBAN)" },
  paymentId: id,
  createdAt: "2026-11-20T10:00:00+00:00",
  reversedAt,
});

const customer = ok(
  `{"resource":"customer","id":"cst_8wmqcHMN4U","mode":"live","name":"Ada","email":"ada@example.com","locale":null,` +
    `"metadata":{"wsctl":"${customerId}"},"createdAt":"2026-11-02T10:00:00+00:00"}`,
);

const mandate = (status = "valid") =>
  ok(
    `{"resource":"mandate","id":"mdt_h3gAaD5zP","mode":"live","status":"${status}","method":"creditcard",` +
      `"details":{"cardHolder":"Ada","cardNumber":"4444","cardLabel":"Mastercard","cardFingerprint":"fp",` +
      `"cardExpiryDate":"2028-05-01"},"mandateReference":null,"signatureDate":"2026-11-02",` +
      `"customerId":"cst_8wmqcHMN4U","createdAt":"2026-11-02T10:00:00+00:00"}`,
  );

const amount = money(123_45, "USD", 2);
const paid: Gateway.Event = { _tag: "Paid", payableId: invoiceId, reference: id, amount, fee: null, kept: null };
const card = {
  token: Redacted.make("cst_8wmqcHMN4U/mdt_h3gAaD5zP"),
  label: "Mastercard •••• 4444",
  expires: "2028-05",
};

/** A notification as Mollie sends it: the name of the payment, as a form, and nothing else. */
const told = (name = id) => ({
  url: new URL("https://my.example.com/api/gateways/mollie/notifications"),
  body: `id=${name}`,
  headers: Headers.fromInput({ "content-type": "application/x-www-form-urlencoded" }),
});

const commandsOf = Effect.map(Array.map(([command]: readonly [string, unknown]) => command));

layer(database())("Mollie", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("sends the customer to its page for the amount, in their language, to come back and to tell wsctl", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(mollie, settings, { "POST /v2/payments": payment() });
      const checkout = yield* gateway.checkout(
        { ...payable, payer: { ...payable.payer, language: "de", country: null } },
        computer,
      );
      assert.deepStrictEqual(checkout, { _tag: "Redirect", url: new URL(checkoutPage) });
      assert.deepStrictEqual(yield* calls, [
        [
          "POST /v2/payments",
          {
            amount: { currency: "USD", value: "123.45" },
            description: "Invoice 2026-0042",
            redirectUrl: "https://my.example.com/invoices/42/return",
            cancelUrl: "https://my.example.com/invoices/42",
            webhookUrl: "https://my.example.com/api/gateways/any/notifications",
            locale: "de_DE",
            metadata: { wsctl: invoiceId },
          },
        ],
      ]);
      const [sent] = yield* received;
      assert.strictEqual(sent?.headers["authorization"], `Bearer ${settings.apiKey}`);
      // Yen have no decimals at Mollie, and Japanese customers read the language of their browser.
      yield* gateway.checkout(
        { ...payable, amount: money(5000, "JPY", 0), payer: { ...payable.payer, language: "ja" } },
        computer,
      );
      const [, [, yen] = []] = yield* calls;
      assert.deepInclude(yen, { amount: { currency: "JPY", value: "5000" } });
      assert.notProperty(yen, "locale");
    }),
  );

  it.effect("begins a series with a customer of its own when it keeps payment methods", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(mollie, keeping, {
        "POST /v2/customers": customer,
        "POST /v2/payments": payment({ sequenceType: "first", customerId: "cst_8wmqcHMN4U" }),
      });
      yield* gateway.checkout({ ...payable, payer: { ...payable.payer, language: "en", country: null } }, computer);
      const [[, made] = [], [, first] = []] = yield* calls;
      assert.deepStrictEqual(made, { name: "Ada", email: "ada@example.com", metadata: { wsctl: customerId } });
      assert.deepInclude(first, { sequenceType: "first", customerId: "cst_8wmqcHMN4U", locale: "en_US" });
    }),
  );

  it.effect("begins no series for somebody who pays for the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(mollie, keeping, { "POST /v2/payments": payment() });
      yield* gateway.checkout({ ...payable, holder: null }, computer);
      const [[, only] = []] = yield* calls;
      assert.notProperty(only, "sequenceType");
      assert.notProperty(only, "customerId");
    }),
  );

  it.effect("tells what a notification names, as Mollie knows it now", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(mollie, settings, {
        [`GET /v2/payments/${id}`]: [
          payment({ status: "paid" }),
          payment({ status: "pending" }),
          payment({ status: "failed", details: { failureReason: "insufficient_funds" } }),
          payment({ status: "expired" }),
          payment({ status: "open" }),
          payment({ status: "paid", metadata: null }),
          payment({ status: "paid", _embedded: { refunds: [refund("refunded"), refund("pending", "re_2")] } }),
          payment({ status: "paid", amountChargedBack: { currency: "USD", value: "123.45" } }),
          payment({ status: "paid", _embedded: { chargebacks: [chargeback(null)] } }),
          payment({ status: "paid", amountChargedBack: { currency: "USD", value: "123.45" } }),
          payment({ status: "paid", _embedded: { chargebacks: [chargeback("2026-12-01T10:00:00+00:00")] } }),
        ],
      });
      const all = yield* Effect.forEach(Array.range(1, 9), () => gateway.notified(told()));
      const takenBack = (state: "lost" | "won"): Gateway.Event => ({
        _tag: "Disputed",
        payment: id,
        reference: "chb_xFzwUN4ci8HAmSGUACS4J",
        amount,
        reason: "AC01",
        state,
        dueBy: null,
        fee: null,
        takesBack: true,
      });
      assert.deepStrictEqual(all, [
        [paid],
        [{ _tag: "Pending", payableId: invoiceId, reference: id }],
        [{ _tag: "Failed", payableId: invoiceId, reference: id, reason: "insufficient_funds", cause: "funds" }],
        [{ _tag: "Failed", payableId: invoiceId, reference: id, reason: "expired", cause: "abandoned" }],
        [],
        // Mollie knows payments that are not of wsctl, such as those of a shop of the operator.
        [],
        [paid, { _tag: "Refunded", payment: id, reference: "re_4qqhO89gsT", amount: money(10_00, "USD", 2) }],
        [paid, takenBack("lost")],
        [paid, takenBack("won")],
      ]);
      const [[, embed] = []] = yield* calls;
      assert.deepStrictEqual(embed, { embed: "refunds" });
      assert.deepInclude(
        Array.map(yield* calls, ([, parameters]) => parameters),
        { embed: "chargebacks" },
      );
    }),
  );

  it.effect("asks about nothing but payments, and takes one that it does not know for nothing", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(mollie, settings, {
        [`GET /v2/payments/${id}`]: {
          status: 404,
          body: '{"status":404,"title":"Not Found","detail":"No payment exists with token tr_5B8cwPMGnU6qLbRvo7qEZo."}',
        },
      });
      assert.deepStrictEqual(yield* gateway.notified(told()), []);
      assert.deepStrictEqual(yield* gateway.notified(told("re_4qqhO89gsT")), []);
      assert.deepStrictEqual(yield* gateway.notified({ ...told(), body: "" }), []);
      assert.strictEqual((yield* failureOf(gateway.notified(told("tr_../customers")))).reason, "Refused");
      assert.deepStrictEqual(yield* commandsOf(calls), [`GET /v2/payments/${id}`]);
    }),
  );

  it.effect("tells where the card is from", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(mollie, settings, {
        [`GET /v2/payments/${id}`]: payment({ status: "paid", details: { cardCountryCode: "BR" } }),
      });
      assert.deepStrictEqual(yield* gateway.notified(told()), [
        { ...paid, cardCountry: Domain.CountryCode.make("BR") },
      ]);
    }),
  );

  it.effect("keeps the mandate that a first payment leaves behind", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(mollie, keeping, {
        [`GET /v2/payments/${id}`]: payment({
          status: "paid",
          sequenceType: "first",
          customerId: "cst_8wmqcHMN4U",
          mandateId: "mdt_h3gAaD5zP",
        }),
        "GET /v2/customers/cst_8wmqcHMN4U/mandates/mdt_h3gAaD5zP": mandate(),
      });
      assert.deepStrictEqual(yield* gateway.notified(told()), [{ ...paid, kept: card }]);
    }),
  );

  it.effect(
    "charges a mandate as a recurring payment without the customer, and once for a request repeated that day",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-11-20T10:00:00Z"));
        const { calls, gateway, received } = yield* play(mollie, keeping, {
          "POST /v2/payments": [
            payment({ status: "paid", sequenceType: "recurring" }),
            payment({ status: "pending", sequenceType: "recurring" }),
          ],
        });
        assert.deepStrictEqual(yield* gateway.charge(payable, card.token, "renewal"), [paid]);
        assert.deepStrictEqual(yield* gateway.charge(payable, card.token, "unscheduled"), [
          { _tag: "Pending", payableId: invoiceId, reference: id },
        ]);
        // A mandate of a first payment is not for a customer who is there, whom Mollie has on its page instead.
        assert.isTrue(gateway.chargesAbsentOnly);
        assert.deepStrictEqual(yield* failureOf(gateway.charge(payable, card.token, "customer")), {
          reason: "Refused",
          detail: "Mollie charges a mandate only without the customer, who pays on its page instead.",
        });
        const [[, body] = []] = yield* calls;
        assert.deepStrictEqual(body, {
          amount: { currency: "USD", value: "123.45" },
          description: "Invoice 2026-0042",
          sequenceType: "recurring",
          customerId: "cst_8wmqcHMN4U",
          mandateId: "mdt_h3gAaD5zP",
          webhookUrl: "https://my.example.com/api/gateways/any/notifications",
          metadata: { wsctl: invoiceId },
        });
        const [sent] = yield* received;
        assert.strictEqual(sent?.headers["idempotency-key"], `charge/${invoiceId}/123.45/2026-11-20`);
        const forged = yield* failureOf(gateway.charge(payable, Redacted.make("cst_1/../payments"), "renewal"));
        assert.strictEqual(forged.reason, "Refused");
      }),
  );

  it.effect("pays back through Mollie, which tells some hours later that it has", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(mollie, settings, {
        [`POST /v2/payments/${id}/refunds`]: ok(written(refund("pending"))),
      });
      assert.deepStrictEqual(yield* gateway.refund(id, money(10_00, "USD", 2), "back-1"), []);
      assert.deepStrictEqual(yield* calls, [
        [
          `POST /v2/payments/${id}/refunds`,
          { amount: { currency: "USD", value: "10.00" }, metadata: { wsctl: "back-1" } },
        ],
      ]);
      const [sent] = yield* received;
      assert.strictEqual(sent?.headers["idempotency-key"], "refund/back-1/10.00");
    }),
  );

  it.effect("tells of a refund that fails after Mollie took it, and of none that is still under way", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(mollie, settings, {
        [`GET /v2/payments/${id}`]: payment({
          status: "paid",
          _embedded: { refunds: [refund("refunded"), refund("failed", "re_2"), refund("processing", "re_3")] },
        }),
      });
      assert.deepStrictEqual(yield* gateway.notified(told()), [
        paid,
        { _tag: "Refunded", payment: id, reference: "re_4qqhO89gsT", amount: money(10_00, "USD", 2) },
        { _tag: "RefundFailed", payment: id, reference: "re_2", reason: "failed" },
      ]);
    }),
  );

  it.effect("revokes a mandate that is forgotten, and takes one that is gone for forgotten", () =>
    Effect.gen(function* () {
      const revoke = "DELETE /v2/customers/cst_8wmqcHMN4U/mandates/mdt_h3gAaD5zP";
      const { calls, gateway } = yield* play(mollie, keeping, {
        [revoke]: [
          { status: 204, body: null },
          {
            status: 410,
            body: '{"status":410,"title":"Gone","detail":"The mandate is no longer available"}',
          },
        ],
      });
      yield* gateway.forget(card.token);
      yield* gateway.forget(card.token);
      assert.deepStrictEqual(yield* commandsOf(calls), [revoke, revoke]);
    }),
  );

  it.effect("keeps a card that it checks with a payment of nothing, for the customer who began it", () =>
    Effect.gen(function* () {
      const first = { sequenceType: "first", customerId: "cst_8wmqcHMN4U", mandateId: "mdt_h3gAaD5zP" };
      const marked = { metadata: { holder: customerId }, amount: { value: "0.00", currency: "USD" } };
      const { calls, gateway } = yield* play(mollie, keeping, {
        "POST /v2/customers": customer,
        "POST /v2/payments": payment({ ...first, ...marked }),
        [`GET /v2/payments/${id}`]: [
          payment({ ...first, ...marked, status: "paid" }),
          payment({ ...first, ...marked, status: "open" }),
          payment({ ...first, ...marked, status: "canceled" }),
          payment({ ...first, status: "paid" }),
        ],
        "GET /v2/customers/cst_8wmqcHMN4U/mandates/mdt_h3gAaD5zP": mandate(),
      });
      const asking: Gateway.Keeping = {
        customer: holder,
        onPage: true,
        currency: amount.currency.code,
        description: "Payment method for Example Hosting",
        returnUrl: new URL("https://my.example.com/api/payment-methods/customer/1/return/mollie"),
        cancelUrl: new URL("https://my.example.com/account/payment-methods"),
        notifyUrl: payable.notifyUrl,
      };
      assert.deepStrictEqual(yield* gateway.keep(asking), {
        _tag: "Redirect",
        url: new URL(checkoutPage),
        held: id,
      });
      const [, [, body] = []] = yield* calls;
      assert.deepStrictEqual(body, {
        amount: { currency: "USD", value: "0.00" },
        description: "Payment method for Example Hosting",
        method: "creditcard",
        sequenceType: "first",
        customerId: "cst_8wmqcHMN4U",
        redirectUrl: "https://my.example.com/api/payment-methods/customer/1/return/mollie",
        cancelUrl: "https://my.example.com/account/payment-methods",
        webhookUrl: "https://my.example.com/api/gateways/any/notifications",
        locale: "en_US",
        metadata: { holder: customerId },
      });
      const kept: Gateway.Event = { _tag: "Kept", customerId, kept: card };
      assert.deepStrictEqual(yield* gateway.kept(holder, {}, id), [kept]);
      // The card is not checked yet: Mollie tells when it is.
      assert.deepStrictEqual(yield* gateway.kept(holder, {}, id), []);
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, id)), {
        reason: "Refused",
        detail: "The card was not checked.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, id)), {
        reason: "Refused",
        detail: "The card is someone else's.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, null)), {
        reason: "Refused",
        detail: "Nothing was begun at Mollie on this visit.",
      });
    }),
  );

  it.effect("keeps nothing without the setting", () =>
    Effect.gen(function* () {
      const { offered } = yield* play(mollie, settings, {});
      assert.isUndefined(offered.keep);
      assert.isUndefined(offered.charge);
    }),
  );

  it.effect("says when it does not accept the key", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(mollie, settings, {
        "GET /v2/methods": {
          status: 401,
          body: '{"status":401,"title":"Unauthorized Request","detail":"Missing authentication, or failed to authenticate"}',
        },
      });
      assert.deepStrictEqual(yield* failureOf(gateway.trial), {
        reason: "Refused",
        detail: "Mollie does not accept the API key.",
      });
    }),
  );
});
