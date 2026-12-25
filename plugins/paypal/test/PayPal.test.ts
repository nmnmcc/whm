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
  play,
  problemsOf,
  type Reply,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Exit, Option, Redacted, Schema, String, Struct } from "effect";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import plugin from "../src/index.ts";
import { fromPayPal, paypal, toPayPal } from "../src/PayPal.ts";

const settings = { clientId: "cid", secret: "s3cret", webhookId: "WH-1", sandbox: false, keepMethods: false };

const invoiceId = payable.payableId;
const otherInvoiceId = Option.getOrThrow(Gateway.payableIn("019b3a5e-0000-7000-8000-00000000002b"));

const signIn = "POST /v1/oauth2/token";
const create = "POST /v2/checkout/orders";
const look = "GET /v2/checkout/orders/ORDER1";
const take = "POST /v2/checkout/orders/ORDER1/capture";
const verify = "POST /v1/notifications/verify-webhook-signature";
const payment = "GET /v2/payments/captures/CAP1";
const payBack = "POST /v2/payments/captures/CAP1/refund";

const access = (token: string): Reply => ok(`{"access_token":"${token}","token_type":"Bearer","expires_in":32400}`);
const refusal = (issue: string): Reply => ({
  status: 422,
  body: `{"name":"UNPROCESSABLE_ENTITY","message":"It cannot be done.","details":[{"issue":"${issue}","description":"No."}]}`,
});
const closed: Reply = {
  status: 401,
  body: '{"error":"invalid_token","error_description":"Token signature verification failed"}',
};

/** PayPal with these answers, after it has given a token. */
const open = Effect.fnUntraced(function* (answers: Parameters<typeof play>[2]) {
  const played = yield* play(paypal, settings, { [signIn]: access("tok-1"), ...answers });
  return {
    ...played,
    calls: Effect.map(
      played.calls,
      Array.filter(([command]) => command !== signIn),
    ),
  };
});

const commandsOf = Effect.map(Array.map(([command]: readonly [string, unknown]) => command));

const created = ok(
  '{"id":"ORDER1","status":"PAYER_ACTION_REQUIRED","links":[' +
    '{"href":"https://api-m.paypal.com/v2/checkout/orders/ORDER1","rel":"self","method":"GET"},' +
    '{"href":"https://www.paypal.com/checkoutnow?token=ORDER1","rel":"payer-action","method":"GET"}]}',
);

/** An order with one link. */
const linked = (link: string): Reply => ok(`{"id":"ORDER1","status":"CREATED","links":[${link}]}`);

const sum = (value: string, currency = "USD"): string => `{"currency_code":"${currency}","value":"${value}"}`;

const capture = (status: string, amount = sum("123.45"), custom = `"custom_id":"${invoiceId}",`, fee = sum("3.88")) =>
  `{"id":"CAP1","status":"${status}","amount":${amount},${custom}` +
  `"seller_receivable_breakdown":{"gross_amount":${amount},"paypal_fee":${fee}}}`;

const order = (status: string, captures = "", amount = sum("123.45"), invoice: string = invoiceId): Reply =>
  ok(
    `{"id":"ORDER1","status":"${status}","purchase_units":[{"reference_id":"default","custom_id":"${invoice}",` +
      `"amount":${amount},"payments":{"captures":[${captures}]}}]}`,
  );

const refund = (status: string, amount = sum("10.00"), details = ""): string =>
  `{"id":"REF1","status":"${status}","amount":${amount},${details}"links":[` +
  '{"rel":"self","href":"https://api.paypal.com/v2/payments/refunds/REF1"},' +
  '{"rel":"up","href":"https://api.paypal.com/v2/payments/captures/CAP1"}]}';

const paid: Gateway.Event = {
  _tag: "Paid",
  payableId: invoiceId,
  reference: "CAP1",
  amount: money(123_45, "USD", 2),
  fee: money(3_88, "USD", 2),
  kept: null,
};

const pending: Gateway.Event = { _tag: "Pending", payableId: invoiceId, reference: "CAP1" };
const declined: Gateway.Event = { _tag: "Failed", payableId: invoiceId, reference: "CAP1", reason: "DECLINED" };

const refunded: Gateway.Event = {
  _tag: "Refunded",
  payment: "CAP1",
  reference: "REF1",
  amount: money(10_00, "USD", 2),
};

