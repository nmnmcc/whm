/**
 * Payments through PayPal. The customer approves an order on a page of PayPal
 * and comes back, and only then is the money taken. So a customer who does not
 * come back has not paid.
 *
 * PayPal signs notifications in a way that it verifies for us.
 */
import { Array, Clock, DateTime, Effect, Option, pipe, Record, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { DisputeState } from "#domain/Disputes";
import type { Language } from "#domain/Language";
import type { GatewaySettings } from "#domain/Modules";
import { inDecimals, type Money } from "#domain/Money";
import { CurrencyCode } from "#domain/Text";

import { Access, authorized } from "../Access.ts";
import { define, type Event, type GatewayDriver, type Notification } from "../Gateway.ts";
import { type Answer, exchange, Http, isSuccess, json } from "../Http.ts";
import { refused, unreachable } from "../ModuleError.ts";
import { fromPayPal, toPayPal } from "./MinorUnits.ts";
import { failure, localeOf, named, notice, Page, payableIn } from "./Processor.ts";

type Settings = GatewaySettings<"paypal">;

const baseOf = ({ sandbox }: Settings): string =>
  sandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";

const locales: Record<Language, string> = {
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja-JP",
  de: "de-DE",
  fr: "fr-FR",
  "pt-BR": "pt-BR",
};

/** The name of an order, a payment or a refund. */
const Name = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/));

const Sum = Schema.Struct({ currency_code: CurrencyCode, value: Schema.String });

const Failure = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error_description: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Array(Schema.Struct({ issue: Schema.String, description: Schema.optionalKey(Schema.String) })),
  ),
});

const Created = Schema.Struct({ links: Schema.Array(Schema.Struct({ rel: Schema.String, href: Page })) });

/** A payment. */
const Capture = Schema.Struct({
  id: Name,
  status: Schema.String,
  amount: Sum,
  custom_id: Schema.optionalKey(Schema.String),
  seller_receivable_breakdown: Schema.optionalKey(Schema.Struct({ paypal_fee: Schema.optionalKey(Sum) })),
});

/** An order as `checkout` makes it, with one purchase. */
const Order = Schema.Struct({
  status: Schema.String,
  purchase_units: Schema.Tuple([
    Schema.Struct({
      amount: Schema.optionalKey(Sum),
      custom_id: Schema.optionalKey(Schema.String),
      payments: Schema.optionalKey(Schema.Struct({ captures: Schema.optionalKey(Schema.Array(Capture)) })),
    }),
  ]),
});

const Refund = Schema.Struct({ id: Name, status: Schema.String, amount: Sum });

const AboutPayment = Schema.Struct({ resource: Capture });

const DisputeName = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9-]{1,255}$/));

const AboutDispute = Schema.Struct({ resource: Schema.Struct({ dispute_id: DisputeName }) });

const Dispute = Schema.Struct({
  dispute_id: DisputeName,
  disputed_transactions: Schema.Array(Schema.Struct({ seller_transaction_id: Schema.optionalKey(Name) })),
  reason: Schema.String,
  status: Schema.String,
  dispute_amount: Sum,
  dispute_outcome: Schema.optionalKey(Schema.Struct({ outcome_code: Schema.optionalKey(Schema.String) })),
  seller_response_due_date: Schema.optionalKey(Schema.String),
});

/** Outcomes in which the customer got the money. The others leave it with the operator, or PayPal pays. */
const lostIn = ["RESOLVED_BUYER_FAVOUR", "ACCEPTED"];

const stateOf = ({ dispute_outcome: outcome, status }: typeof Dispute.Type): DisputeState => {
  if (status === "RESOLVED") return Array.contains(lostIn, outcome?.outcome_code) ? "lost" : "won";
  return status === "WAITING_FOR_SELLER_RESPONSE" ? "answer" : "waits";
};

/** The refund is told with links, of which the one up leads to its payment. */
const AboutRefund = Schema.Struct({
  resource: Schema.Struct({
    ...Refund.fields,
    links: Schema.Array(Schema.Struct({ rel: Schema.String, href: Schema.String })),
  }),
});

/** What PayPal holds in each currency. Only the total is always told. */
const Holdings = Schema.Struct({
  balances: Schema.Array(Schema.Struct({ total_balance: Sum, available_balance: Schema.optionalKey(Sum) })),
});

