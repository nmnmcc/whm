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
import { Array, Context, Effect, Layer, Redacted } from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import { gocardless } from "../src/GoCardless.ts";
import plugin from "../src/index.ts";

type Event = Gateway.Event;

const settings = { sandbox: false, accessToken: "live_token", webhookSecret: "endpoint-secret" };

const customerId = holder.id;
const invoiceId = payable.payableId;

/** A request for a mandate, as GoCardless describes it, for the payable or for nothing yet. */
const request = (status: string, mandate = "", metadata = `"wsctl":"${customerId}","payable":"${invoiceId}"`) =>
  ok(
    `{"billing_requests":{"id":"BRQ123","created_at":"2026-11-02T10:00:00.000Z","status":"${status}",` +
      `"metadata":{${metadata}},"mandate_request":{"currency":"USD","scheme":"ach","links":{}},` +
      `"links":{"customer":"CU123"${mandate === "" ? "" : `,"mandate_request_mandate":"${mandate}"`}}}}`,
  );

const flow = ok(
  '{"billing_request_flows":{"id":"BRF123","created_at":"2026-11-02T10:00:00.000Z",' +
    '"authorisation_url":"https://pay.gocardless.com/billing/static/flow?id=BRF123",' +
    '"expires_at":"2026-11-09T10:00:00.000Z","links":{"billing_request":"BRQ123"}}}',
);

/** A debit of $123.45 of the payable. */
const payment = (status: string, refunded = 0, metadata = `"wsctl":"${invoiceId}"`) =>
  ok(
    `{"payments":{"id":"PM123","created_at":"2026-11-02T10:00:00.000Z","charge_date":"2026-11-05",` +
      `"amount":12345,"amount_refunded":${refunded},"currency":"USD","description":"Invoice 2026-0042",` +
      `"status":"${status}","metadata":{${metadata}},"links":{"mandate":"MD123","creditor":"CR123"}}}`,
  );

const mandate = (status: string, metadata = `"wsctl":"${customerId}"`) =>
  ok(
    `{"mandates":{"id":"MD123","created_at":"2026-11-02T10:00:00.000Z","status":"${status}","scheme":"ach",` +
      `"next_possible_charge_date":"2026-11-05","metadata":{${metadata}},` +
      `"links":{"customer":"CU123","customer_bank_account":"BA123","creditor":"CR123"}}}`,
  );

const bankAccount = ok(
  '{"customer_bank_accounts":{"id":"BA123","created_at":"2026-11-02T10:00:00.000Z","account_holder_name":"Ada",' +
    '"account_number_ending":"11","bank_name":"BARCLAYS BANK PLC","country_code":"US","currency":"USD",' +
    '"enabled":true,"metadata":{},"links":{"customer":"CU123"}}}',
);

const refund = (status: string) =>
  ok(
    `{"refunds":{"id":"RF123","created_at":"2026-11-12T10:00:00.000Z","amount":1000,"currency":"USD",` +
      `"status":"${status}","metadata":{"wsctl":"back-1"},"links":{"payment":"PM123","mandate":"MD123"}}}`,
  );

/** What GoCardless sent to a bank account, which was to arrive on a day. */
const payoutOf = (id: string, day: string) =>
  `{"id":"${id}","amount":9500,"arrival_date":${day},"created_at":"2026-11-10T10:00:00.000Z","currency":"GBP",` +
  '"deducted_fees":500,"payout_type":"merchant","reference":"GC-7KX2","status":"paid","links":{"creditor":"CR123"}}';

/** Some of what it sent, and where the rest is. */
const payouts = (after: string, ...all: ReadonlyArray<string>) =>
  ok(`{"payouts":[${Array.join(all, ",")}],"meta":{"cursors":{"before":null,"after":${after}},"limit":500}}`);

/** GoCardless refuses to make something twice for the same key, and says what it made. */
const madeAlready: Reply = {
  status: 409,
  body:
    '{"error":{"message":"A resource has already been created with this idempotency key","type":"invalid_state",' +
    '"code":409,"request_id":"0AA","documentation_url":"https://developer.gocardless.com/api-reference#idempotent_creation_conflict",' +
    '"errors":[{"reason":"idempotent_creation_conflict","message":"A resource has already been created with this idempotency key",' +
    '"links":{"conflicting_resource_id":"PM123"}}]}}',
};