layer(database())("PayPal", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it("takes payments online, and names the events of the webhook above its ID", () => {
    assert.strictEqual(paypal.means, "online");
    assert.deepStrictEqual(paypal.notifications, {
      events: [
        "PAYMENT.CAPTURE.COMPLETED",
        "PAYMENT.CAPTURE.PENDING",
        "PAYMENT.CAPTURE.DENIED",
        "PAYMENT.CAPTURE.DECLINED",
        "PAYMENT.CAPTURE.REFUNDED",
        "PAYMENT.REFUND.FAILED",
        "CUSTOMER.DISPUTE.CREATED",
        "CUSTOMER.DISPUTE.UPDATED",
        "CUSTOMER.DISPUTE.RESOLVED",
      ],
      before: "webhookId",
    });
  });

  it.effect("sends the customer to a page of PayPal", () =>
    Effect.gen(function* () {
      const { calls, gateway, offered, received } = yield* open({ [create]: created });
      // No form of PayPal is on the page, and PayPal itself refuses a currency that the account does not take.
      assert.isUndefined(offered.element);
      assert.isUndefined(offered.currencies);
      assert.deepStrictEqual(yield* gateway.checkout(payable, computer), {
        _tag: "Redirect",
        url: new URL("https://www.paypal.com/checkoutnow?token=ORDER1"),
      });
      assert.deepStrictEqual(yield* calls, [
        [
          create,
          {
            intent: "CAPTURE",
            purchase_units: [
              {
                custom_id: invoiceId,
                invoice_id: "2026-0042",
                description: "Invoice 2026-0042",
                amount: { currency_code: "USD", value: "123.45" },
              },
            ],
            payment_source: {
              paypal: {
                experience_context: {
                  locale: "en-US",
                  return_url: "https://my.example.com/invoices/42/return",
                  cancel_url: "https://my.example.com/invoices/42",
                  user_action: "PAY_NOW",
                  shipping_preference: "NO_SHIPPING",
                },
              },
            },
          },
        ],
      ]);
      const [first, second] = yield* received;
      assert.strictEqual(first?.url.href, "https://api-m.paypal.com/v1/oauth2/token");
      assert.strictEqual(first?.headers["authorization"], "Basic Y2lkOnMzY3JldA==");
      assert.strictEqual(first?.body, "grant_type=client_credentials");
      assert.strictEqual(second?.headers["authorization"], "Bearer tok-1");
      assert.strictEqual(second?.headers["prefer"], "return=representation");
      assert.match(second?.headers["paypal-request-id"] ?? "", /^[0-9a-f]{32}$/);
      assert.isTrue(first?.isVerified);
      assert.isTrue(second?.isVerified);
    }),
  );

  it.effect("speaks to the sandbox if it is told to", () =>
    Effect.gen(function* () {
      const { open: reopen, received } = yield* open({ [create]: created });
      const gateway = yield* reopen({ ...settings, sandbox: true });
      yield* gateway.checkout(payable, computer);
      assert.deepStrictEqual(
        Array.map(yield* received, ({ url }) => url.host),
        ["api-m.sandbox.paypal.com", "api-m.sandbox.paypal.com"],
      );
    }),
  );

  it.effect("makes a new order each time that the customer goes to pay", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open({ [create]: created });
      yield* gateway.checkout(payable, computer);
      yield* TestClock.adjust("1 minute");
      yield* gateway.checkout(payable, computer);
      const [, first, second] = Array.map(yield* received, ({ headers }) => headers["paypal-request-id"]);
      assert.notStrictEqual(first, second);
    }),
  );

  it.effect("asks for the amount as PayPal writes it, and for no other", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({ [create]: created });
      yield* gateway.checkout({ ...payable, amount: money(5000, "JPY", 0) }, computer);
      yield* gateway.checkout({ ...payable, amount: money(100_000, "HUF", 2) }, computer);
      const { reason } = yield* failureOf(gateway.checkout({ ...payable, amount: money(100_050, "HUF", 2) }, computer));
      assert.strictEqual(reason, "Refused");
      const [[, yen] = [], [, forint] = [], ...others] = yield* calls;
      assert.deepNestedInclude(yen, { "purchase_units[0].amount": { currency_code: "JPY", value: "5000" } });
      assert.deepNestedInclude(forint, { "purchase_units[0].amount": { currency_code: "HUF", value: "1000" } });
      assert.lengthOf(others, 0);
    }),
  );

  it.effect("shows its page in the language of the customer", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open({ [create]: created });
      const languages: ReadonlyArray<Domain.Language> = ["zh-Hans", "zh-Hant", "ja", "de", "fr", "pt-BR"];
      yield* Effect.forEach(languages, (language) =>
        gateway.checkout({ ...payable, payer: { ...payable.payer, language } }, computer),
      );
      yield* gateway.checkout(
        {
          ...payable,
          description: "發票 2026-0042",
          payer: { ...payable.payer, language: "zh-Hant", country: Domain.CountryCode.make("HK") },
        },
        computer,
      );
      const [, ...orders] = Array.map(yield* received, Struct.get("body"));
      const locales = ["zh-CN", "zh-TW", "ja-JP", "de-DE", "fr-FR", "pt-BR", "zh-HK"];
      yield* Effect.forEach(Array.zip(orders, locales), ([body, locale]) =>
        Effect.sync(() => assert.include(body, `"locale":"${locale}"`)),
      );
      assert.include(orders[6], "發票 2026-0042");
    }),
  );

  it.effect("takes the address of the page under its older name, and only with https", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [create]: [
          linked('{"href":"https://www.paypal.com/checkoutnow?token=ORDER1","rel":"approve"}'),
          linked('{"href":"http://www.paypal.com/checkoutnow?token=ORDER1","rel":"approve"}'),
          linked('{"href":"https://api-m.paypal.com/v2/checkout/orders/ORDER1","rel":"self"}'),
        ],
      });
      assert.deepStrictEqual(yield* gateway.checkout(payable, computer), {
        _tag: "Redirect",
        url: new URL("https://www.paypal.com/checkoutnow?token=ORDER1"),
      });
      assert.strictEqual((yield* failureOf(gateway.checkout(payable, computer))).reason, "Unreachable");
      assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
        reason: "Unreachable",
        detail: "PayPal does not say where the customer can pay.",
      });
    }),
  );

  it.effect("is tried with its notifications, which have to be of the same account", () =>
    Effect.gen(function* () {
      const webhook = "GET /v1/notifications/webhooks/WH-1";
      const { calls, gateway } = yield* open({ [webhook]: ok('{"id":"WH-1","url":"https://example.com"}') });
      yield* gateway.trial;
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        [webhook],
      );
      const { gateway: strange } = yield* open({
        [webhook]: { status: 404, body: '{"name":"INVALID_RESOURCE_ID","message":"Invalid resource ID"}' },
      });
      assert.deepInclude(yield* Effect.flip(strange.trial), { reason: "Refused" });
    }),
  );

  it.effect("says why PayPal refuses", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [create]: [
          refusal("CURRENCY_NOT_SUPPORTED"),
          { status: 403, body: '{"name":"NOT_AUTHORIZED","message":"Authorization failed."}' },
          { status: 503, body: '{"name":"SERVICE_UNAVAILABLE","message":"Service Unavailable."}' },
          { status: 502, body: "<html>" },
        ],
      });
      const failure = failureOf(gateway.checkout(payable, computer));
      assert.deepStrictEqual(yield* failure, { reason: "Refused", detail: "CURRENCY_NOT_SUPPORTED: No." });
      assert.deepStrictEqual(yield* failure, { reason: "Refused", detail: "Authorization failed." });
      assert.deepStrictEqual(yield* failure, { reason: "Unreachable", detail: "Service Unavailable." });
      assert.strictEqual((yield* failure).reason, "Unreachable");
    }),
  );
});