const signature = {
  auth_algo: "paypal-auth-algo",
  cert_url: "paypal-cert-url",
  transmission_id: "paypal-transmission-id",
  transmission_sig: "paypal-transmission-sig",
  transmission_time: "paypal-transmission-time",
} as const;

/** The signature of a notification, named as PayPal wants it back. */
const Signature = Schema.Struct(Record.map(signature, () => Schema.NonEmptyString)).pipe(Schema.encodeKeys(signature));

const Words = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

const Verdict = Schema.Struct({ verification_status: Schema.String });

const moneyOf = ({ currency_code: code, value }: typeof Sum.Type) => fromPayPal(value, code);

const isSame = (some: Money, other: Money): boolean =>
  some.currency.code === other.currency.code &&
  Option.contains(inDecimals(some, other.currency.decimals), other.amount);

/** What PayPal tells about a payment. Others tell that it went back. */
const aboutPayments = [
  "PAYMENT.CAPTURE.COMPLETED",
  "PAYMENT.CAPTURE.PENDING",
  "PAYMENT.CAPTURE.DECLINED",
  "PAYMENT.CAPTURE.DENIED",
];

/** What has been taken stays a payment, even if it has been paid back since. */
const taken = ["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"];

/** What has become of a payment, if it is ours. */
const outcomeOf = Effect.fnUntraced(function* (capture: typeof Capture.Type) {
  const payableId = payableIn(capture.custom_id);
  if (Option.isNone(payableId)) return [];
  const payment = { payableId: payableId.value, reference: capture.id };
  // PayPal waits for the bank of the customer, or looks at the payment itself.
  if (capture.status === "PENDING") return [{ _tag: "Pending", ...payment }] satisfies ReadonlyArray<Event>;
  if (!Array.contains(taken, capture.status)) {
    return [{ _tag: "Failed", ...payment, reason: capture.status }] satisfies ReadonlyArray<Event>;
  }
  const fee = capture.seller_receivable_breakdown?.paypal_fee;
  return [
    {
      _tag: "Paid",
      ...payment,
      amount: yield* moneyOf(capture.amount),
      fee: fee?.currency_code === capture.amount.currency_code ? yield* moneyOf(fee) : null,
      kept: null,
    },
  ] satisfies ReadonlyArray<Event>;
});

const outcomeFor = ({ purchase_units: [{ payments }] }: typeof Order.Type) =>
  Effect.map(Effect.forEach(payments?.captures ?? [], outcomeOf), Array.flatten);

const refundedBy = Effect.fnUntraced(function* (payment: string, { amount, id, status }: typeof Refund.Type) {
  if (status === "PENDING") return [];
  if (status !== "COMPLETED") return yield* refused(`The refund is ${status}.`);
  return [{ _tag: "Refunded", payment, reference: id, amount: yield* moneyOf(amount) }] satisfies ReadonlyArray<Event>;
});

/** The words of PayPal for what went wrong. */
const explain = ({ details = [], error_description: short, message }: typeof Failure.Type): string =>
  Array.match(details, {
    onEmpty: () => message ?? short ?? "PayPal does not say what is wrong.",
    onNonEmpty: (all) =>
      Array.join(
        Array.map(all, ({ description, issue }) => (description === undefined ? issue : `${issue}: ${description}`)),
        " ",
      ),
  });

const understand = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, answer: Answer) {
  return isSuccess(answer)
    ? yield* json(schema)(answer)
    : yield* failure(answer.status, explain(yield* json(Failure)(answer)));
});