const kept: Event = {
  _tag: "Kept",
  customerId,
  kept: { token: Redacted.make("MD123"), label: "BARCLAYS BANK PLC •••• 11", expires: null },
};
const pending: Event = { _tag: "Pending", payableId: invoiceId, reference: "PM123" };
const amount = money(123_45, "USD", 2);
const paid: Event = { _tag: "Paid", payableId: invoiceId, reference: "PM123", amount, fee: null, kept: null };
const takenBack = (reason: string, state: "lost" | "won"): Event => ({
  _tag: "Disputed",
  payment: "PM123",
  reference: "PM123",
  amount,
  reason,
  state,
  dueBy: null,
  fee: null,
  takesBack: true,
});
const refundFailed = (reason: string): Event => ({
  _tag: "RefundFailed",
  payment: "PM123",
  reference: "RF123",
  reason,
});

const mandated = {
  "GET /mandates/MD123": mandate("pending_submission"),
  "GET /customer_bank_accounts/BA123": bankAccount,
};

/** Of what was sent, the commands. */
const commandsOf = Effect.map(Array.map(([command]: readonly [string, unknown]) => command));

/** An event as GoCardless sends it, about one thing. */
const event = (type: string, action: string, links: string, cause = "") =>
  `{"id":"EV123","created_at":"2026-11-05T10:00:00.000Z","resource_type":"${type}","action":"${action}",` +
  `"links":{${links}},"details":{"origin":"bank","cause":"${cause}","description":"Told by the bank."},"metadata":{}}`;

/** A link of an event to what it is about. */
const of = (link: string) => `"${link}":"${link === "payment" ? "PM123" : link === "mandate" ? "MD123" : "X"}"`;

/** A notification of some events, signed as GoCardless signs it. */
const signed = Effect.fnUntraced(function* (events: ReadonlyArray<string>, secret = settings.webhookSecret) {
  const body = `{"events":[${Array.join(events, ",")}],"meta":{"webhook_id":"WB123"}}`;
  const crypto = yield* Layer.build(Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)));
  const mac = Context.get(crypto, Mac.Mac);
  const encoder = new TextEncoder();
  const key = yield* Mac.key(Mac.hmacSha256, encoder.encode(secret));
  const signature = Hex.encode(yield* mac.sign(key, encoder.encode(body)));
  return {
    url: new URL("https://my.example.com/api/gateways/gocardless/notifications"),
    body,
    headers: Headers.fromInput({ "Webhook-Signature": signature }),
  };
});