layer(database())("Signing in at PayPal", (it) => {
  it.effect("happens once for as long as the token is valid", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* play(paypal, settings, {
        [signIn]: [access("tok-1"), access("tok-2")],
        [create]: created,
      });
      yield* gateway.checkout(payable, computer);
      yield* TestClock.adjust("32339 seconds");
      yield* gateway.checkout(payable, computer);
      yield* TestClock.adjust("1 second");
      yield* gateway.checkout(payable, computer);
      assert.deepStrictEqual(
        Array.map(yield* received, ({ headers, url }) => [url.pathname, headers["authorization"]]),
        [
          ["/v1/oauth2/token", "Basic Y2lkOnMzY3JldA=="],
          ["/v2/checkout/orders", "Bearer tok-1"],
          ["/v2/checkout/orders", "Bearer tok-1"],
          ["/v1/oauth2/token", "Basic Y2lkOnMzY3JldA=="],
          ["/v2/checkout/orders", "Bearer tok-2"],
        ],
      );
    }),
  );

  it.effect("is for one account", () =>
    Effect.gen(function* () {
      const {
        calls,
        gateway,
        open: reopen,
      } = yield* play(paypal, settings, {
        [signIn]: access("tok-1"),
        [create]: created,
      });
      yield* gateway.checkout(payable, computer);
      const other = yield* reopen({ ...settings, secret: "other" });
      yield* other.checkout(payable, computer);
      assert.deepStrictEqual(yield* commandsOf(calls), [signIn, create, signIn, create]);
    }),
  );

  it.effect("happens again if PayPal does not know the token any more, but not for ever", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(paypal, settings, {
        [signIn]: [access("tok-1"), access("tok-2"), access("tok-3")],
        [create]: [closed, created, closed],
      });
      yield* gateway.checkout(payable, computer);
      assert.deepStrictEqual(yield* commandsOf(calls), [signIn, create, signIn, create]);
      const [, , , again] = yield* received;
      assert.strictEqual(again?.headers["authorization"], "Bearer tok-2");

      assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
        reason: "Refused",
        detail: "Token signature verification failed",
      });
      assert.lengthOf(yield* calls, 7);
    }),
  );

  it.effect("is tried again after it has failed, and tells no secret", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(paypal, settings, {
        [signIn]: [
          { status: 401, body: '{"error":"invalid_client","error_description":"Client Authentication failed"}' },
          access("tok-1"),
        ],
        [create]: created,
      });
      assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
        reason: "Refused",
        detail: "Client Authentication failed",
      });
      yield* gateway.checkout(payable, computer);
    }),
  );
});

layer(database())("Coming back from PayPal", (it) => {
  const parameters = { token: "ORDER1", PayerID: "PAYER" };

  it.effect("takes the money that the customer has approved", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        [look]: order("APPROVED"),
        [take]: order("COMPLETED", capture("COMPLETED")),
      });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [paid]);
      assert.deepStrictEqual(yield* commandsOf(calls), [look, take]);
    }),
  );

  it.effect("reports the payment again if the customer loads the page again", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({ [look]: order("COMPLETED", capture("COMPLETED")) });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [paid]);
      assert.deepStrictEqual(yield* commandsOf(calls), [look]);
    }),
  );

  it.effect("reports the payment if another request was quicker to take it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        [look]: [order("APPROVED"), order("COMPLETED", capture("COMPLETED"))],
        [take]: refusal("ORDER_ALREADY_CAPTURED"),
      });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [paid]);
      assert.deepStrictEqual(yield* commandsOf(calls), [look, take, look]);
    }),
  );

  it.effect("takes the amount in the decimals of the operator", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [look]: order("APPROVED", "", sum("1000.00", "HUF")),
        [take]: order("COMPLETED", capture("COMPLETED", sum("1000", "HUF")), sum("1000.00", "HUF")),
      });
      const events = yield* gateway.returned({ ...payable, amount: money(1000, "HUF", 0) }, parameters);
      assert.deepStrictEqual(events, [{ ...paid, amount: money(100_000, "HUF", 2), fee: null }]);
    }),
  );

  it.effect("tells what PayPal took, even if it is not what was asked for", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [look]: order("APPROVED"),
        [take]: order("COMPLETED", capture("COMPLETED", sum("100.00"))),
      });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [
        { ...paid, amount: money(100_00, "USD", 2) },
      ]);
    }),
  );

  it.effect("takes nothing if the order is not for this invoice and this amount", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        [look]: [
          order("APPROVED", "", sum("123.45"), otherInvoiceId),
          order("COMPLETED", capture("COMPLETED"), sum("123.45"), otherInvoiceId),
          order("APPROVED", "", sum("1.00")),
          order("APPROVED", "", sum("123.45", "EUR")),
        ],
      });
      const failure = failureOf(gateway.returned(payable, parameters));
      const isOther = { reason: "Refused", detail: "The payment is for something else." } as const;
      const differs = {
        reason: "Refused",
        detail: "The customer approved another amount than is left to pay.",
      } as const;
      assert.deepStrictEqual(yield* Effect.replicateEffect(failure, 4), [isOther, isOther, differs, differs]);
      assert.deepStrictEqual(yield* commandsOf(calls), [look, look, look, look]);
    }),
  );

  it.effect("reports nothing while the payment is pending or not approved", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [look]: [order("APPROVED"), order("PAYER_ACTION_REQUIRED")],
        [take]: order("COMPLETED", capture("PENDING")),
      });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [pending]);
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), []);
    }),
  );

  it.effect("fails if PayPal does not take the money", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [look]: order("APPROVED"),
        [take]: [refusal("INSTRUMENT_DECLINED"), order("COMPLETED", capture("DECLINED"))],
      });
      const failure = failureOf(gateway.returned(payable, parameters));
      assert.deepStrictEqual(yield* failure, { reason: "Refused", detail: "INSTRUMENT_DECLINED: No." });
      assert.deepStrictEqual(yield* gateway.returned(payable, parameters), [declined]);
    }),
  );

  it.effect("does not guess an amount that makes no sense", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({ [look]: order("APPROVED", "", sum("12.345")) });
      assert.strictEqual((yield* failureOf(gateway.returned(payable, parameters))).reason, "Unreachable");
    }),
  );

  it.effect("is refused for a name that is none", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open({});
      const names = [{}, { token: "" }, { token: "../../v1/x" }, { token: "ORDER1?fields=x" }];
      yield* Effect.forEach(names, (name) =>
        Effect.gen(function* () {
          assert.strictEqual((yield* failureOf(gateway.returned(payable, name))).reason, "Refused");
        }),
      );
      assert.deepStrictEqual(yield* received, []);
    }),
  );
});