export const paypal: Effect.Effect<GatewayDriver, never, Digest.Digest | Http> = Effect.gen(function* () {
  const { verifying: client } = yield* Http;
  const digest = yield* Digest.Digest;

  /** Names a request, so that PayPal does it only once. A name has 38 characters at most. */
  const nameRequest = (request: string) =>
    digest.digest(Digest.sha256, new TextEncoder().encode(request)).pipe(
      Effect.map((hash) => ({ "PayPal-Request-Id": Hex.encode(hash.slice(0, 16)) })),
      Effect.orDie,
    );

  const send = yield* authorized(client, (settings: Settings) =>
    exchange(
      client,
      HttpClientRequest.post(`${baseOf(settings)}/v1/oauth2/token`).pipe(
        HttpClientRequest.basicAuth(settings.clientId, settings.secret),
        HttpClientRequest.bodyUrlParams({ grant_type: "client_credentials" }),
      ),
    ).pipe(Effect.flatMap((answer) => understand(Access, answer))),
  );

  return define("paypal", (settings) => {
    const base = baseOf(settings);

    const ask = Effect.fn("PayPal.ask")(function* <S extends Schema.Constraint>(
      schema: S,
      request: HttpClientRequest.HttpClientRequest,
    ) {
      // Without being asked, PayPal tells little more than that it is done.
      const answer = yield* send(settings, HttpClientRequest.setHeader(request, "Prefer", "return=representation"));
      return yield* understand(schema, answer);
    });

    const verify = Effect.fn("PayPal.verify")(function* ({ body, headers }: Notification) {
      const signed = yield* Schema.decodeUnknownEffect(Signature)(headers).pipe(
        Effect.catchTag("SchemaError", () => refused("The notification is not signed.")),
      );
      const words = yield* Effect.orDie(Schema.encodeEffect(Words)({ ...signed, webhook_id: settings.webhookId }));
      // What was signed is the text of the notification, not its meaning. So it
      // is put in as it came, after the last of the words.
      const { verification_status: verdict } = yield* ask(
        Verdict,
        HttpClientRequest.post(`${base}/v1/notifications/verify-webhook-signature`).pipe(
          HttpClientRequest.bodyText(`${String.slice(0, -1)(words)},"webhook_event":${body}}`, "application/json"),
        ),
      );
      return verdict === "SUCCESS" ? undefined : yield* refused("The notification is not signed by PayPal.");
    });

    /** A refund as it was notified, if its payment is ours. */
    const refundOf = Effect.fn("PayPal.refundOf")(function* ({
      links,
      ...refund
    }: (typeof AboutRefund.Type)["resource"]) {
      const payment = pipe(
        Array.findFirst(links, ({ rel }) => rel === "up"),
        Option.flatMap(({ href }) => String.match(/\/v2\/payments\/captures\/([\w-]+)$/)(href)),
        Option.flatMapNullishOr(([, name]) => name),
      );
      if (Option.isNone(payment)) return yield* unreachable("The refund does not say what it belongs to.");
      const capture = yield* ask(Capture, HttpClientRequest.get(`${base}/v2/payments/captures/${payment.value}`));
      return Option.isNone(payableIn(capture.custom_id)) ? [] : yield* refundedBy(capture.id, refund);
    });

    /** A dispute, if the payment that it is about is ours. */
    const disputed = Effect.fn("PayPal.disputed")(function* (name: string) {
      const dispute = yield* ask(Dispute, HttpClientRequest.get(`${base}/v1/customer/disputes/${name}`));
      const [disputedOne] = dispute.disputed_transactions;
      const payment = disputedOne?.seller_transaction_id;
      if (payment === undefined) return [];
      const capture = yield* ask(Capture, HttpClientRequest.get(`${base}/v2/payments/captures/${payment}`));
      if (Option.isNone(payableIn(capture.custom_id))) return [];
      const state = stateOf(dispute);
      const due = dispute.seller_response_due_date;
      const event: Event = {
        _tag: "Disputed",
        payment,
        reference: dispute.dispute_id,
        amount: yield* moneyOf(dispute.dispute_amount),
        reason: dispute.reason,
        state,
        dueBy: state === "answer" && due !== undefined ? Option.getOrNull(DateTime.make(due)) : null,
        fee: null,
        // PayPal pays the customer back with a refund, of which it tells as of any other.
        takesBack: false,
      };
      return [event];
    });

    return {
      disputesPage: new URL(
        settings.sandbox ? "https://www.sandbox.paypal.com/disputes" : "https://www.paypal.com/disputes",
      ),
      // It also finds out whether the webhook is one of this account.
      balance: Effect.gen(function* () {
        const { balances } = yield* ask(Holdings, HttpClientRequest.get(`${base}/v1/reporting/balances`));
        return yield* Effect.forEach(balances, ({ available_balance: available, total_balance: total }) =>
          Effect.all({
            available: available === undefined ? Effect.succeed(null) : moneyOf(available),
            total: moneyOf(total),
          }),
        );
      }).pipe(Effect.withSpan("PayPal.balance")),
      trial: Effect.gen(function* () {
        const id = yield* named(Name, settings.webhookId);
        yield* ask(Schema.Struct({ id: Name }), HttpClientRequest.get(`${base}/v1/notifications/webhooks/${id}`));
      }).pipe(Effect.withSpan("PayPal.trial")),
      checkout: Effect.fn("PayPal.checkout")(function* (payable) {
        const { amount, cancelUrl, customer, description, payableId, number, returnUrl } = payable;
        const order = {
          intent: "CAPTURE",
          purchase_units: [
            {
              custom_id: payableId,
              // The customer sees this one. Unless the operator has told it
              // otherwise, PayPal takes no second payment for the same number.
              invoice_id: number,
              description,
              amount: { currency_code: amount.currency.code, value: yield* toPayPal(amount) },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                locale: localeOf(locales, customer),
                return_url: returnUrl.href,
                cancel_url: cancelUrl.href,
                user_action: "PAY_NOW",
                shipping_preference: "NO_SHIPPING",
              },
            },
          },
        };
        const now = yield* Clock.currentTimeMillis;
        const { links } = yield* ask(
          Created,
          HttpClientRequest.post(`${base}/v2/checkout/orders`, {
            headers: yield* nameRequest(`order/${payableId}/${now}`),
          }).pipe(HttpClientRequest.bodyJsonUnsafe(order)),
        );
        const approval = Array.findFirst(links, ({ rel }) => rel === "payer-action" || rel === "approve");
        return Option.isSome(approval)
          ? { _tag: "Redirect", url: approval.value.href }
          : yield* unreachable("PayPal does not say where the customer can pay.");
      }),

      returned: Effect.fn("PayPal.returned")(function* ({ amount, payableId }, parameters) {
        const id = yield* named(Name, parameters["token"]);
        const find = ask(Order, HttpClientRequest.get(`${base}/v2/checkout/orders/${id}`));
        const order = yield* find;
        const [purchase] = order.purchase_units;
        if (purchase.custom_id !== payableId) return yield* refused("The payment is for something else.");
        if (order.status === "COMPLETED") return yield* outcomeFor(order);
        if (order.status !== "APPROVED") return [];

        // The invoice may have changed since the customer went to PayPal.
        const approved = purchase.amount === undefined ? null : yield* moneyOf(purchase.amount);
        if (approved === null || !isSame(approved, amount))
          return yield* refused("The customer approved another amount than is left to pay.");
        const captured = yield* ask(
          Order,
          HttpClientRequest.post(`${base}/v2/checkout/orders/${id}/capture`).pipe(HttpClientRequest.bodyJsonUnsafe({})),
        ).pipe(
          Effect.catchIf(
            ({ detail }) => String.includes("ORDER_ALREADY_CAPTURED")(detail),
            () => find,
          ),
        );
        return yield* outcomeFor(captured);
      }),

      notified: Effect.fn("PayPal.notified")(function* (notification) {
        const { event_type: type } = yield* notice(Schema.Struct({ event_type: Schema.String }))(notification);
        yield* verify(notification);
        if (Array.contains(aboutPayments, type))
          return yield* outcomeOf((yield* notice(AboutPayment)(notification)).resource);
        if (type === "PAYMENT.CAPTURE.REFUNDED")
          return yield* refundOf((yield* notice(AboutRefund)(notification)).resource);
        if (String.startsWith("CUSTOMER.DISPUTE.")(type))
          return yield* disputed((yield* notice(AboutDispute)(notification)).resource.dispute_id);
        return [];
      }),

      refund: Effect.fn("PayPal.refund")(function* (payment, amount, key) {
        const id = yield* named(Name, payment);
        const value = yield* toPayPal(amount);
        const refund = yield* ask(
          Refund,
          HttpClientRequest.post(`${base}/v2/payments/captures/${id}/refund`, {
            headers: yield* nameRequest(`refund/${key}/${value}`),
          }).pipe(HttpClientRequest.bodyJsonUnsafe({ amount: { currency_code: amount.currency.code, value } })),
        );
        return yield* refundedBy(id, refund);
      }),
    };
  });
});