layer(database())("GoCardless", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("asks the customer on its page for a mandate in the currency of the payable", () =>
    Effect.gen(function* () {
      const { calls, gateway, offered } = yield* play(gocardless, settings, {
        "POST /billing_requests": request("pending"),
        "POST /billing_request_flows": flow,
      });
      const checkout = yield* gateway.checkout(payable, computer);
      assert.deepStrictEqual(checkout, {
        _tag: "Redirect",
        url: new URL("https://pay.gocardless.com/billing/static/flow?id=BRF123"),
      });
      assert.deepStrictEqual(yield* calls, [
        [
          "POST /billing_requests",
          {
            billing_requests: {
              mandate_request: { currency: "USD", metadata: { wsctl: customerId } },
              metadata: { payable: invoiceId, wsctl: customerId },
            },
          },
        ],
        [
          "POST /billing_request_flows",
          {
            billing_request_flows: {
              redirect_uri: "https://my.example.com/invoices/42/return",
              exit_uri: "https://my.example.com/invoices/42",
              prefilled_customer: { email: "ada@example.com" },
              links: { billing_request: "BRQ123" },
            },
          },
        ],
      ]);
      // GoCardless collects in these alone, and has no form on the page of wsctl.
      const currencies: ReadonlyArray<string> | undefined = offered.currencies;
      assert.deepStrictEqual(currencies, ["AUD", "CAD", "DKK", "EUR", "GBP", "NZD", "SEK", "USD"]);
      assert.notProperty(offered, "element");
    }),
  );

  it.effect("takes no mandate from somebody who pays for the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway, offered } = yield* play(gocardless, settings, {});
      assert.isTrue(offered.paysFromKept);
      const { reason } = yield* failureOf(gateway.checkout({ ...payable, holder: null }, computer));
      assert.strictEqual(reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("collects by debit from the mandate that the customer comes back with, which it keeps", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(gocardless, settings, {
        "GET /billing_requests/BRQ123": request("fulfilled", "MD123"),
        ...mandated,
        "POST /payments": payment("pending_submission"),
      });
      const parameters = { billing_request_id: "BRQ123", billing_request_flow_id: "BRF123" };
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [kept, pending]);
      const [, , , [command, body] = []] = yield* calls;
      assert.deepStrictEqual(
        [command, body],
        [
          "POST /payments",
          {
            payments: {
              amount: 12_345,
              currency: "USD",
              description: "Invoice 2026-0042",
              metadata: { wsctl: invoiceId },
              links: { mandate: "MD123" },
            },
          },
        ],
      );
      const sent = Array.findFirst(yield* received, ({ method }) => method === "POST");
      assert.strictEqual(sent._tag === "Some" ? sent.value.headers["idempotency-key"] : undefined, "pay/BRQ123");
      assert.strictEqual(sent._tag === "Some" ? sent.value.headers["gocardless-version"] : undefined, "2015-07-06");
    }),
  );

  it.effect("takes a debit that was made already for a repeated return as it is", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {
        "GET /billing_requests/BRQ123": request("fulfilled", "MD123"),
        ...mandated,
        "POST /payments": madeAlready,
        "GET /payments/PM123": payment("submitted"),
      });
      const events = yield* gateway.returned(payable, { billing_request_id: "BRQ123" });
      assert.deepStrictEqual(events, [kept, pending]);
      assert.include(yield* commandsOf(calls), "GET /payments/PM123");
    }),
  );

  it.effect("waits for a mandate that is not there yet, and refuses one of someone else or for something else", () =>
    Effect.gen(function* () {
      const { gateway: waiting } = yield* play(gocardless, settings, {
        "GET /billing_requests/BRQ123": request("fulfilling"),
      });
      assert.deepStrictEqual(yield* waiting.returned(payable, { billing_request_id: "BRQ123" }), []);
      const { gateway: other } = yield* play(gocardless, settings, {
        "GET /billing_requests/BRQ123": request("fulfilled", "MD123", `"wsctl":"${invoiceId}"`),
      });
      const stranger = yield* failureOf(other.returned(payable, { billing_request_id: "BRQ123" }));
      assert.deepStrictEqual(stranger, { reason: "Refused", detail: "The mandate is for someone else." });
      const { gateway: ours } = yield* play(gocardless, settings, {
        "GET /billing_requests/BRQ123": request("fulfilled", "MD123", `"wsctl":"${customerId}"`),
      });
      const elsewhere = yield* failureOf(ours.returned(payable, { billing_request_id: "BRQ123" }));
      assert.deepStrictEqual(elsewhere, { reason: "Refused", detail: "The mandate is for something else." });
      const named = yield* failureOf(ours.returned(payable, { billing_request_id: "../payments" }));
      assert.strictEqual(named.reason, "Refused");
    }),
  );

  it.effect("tells only what a signed notification is about, as GoCardless knows it now", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(gocardless, settings, {
        "GET /payments/PM123": [
          payment("confirmed"),
          payment("failed"),
          payment("charged_back"),
          payment("paid_out"),
          payment("cancelled"),
          payment("confirmed", 0, ""),
          payment("paid_out"),
        ],
        "GET /mandates/MD123": [mandate("cancelled"), mandate("active"), mandate("pending_submission")],
        "GET /customer_bank_accounts/BA123": bankAccount,
        "GET /billing_requests/BRQ123": request("fulfilled", "MD123", `"wsctl":"${customerId}"`),
        "GET /refunds/RF123": refund("paid"),
      });
      const notifications = [
        // What the event says counts as little as its order: the debit says how it stands.
        event("payments", "paid_out", of("payment")),
        event("payments", "failed", of("payment"), "insufficient_funds"),
        event("payments", "charged_back", of("payment"), "authorisation_disputed"),
        event("payments", "chargeback_cancelled", of("payment"), "payment_confirmed"),
        event("payments", "cancelled", of("payment"), "mandate_cancelled"),
        event("payments", "confirmed", of("payment")),
        event("mandates", "cancelled", of("mandate"), "bank_account_closed"),
        // It was reinstated since.
        event("mandates", "cancelled", of("mandate"), "bank_account_closed"),
        event("mandates", "submitted", of("mandate")),
        event("billing_requests", "fulfilled", '"billing_request":"BRQ123"'),
        event("refunds", "paid", '"refund":"RF123"'),
        event("creditors", "updated", '"creditor":"CR123"'),
      ];
      const told = yield* Effect.forEach(notifications, (one) => Effect.flatMap(signed([one]), gateway.notified));
      assert.deepStrictEqual(told, [
        [paid],
        [
          { _tag: "Failed", payableId: invoiceId, reference: "PM123", reason: "insufficient_funds", cause: "funds" },
          takenBack("insufficient_funds", "lost"),
        ],
        [takenBack("authorisation_disputed", "lost")],
        [paid, takenBack("payment_confirmed", "won")],
        [{ _tag: "Failed", payableId: invoiceId, reference: "PM123", reason: "mandate_cancelled", cause: "closed" }],
        [],
        [{ _tag: "Lapsed", token: Redacted.make("MD123") }],
        [],
        [],
        [kept],
        [{ _tag: "Refunded", payment: "PM123", reference: "RF123", amount: money(10_00, "USD", 2) }],
        [],
      ]);
    }),
  );

  it.effect("tells of a refund that did not reach the customer after GoCardless took the money for it", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(gocardless, settings, {
        "GET /refunds/RF123": [refund("bounced"), refund("funds_returned"), refund("submitted"), refund("bounced")],
        "GET /payments/PM123": [payment("paid_out", 1000), payment("paid_out", 1000), payment("paid_out", 1000, "")],
      });
      const notifications = [
        event("refunds", "failed", '"refund":"RF123"', "refund_failed"),
        event("refunds", "funds_returned", '"refund":"RF123"', "refund_funds_returned"),
        // One that is still on its way has not failed.
        event("refunds", "created", '"refund":"RF123"', "refund_created"),
        // A refund of a payment that is not ours.
        event("refunds", "failed", '"refund":"RF123"', "refund_failed"),
      ];
      const told = yield* Effect.forEach(notifications, (one) => Effect.flatMap(signed([one]), gateway.notified));
      assert.deepStrictEqual(told, [[refundFailed("bounced")], [refundFailed("funds_returned")], [], []]);
    }),
  );

  it.effect("turns away a notification that is not signed with the secret of the endpoint", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {});
      const forged = yield* signed([event("payments", "confirmed", '"payment":"PM123"')], "another-secret");
      assert.deepStrictEqual(yield* failureOf(gateway.notified(forged)), {
        reason: "Refused",
        detail: "The notification is not signed by GoCardless.",
      });
      const unsigned = { ...forged, headers: Headers.empty };
      assert.strictEqual((yield* failureOf(gateway.notified(unsigned))).reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("charges a kept mandate once a day at most, as a debit that fails is not tried again by itself", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-11-20T10:00:00Z"));
      const { calls, gateway, received } = yield* play(gocardless, settings, {
        "POST /payments": payment("pending_submission"),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, Redacted.make("MD123"), "renewal"), [pending]);
      const [[, body] = []] = yield* calls;
      assert.deepInclude(body, {
        payments: {
          amount: 12_345,
          currency: "USD",
          description: "Invoice 2026-0042",
          metadata: { wsctl: invoiceId },
          links: { mandate: "MD123" },
        },
      });
      const [sent] = yield* received;
      assert.strictEqual(sent?.headers["idempotency-key"], `charge/${invoiceId}/12345/2026-11-20`);
    }),
  );

  it.effect("pays back through GoCardless, which tells when the money has gone", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {
        "GET /payments/PM123": payment("paid_out", 500),
        "POST /refunds": refund("created"),
      });
      assert.deepStrictEqual(yield* gateway.refund("PM123", money(10_00, "USD", 2), "back-1"), []);
      const [, [command, body] = []] = yield* calls;
      assert.deepStrictEqual(
        [command, body],
        [
          "POST /refunds",
          {
            refunds: {
              amount: 1000,
              total_amount_confirmation: 1500,
              metadata: { wsctl: "back-1" },
              links: { payment: "PM123" },
            },
          },
        ],
      );
      const euros = yield* failureOf(gateway.refund("PM123", money(10_00, "EUR", 2), "back-2"));
      assert.deepStrictEqual(euros, { reason: "Refused", detail: "The payment was made in USD." });
    }),
  );

  it.effect("cancels a mandate that is forgotten, unless it has ended already", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {
        "GET /mandates/MD123": [mandate("active"), mandate("cancelled")],
        "POST /mandates/MD123/actions/cancel": mandate("cancelled"),
      });
      yield* gateway.forget(Redacted.make("MD123"));
      yield* gateway.forget(Redacted.make("MD123"));
      assert.deepStrictEqual(yield* commandsOf(calls), [
        "GET /mandates/MD123",
        "POST /mandates/MD123/actions/cancel",
        "GET /mandates/MD123",
      ]);
    }),
  );

  it.effect("tells what it sends to the bank, with the payments that are in it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {
        "GET /payouts": [
          payouts('"PO0"', payoutOf("PO123", '"2026-11-12"')),
          payouts("null", payoutOf("PO122", '"2026-10-30"')),
        ],
        "GET /payout_items": ok(
          '{"payout_items":[{"amount":"10000.0","type":"payment_paid_out","taxes":[],"links":{"payment":"PM123"}},' +
            '{"amount":"-500.0","type":"gocardless_fee","taxes":[],"links":{"payment":"PM123"}},' +
            '{"amount":"-100.0","type":"payment_refunded","taxes":[],"links":{"payment":"PM100"}}],' +
            '"meta":{"cursors":{"before":null,"after":null},"limit":500}}',
        ),
      });
      assert.deepStrictEqual(yield* gateway.settlements(Domain.CalendarDate.make("2026-11-01")), [
        {
          reference: "PO123",
          day: Domain.CalendarDate.make("2026-11-12"),
          amount: money(95_00, "GBP", 2),
          statement: "GC-7KX2",
          payments: ["PM123"],
        },
      ]);
      const list = {
        "created_at[gte]": "2026-10-18T00:00:00.000Z",
        payout_type: "merchant",
        status: "paid",
        limit: "500",
      };
      assert.deepStrictEqual(yield* calls, [
        ["GET /payouts", list],
        ["GET /payouts", { ...list, after: "PO0" }],
        ["GET /payout_items", { payout: "PO123", limit: "500" }],
      ]);
    }),
  );

  it.effect("keeps a mandate that a customer gives without paying", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(gocardless, settings, {
        "POST /billing_requests": request("pending", "", `"wsctl":"${customerId}"`),
        "POST /billing_request_flows": flow,
        "GET /billing_requests/BRQ123": [
          request("fulfilled", "MD123", `"wsctl":"${customerId}"`),
          request("cancelled"),
        ],
        ...mandated,
      });
      const keeping = {
        customer: holder,
        onPage: true,
        currency: amount.currency.code,
        description: "Payment method for Example Hosting",
        returnUrl: payable.returnUrl,
        cancelUrl: payable.cancelUrl,
        notifyUrl: payable.notifyUrl,
      };
      assert.strictEqual((yield* gateway.keep(keeping))._tag, "Redirect");
      const [[, body] = []] = yield* calls;
      assert.deepStrictEqual(body, {
        billing_requests: {
          mandate_request: { currency: "USD", metadata: { wsctl: customerId } },
          metadata: { wsctl: customerId },
        },
      });
      assert.deepStrictEqual(yield* gateway.kept(holder, { billing_request_id: "BRQ123" }, null), [kept]);
      const gaveUp = yield* failureOf(gateway.kept(holder, { billing_request_id: "BRQ123" }, null));
      assert.deepStrictEqual(gaveUp, { reason: "Refused", detail: "The customer has given no mandate." });
    }),
  );
});