/** Where notifications of PayPal arrive. */
const arrival = new URL("https://my.example.com/api/gateways/paypal/notifications");

/** A notification, with spaces as PayPal might have put them. */
const about = (type: string, resource: string) => ({
  url: arrival,
  headers: Headers.fromInput({
    "Paypal-Auth-Algo": "SHA256withRSA",
    "Paypal-Cert-Url": "https://api.paypal.com/v1/notifications/certs/CERT-1",
    "Paypal-Transmission-Id": "T-1",
    "Paypal-Transmission-Sig": "good",
    "Paypal-Transmission-Time": "2026-12-19T10:00:00Z",
  }),
  body: `{"id":"WH-EV-1","event_version":"1.0","event_type":"${type}",  "summary":"a & b <c> 1.0","resource":${resource}}`,
});

const genuine = { [verify]: ok('{"verification_status":"SUCCESS"}') };
const foreign = "";

layer(database())("Notifications of PayPal", (it) => {
  it.effect("report a payment after PayPal has confirmed the signature of what arrived", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* open(genuine);
      const notification = about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED"));
      assert.deepStrictEqual(yield* gateway.notified(notification), [paid]);

      const [[command, asked] = []] = yield* calls;
      assert.strictEqual(command, verify);
      assert.deepInclude(asked, {
        auth_algo: "SHA256withRSA",
        cert_url: "https://api.paypal.com/v1/notifications/certs/CERT-1",
        transmission_id: "T-1",
        transmission_sig: "good",
        transmission_time: "2026-12-19T10:00:00Z",
        webhook_id: "WH-1",
      });
      // Not a space of it may differ, or the signature would not fit.
      const [, request] = yield* received;
      assert.isTrue(String.endsWith(`"webhook_event":${notification.body}}`)(request?.body ?? ""));
    }),
  );

  it.effect("are refused if PayPal did not sign them", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({ [verify]: ok('{"verification_status":"FAILURE"}') });
      const notification = about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED"));
      assert.deepStrictEqual(yield* failureOf(gateway.notified(notification)), {
        reason: "Refused",
        detail: "The notification is not signed by PayPal.",
      });
    }),
  );

  it.effect("are refused without a signature, before PayPal is asked", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open(genuine);
      const { body, headers } = about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED"));
      const unsigned = [Headers.empty, Headers.remove(headers, "paypal-transmission-sig")];
      yield* Effect.forEach([...unsigned, Headers.set(headers, "paypal-transmission-sig", "")], (others) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* failureOf(gateway.notified({ url: arrival, body, headers: others })), {
            reason: "Refused",
            detail: "The notification is not signed.",
          });
        }),
      );
      assert.deepStrictEqual(yield* received, []);
    }),
  );

  it.effect("cannot change what PayPal is asked", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open(genuine);
      const { headers } = about("", "{}");
      const bodies = ['{"id":', "", '{"event_type":"X"},"webhook_id":"WH-2","x":{}'];
      yield* Effect.forEach(bodies, (body) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* failureOf(gateway.notified({ url: arrival, body, headers })), {
            reason: "Unreachable",
            detail: "The notification makes no sense.",
          });
        }),
      );
      assert.deepStrictEqual(yield* received, []);
    }),
  );

  it.effect("report nothing that is not ours, not done or of no interest", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({ ...genuine, [payment]: ok(capture("COMPLETED")) });
      const notifications = [
        about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED", sum("123.45"), foreign)),
        about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED", sum("123.45"), '"custom_id":"42",')),
        about("PAYMENT.CAPTURE.REFUNDED", refund("PENDING")),
        about("CHECKOUT.ORDER.APPROVED", '{"id":"ORDER1"}'),
      ];
      const events = yield* Effect.forEach(notifications, gateway.notified);
      assert.deepStrictEqual(Array.flatten(events), []);
    }),
  );

  it.effect("report a payment that waits for a bank, and one that did not go through", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open(genuine);
      const notifications = [
        about("PAYMENT.CAPTURE.PENDING", capture("PENDING")),
        about("PAYMENT.CAPTURE.DENIED", capture("DECLINED")),
        about("PAYMENT.CAPTURE.DECLINED", capture("DECLINED")),
        about("PAYMENT.CAPTURE.PENDING", capture("PENDING", sum("123.45"), foreign)),
      ];
      const events = yield* Effect.forEach(notifications, gateway.notified);
      assert.deepStrictEqual(events, [[pending], [declined], [declined], []]);
    }),
  );

  it.effect("tell no fee that is in another currency than the payment", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open(genuine);
      const resource = capture("COMPLETED", sum("5000", "JPY"), undefined, sum("3.88"));
      assert.deepStrictEqual(yield* gateway.notified(about("PAYMENT.CAPTURE.COMPLETED", resource)), [
        { ...paid, amount: money(5000, "JPY", 0), fee: null },
      ]);
    }),
  );

  it.effect("do not let an amount pass that makes no sense", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open(genuine);
      const notification = about("PAYMENT.CAPTURE.COMPLETED", capture("COMPLETED", sum("1e3")));
      assert.strictEqual((yield* failureOf(gateway.notified(notification))).reason, "Unreachable");
    }),
  );

  it.effect("report a refund of one of our payments", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        ...genuine,
        [payment]: [ok(capture("PARTIALLY_REFUNDED")), ok(capture("REFUNDED", sum("123.45"), foreign))],
      });
      const notification = about("PAYMENT.CAPTURE.REFUNDED", refund("COMPLETED"));
      assert.deepStrictEqual(yield* gateway.notified(notification), [refunded]);
      assert.deepStrictEqual(yield* gateway.notified(notification), []);
      assert.deepStrictEqual(yield* commandsOf(calls), [verify, payment, verify, payment]);
    }),
  );

  it.effect("report a refund that PayPal took and then did not pay, saying why if PayPal does", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        ...genuine,
        [payment]: [
          ok(capture("COMPLETED")),
          ok(capture("COMPLETED")),
          ok(capture("COMPLETED", sum("123.45"), foreign)),
        ],
      });
      const failed = about(
        "PAYMENT.REFUND.FAILED",
        refund("FAILED", sum("10.00"), '"status_details":{"reason":"ECHECK"},'),
      );
      const notPaid = { _tag: "RefundFailed", payment: "CAP1", reference: "REF1" } as const;
      assert.deepStrictEqual(yield* gateway.notified(failed), [{ ...notPaid, reason: "FAILED: ECHECK" }]);
      assert.deepStrictEqual(yield* gateway.notified(about("PAYMENT.CAPTURE.REFUNDED", refund("CANCELLED"))), [
        { ...notPaid, reason: "CANCELLED" },
      ]);
      assert.deepStrictEqual(yield* gateway.notified(failed), []);
      assert.deepStrictEqual(yield* commandsOf(calls), [verify, payment, verify, payment, verify, payment]);
    }),
  );

  it.effect("do not let a refund pass that belongs to nothing", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open(genuine);
      const resource = `{"id":"REF1","status":"COMPLETED","amount":${sum("1.00")},"links":[]}`;
      assert.deepStrictEqual(yield* failureOf(gateway.notified(about("PAYMENT.CAPTURE.REFUNDED", resource))), {
        reason: "Unreachable",
        detail: "The refund does not say what it belongs to.",
      });
    }),
  );
});

layer(database())("Refunds through PayPal", (it) => {
  const amount = money(10_00, "USD", 2);

  it.effect("pay the amount back, once for the same key", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* open({ [payBack]: { status: 201, body: refund("COMPLETED") } });
      assert.deepStrictEqual(yield* gateway.refund("CAP1", amount, "key"), [refunded]);
      yield* gateway.refund("CAP1", amount, "key");
      yield* gateway.refund("CAP1", amount, "other");
      const [[command, asked] = []] = yield* calls;
      assert.strictEqual(command, payBack);
      assert.deepStrictEqual(asked, { amount: { currency_code: "USD", value: "10.00" } });
      // PayPal tells by this name that it has already done what it is asked to.
      const [, first, same, other] = Array.map(yield* received, ({ headers }) => headers["paypal-request-id"]);
      assert.match(first ?? "", /^[0-9a-f]{32}$/);
      assert.strictEqual(same, first);
      assert.notStrictEqual(other, first);
    }),
  );

  it.effect("report nothing while they are pending, and fail if PayPal does", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        [payBack]: [ok(refund("PENDING")), ok(refund("FAILED")), refusal("REFUND_AMOUNT_EXCEEDED")],
      });
      const attempt = gateway.refund("CAP1", amount, "key");
      assert.deepStrictEqual(yield* attempt, []);
      assert.deepStrictEqual(yield* failureOf(attempt), { reason: "Refused", detail: "The refund is FAILED." });
      assert.deepStrictEqual(yield* failureOf(attempt), { reason: "Refused", detail: "REFUND_AMOUNT_EXCEEDED: No." });
    }),
  );

  it.effect("are refused for a name that is none, and for an amount that PayPal cannot pay", () =>
    Effect.gen(function* () {
      const { gateway, received } = yield* open({});
      assert.strictEqual((yield* failureOf(gateway.refund("CAP1/../../x", amount, "key"))).reason, "Refused");
      const { reason } = yield* failureOf(gateway.refund("CAP1", money(150, "TWD", 2), "key"));
      assert.strictEqual(reason, "Refused");
      assert.deepStrictEqual(yield* received, []);
    }),
  );
});

/** A dispute as PayPal describes it, about the payment `CAP1`. */
const dispute = (status: string, outcome = "") =>
  `{"dispute_id":"PP-D-1","create_time":"2026-11-02T10:00:00.000Z","update_time":"2026-11-03T10:00:00.000Z",` +
  `"disputed_transactions":[{"seller_transaction_id":"CAP1"}],"reason":"MERCHANDISE_OR_SERVICE_NOT_RECEIVED",` +
  `"status":"${status}","dispute_amount":${sum("123.45")},"seller_response_due_date":"2026-11-12T10:00:00.000Z",` +
  `${outcome === "" ? "" : `"dispute_outcome":{"outcome_code":"${outcome}"},`}"dispute_life_cycle_stage":"INQUIRY",` +
  `"links":[{"href":"https://api-m.paypal.com/v1/customer/disputes/PP-D-1","rel":"self","method":"GET"}]}`;

const showDispute = "GET /v1/customer/disputes/PP-D-1";

layer(database())("Disputes at PayPal", (it) => {
  it.effect("are reported as PayPal tells them when it is asked, and are answered at PayPal", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        ...genuine,
        [showDispute]: [
          ok(dispute("WAITING_FOR_SELLER_RESPONSE")),
          ok(dispute("UNDER_REVIEW")),
          ok(dispute("RESOLVED", "RESOLVED_BUYER_FAVOUR")),
          ok(dispute("RESOLVED", "RESOLVED_WITH_PAYOUT")),
        ],
        [payment]: ok(capture("COMPLETED")),
      });
      // What the notification says of the dispute does not count.
      const notification = about("CUSTOMER.DISPUTE.UPDATED", dispute("RESOLVED", "RESOLVED_SELLER_FAVOUR"));
      const told = yield* Effect.forEach([1, 2, 3, 4], () => gateway.notified(notification));
      const disputed: Gateway.Event = {
        _tag: "Disputed",
        payment: "CAP1",
        reference: "PP-D-1",
        amount: money(123_45, "USD", 2),
        reason: "MERCHANDISE_OR_SERVICE_NOT_RECEIVED",
        state: "answer",
        dueBy: DateTime.makeUnsafe("2026-11-12T10:00:00.000Z"),
        fee: null,
        takesBack: false,
      };
      assert.deepStrictEqual(told, [
        [disputed],
        [{ ...disputed, state: "waits", dueBy: null }],
        [{ ...disputed, state: "lost", dueBy: null }],
        [{ ...disputed, state: "won", dueBy: null }],
      ]);
      assert.deepStrictEqual(Array.take(yield* commandsOf(calls), 3), [verify, showDispute, payment]);
      assert.strictEqual(gateway.disputesPage.href, "https://www.paypal.com/disputes");
    }),
  );

  it.effect("of payments that are not ours are no news", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        ...genuine,
        [showDispute]: ok(dispute("WAITING_FOR_SELLER_RESPONSE")),
        [payment]: ok(capture("COMPLETED", sum("123.45"), foreign)),
      });
      const notification = about("CUSTOMER.DISPUTE.CREATED", dispute("WAITING_FOR_SELLER_RESPONSE"));
      assert.deepStrictEqual(yield* gateway.notified(notification), []);
    }),
  );
});

layer(database())("The balance at PayPal", (it) => {
  it.effect("is what it holds in each currency, and what of it is available if it tells that", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* open({
        "GET /v1/reporting/balances": ok(
          `{"balances":[{"currency":"USD","primary":true,"total_balance":${sum("1250.00")},` +
            `"available_balance":${sum("1000.00")},"withheld_balance":${sum("250.00")}},` +
            `{"currency":"JPY","total_balance":${sum("3000", "JPY")}}],` +
            '"account_id":"ABCDEFGHIJKLM","as_of_time":"2026-12-21T08:00:00Z","last_refresh_time":"2026-12-21T07:00:00Z"}',
        ),
      });
      const payout = { _tag: "ByHand" as const };
      assert.deepStrictEqual(yield* gateway.balance, {
        balances: [
          {
            available: money(1000_00, "USD", 2),
            inTransit: null,
            held: money(250_00, "USD", 2),
            total: money(1250_00, "USD", 2),
            payout,
          },
          { available: null, inTransit: null, held: null, total: money(3000, "JPY", 0), payout },
        ],
        movements: [],
      });
      assert.deepStrictEqual(yield* commandsOf(calls), ["GET /v1/reporting/balances"]);
    }),
  );

  it.effect("is not told if the app may not ask for it", () =>
    Effect.gen(function* () {
      const { gateway } = yield* open({
        "GET /v1/reporting/balances": {
          status: 403,
          body: '{"name":"NOT_AUTHORIZED","message":"Authorization failed due to insufficient permissions."}',
        },
      });
      const failure = yield* Effect.flip(gateway.balance);
      assert.include(failure.detail, "insufficient permissions");
    }),
  );
});

/** A setup token as PayPal describes it, for a customer of wsctl. */
const setupToken = (status: string, owner: string = holder.id): Reply =>
  ok(
    `{"id":"5C991763VB2771612","customer":{"id":"customer_4029352050","merchant_customer_id":"${owner}"},` +
      `"status":"${status}","payment_source":{"paypal":{"description":"Description for PayPal to be shown to PayPal payer",` +
      '"usage_pattern":"RECURRING_PREPAID","usage_type":"MERCHANT","customer_type":"CONSUMER"}},"links":[' +
      '{"href":"https://www.sandbox.paypal.com/agreements/approve?approval_session_id=5C991763VB2771612","rel":"approve","method":"GET"},' +
      '{"href":"https://api-m.sandbox.paypal.com/v3/vault/setup-tokens/5C991763VB2771612","rel":"self","method":"GET"}]}',
  );

layer(database())("Keeping PayPal accounts", (it) => {
  const keeping = { ...settings, keepMethods: true };
  const vault = "https://uri.paypal.com/services/vault/payment-tokens/readwrite";
  const setUp = "POST /v3/vault/setup-tokens";
  const lookUp = "GET /v3/vault/setup-tokens/5C991763VB2771612";
  const make = "POST /v3/vault/payment-tokens";

  const paymentToken = ok(
    '{"id":"jwgvx8k","customer":{"id":"customer_4029352050"},"payment_source":{"paypal":{' +
      '"usage_type":"MERCHANT","customer_type":"CONSUMER","email_address":"ada@example.com","payer_id":"ZNLRVBF8QD9LE"}},' +
      '"links":[{"rel":"self","href":"https://api-m.sandbox.paypal.com/v3/vault/payment-tokens/jwgvx8k","method":"GET"}]}',
  );

  /** PayPal with these answers, after it has given a token that may use the vault. */
  const openKeeping = Effect.fnUntraced(function* (answers: Parameters<typeof play>[2], scope = vault) {
    const played = yield* play(paypal, keeping, {
      [signIn]: ok(`{"scope":"${scope}","access_token":"tok-1","token_type":"Bearer","expires_in":32400}`),
      ...answers,
    });
    return {
      ...played,
      calls: Effect.map(
        played.calls,
        Array.filter(([command]) => command !== signIn),
      ),
    };
  });

  it.effect("sends the customer to PayPal to approve the account, and holds what they approve", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* openKeeping({ [setUp]: setupToken("PAYER_ACTION_REQUIRED") });
      assert.isTrue(gateway.keepsFromHolder);
      const begun = yield* gateway.keep({
        customer: { ...holder, language: "ja", country: Domain.CountryCode.make("JP") },
        onPage: false,
        currency: payable.amount.currency.code,
        description: "Payment method for Example Hosting",
        returnUrl: new URL("https://my.example.com/payment-methods/back"),
        cancelUrl: new URL("https://my.example.com/payment-methods"),
        notifyUrl: payable.notifyUrl,
      });
      assert.deepStrictEqual(begun, {
        _tag: "Redirect",
        url: new URL("https://www.sandbox.paypal.com/agreements/approve?approval_session_id=5C991763VB2771612"),
        held: "5C991763VB2771612",
      });
      assert.deepStrictEqual(yield* calls, [
        [
          setUp,
          {
            customer: { merchant_customer_id: holder.id },
            payment_source: {
              paypal: {
                usage_pattern: "RECURRING_PREPAID",
                usage_type: "MERCHANT",
                permit_multiple_payment_tokens: false,
                experience_context: {
                  locale: "ja-JP",
                  return_url: "https://my.example.com/payment-methods/back",
                  cancel_url: "https://my.example.com/payment-methods",
                  shipping_preference: "NO_SHIPPING",
                },
              },
            },
          },
        ],
      ]);
    }),
  );

  it.effect("keeps the account that the customer approved when they come back, once", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* openKeeping({
        [lookUp]: setupToken("APPROVED"),
        [make]: paymentToken,
      });
      const kept: Gateway.Event = {
        _tag: "Kept",
        customerId: holder.id,
        kept: { token: Redacted.make("jwgvx8k"), label: "ada@example.com", expires: null },
      };
      const events = yield* gateway.kept(holder, {}, "5C991763VB2771612");
      assert.deepStrictEqual(events, [kept]);
      yield* gateway.kept(holder, { approval_token_id: "ignored" }, "5C991763VB2771612");
      assert.deepStrictEqual(yield* calls, [
        [lookUp, {}],
        [make, { payment_source: { token: { id: "5C991763VB2771612", type: "SETUP_TOKEN" } } }],
        [lookUp, {}],
        [make, { payment_source: { token: { id: "5C991763VB2771612", type: "SETUP_TOKEN" } } }],
      ]);
      // PayPal makes one payment token of one setup token.
      const names = Array.filter(yield* received, ({ url }) => url.pathname === "/v3/vault/payment-tokens");
      const [first, again] = Array.map(names, ({ headers }) => headers["paypal-request-id"]);
      assert.strictEqual(again, first);
    }),
  );

  it.effect("keeps nothing that this visit did not begin, that is someone else's, or that is not approved", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* openKeeping({
        [lookUp]: [setupToken("APPROVED", "019b3a5e-0000-7000-8000-000000000008"), setupToken("PAYER_ACTION_REQUIRED")],
      });
      assert.strictEqual((yield* failureOf(gateway.kept(holder, {}, null))).reason, "Refused");
      assert.strictEqual((yield* failureOf(gateway.kept(holder, {}, "../../v1/x"))).reason, "Refused");
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, "5C991763VB2771612")), {
        reason: "Refused",
        detail: "The account is for someone else.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, "5C991763VB2771612")), {
        reason: "Refused",
        detail: "The customer has not approved it.",
      });
      assert.deepStrictEqual(yield* commandsOf(calls), [lookUp, lookUp]);
    }),
  );

  it.effect("charges a kept account, saying whether the customer or the operator started it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* openKeeping({ [create]: order("COMPLETED", capture("COMPLETED")) });
      assert.deepStrictEqual(yield* gateway.charge(payable, Redacted.make("jwgvx8k"), "renewal"), [paid]);
      yield* gateway.charge(payable, Redacted.make("jwgvx8k"), "unscheduled");
      yield* gateway.charge(payable, Redacted.make("jwgvx8k"), "customer");
      const sources = Array.map(["MERCHANT", "MERCHANT", "CUSTOMER"], (initiator) => ({
        paypal: { vault_id: "jwgvx8k", stored_credential: { payment_initiator: initiator, usage: "SUBSEQUENT" } },
      }));
      assert.deepStrictEqual(
        yield* calls,
        Array.map(sources, (source) => [
          create,
          {
            intent: "CAPTURE",
            purchase_units: [
              {
                custom_id: invoiceId,
                invoice_id: "2026-0042",
                description: "Invoice 2026-0042",
                amount: { currency_code: "USD", value: "123.45" },
              },
            ],
            payment_source: source,
          },
        ]),
      );
    }),
  );

  it.effect("reports a charge that PayPal declines, and takes nothing that needs the customer", () =>
    Effect.gen(function* () {
      const { gateway } = yield* openKeeping({
        [create]: [order("COMPLETED", capture("DECLINED")), order("PAYER_ACTION_REQUIRED")],
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, Redacted.make("jwgvx8k"), "renewal"), [declined]);
      assert.deepStrictEqual(yield* failureOf(gateway.charge(payable, Redacted.make("jwgvx8k"), "customer")), {
        reason: "Refused",
        detail: "PayPal wants the customer to do something first: PAYER_ACTION_REQUIRED.",
      });
    }),
  );

  it.effect("forgets an account at PayPal, also one that PayPal has forgotten", () =>
    Effect.gen(function* () {
      const remove = "DELETE /v3/vault/payment-tokens/jwgvx8k";
      const { calls, gateway } = yield* openKeeping({
        [remove]: [
          { status: 204, body: null },
          { status: 404, body: '{"name":"RESOURCE_NOT_FOUND","message":"The specified resource does not exist."}' },
        ],
      });
      yield* gateway.forget(Redacted.make("jwgvx8k"));
      yield* gateway.forget(Redacted.make("jwgvx8k"));
      assert.deepStrictEqual(yield* commandsOf(calls), [remove, remove]);
    }),
  );

  it.effect("is tried with the vault, which the app has to be allowed", () =>
    Effect.gen(function* () {
      const webhook = "GET /v1/notifications/webhooks/WH-1";
      const answers = { [webhook]: ok('{"id":"WH-1","url":"https://example.com"}') };
      yield* (yield* openKeeping(answers)).gateway.trial;
      const { gateway } = yield* openKeeping(answers, "https://uri.paypal.com/services/payments/payment");
      const { detail, reason } = yield* failureOf(gateway.trial);
      assert.strictEqual(reason, "Refused");
      assert.include(detail, "Save payment methods");
    }),
  );

  it.effect("is not offered unless the operator switches it on", () =>
    Effect.gen(function* () {
      const { offered } = yield* play(paypal, settings, {});
      assert.isUndefined(offered.keep);
      assert.isUndefined(offered.charge);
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

layer(database())("Amounts at PayPal", (it) => {
  it.effect("are decimal numbers", () =>
    Effect.gen(function* () {
      const told = yield* Effect.forEach(
        [
          money(12_345, "USD", 2),
          money(5, "USD", 2),
          money(7, "USD", 0),
          money(5000, "JPY", 0),
          money(100_000, "HUF", 2),
          money(1000, "HUF", 0),
          money(300, "TWD", 2),
        ],
        toPayPal,
      );
      assert.deepStrictEqual(told, ["123.45", "0.05", "7.00", "5000", "1000", "1000", "3"]);
    }),
  );

  it.effect("are refused if PayPal has nothing so small", () =>
    Effect.gen(function* () {
      const tooSmall = [money(100_001, "HUF", 2), money(150, "TWD", 2), money(5, "JPY", 1), money(1_234, "USD", 3)];
      assert.deepStrictEqual(yield* Effect.forEach(tooSmall, (amount) => succeeds(toPayPal(amount))), [
        false,
        false,
        false,
        false,
      ]);
    }),
  );

  it.effect("are read with or without zeros", () =>
    Effect.gen(function* () {
      const { code } = money(0, "HUF", 2).currency;
      assert.deepStrictEqual(yield* fromPayPal("1000", code), money(100_000, "HUF", 2));
      assert.deepStrictEqual(yield* fromPayPal("1000.00", code), money(100_000, "HUF", 2));
    }),
  );

  it.effect("are not guessed from what makes no sense", () =>
    Effect.gen(function* () {
      const { code } = money(0, "USD", 2).currency;
      const read = yield* Effect.forEach(["1.234", "1,000.00", "", "1e3", "12 "], (value) =>
        succeeds(fromPayPal(value, code)),
      );
      assert.deepStrictEqual(read, [false, false, false, false, false]);
      const { reason } = yield* Effect.flip(fromPayPal("1e3", code));
      assert.strictEqual(reason, "Unreachable");
    }),
  );

  it.effect.prop("come back as they were sent", [AnyMoney], ([{ amount, code, decimals }]) =>
    Effect.gen(function* () {
      const sent = money(amount, code, decimals);
      const value = yield* Effect.option(toPayPal(sent));
      if (Option.isSome(value)) {
        const back = yield* fromPayPal(value.value, sent.currency.code);
        assert.deepStrictEqual(Money.inDecimals(back, decimals), Option.some(sent.amount));
      }
    }),
  );
});
