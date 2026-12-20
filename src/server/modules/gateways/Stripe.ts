/**
 * Payments through Stripe. The customer pays on a page of Stripe, with any of
 * the ways that the operator has switched on there.
 *
 * Notifications only say that something happened to a payment. What happened
 * is asked of Stripe, in a version of its API that is known here, as the
 * version of a notification is a setting of the operator.
 *
 * A kept card is named by a customer and a payment method of Stripe, since a
 * charge needs both: `cus_…|pm_…`.
 */
import {
  Array,
  Clock,
  Effect,
  identity,
  Match,
  Option,
  Predicate,
  Redacted,
  Schema,
  SchemaTransformation,
  String,
  Struct,
} from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Headers, HttpClientRequest, type UrlParams } from "effect/http";

import { Amount } from "#domain/Amount";
import type { Language } from "#domain/Language";
import { CurrencyCode } from "#domain/Text";

import { define, type Event, type GatewayDriver, type Kept, type Notification, type Payable } from "../Gateway.ts";
import { exchange, Http, isSuccess, json } from "../Http.ts";
import { type ModuleError, refused } from "../ModuleError.ts";
import { fromStripe, toStripe } from "./MinorUnits.ts";
import { failure, localeOf, named, notice, Page, payableIn } from "./Processor.ts";

const base = "https://api.stripe.com/v1";
const version = "2026-12-16.endive";

const locales: Record<Language, string> = {
  en: "en",
  "zh-Hans": "zh",
  "zh-Hant": "zh-TW",
  ja: "ja",
  de: "de",
  fr: "fr",
  "pt-BR": "pt-BR",
};

const IntentId = Schema.String.check(Schema.isPattern(/^pi_\w+$/));
const SessionId = Schema.String.check(Schema.isPattern(/^cs_\w+$/));

const Token = Schema.TemplateLiteralParser([
  Schema.String.check(Schema.isPattern(/^cus_\w+$/)),
  "|",
  Schema.String.check(Schema.isPattern(/^pm_\w+$/)),
]);

/** Stripe writes currencies in lower case. */
const Currency = Schema.String.pipe(
  Schema.decodeTo(
    CurrencyCode,
    SchemaTransformation.transform({ decode: String.toUpperCase, encode: String.toLowerCase }),
  ),
);

const Metadata = Schema.Record(Schema.String, Schema.String);

const listOf = <S extends Schema.Constraint>(item: S) => Schema.Struct({ data: Schema.Array(item) });

const Failure = Schema.Struct({
  error: Schema.Struct({ type: Schema.String, message: Schema.optionalKey(Schema.NullOr(Schema.String)) }),
});

const Customer = Schema.Struct({ id: Schema.String, metadata: Metadata });

const Session = Schema.Struct({
  client_reference_id: Schema.NullOr(Schema.String),
  payment_intent: Schema.NullOr(IntentId),
});

/** A payment, whether it succeeded or not. */
const Intent = Schema.Struct({
  id: IntentId,
  status: Schema.String,
  amount: Amount,
  currency: Currency,
  metadata: Metadata,
});

/** What the books and later charges need of a payment, beside the payment itself. */
const details = ["latest_charge.balance_transaction", "payment_method"];

const DetailedIntent = Schema.Struct({
  ...Intent.fields,
  amount_received: Amount,
  customer: Schema.NullOr(Schema.String),
  /** Why it did not succeed the last time. */
  last_payment_error: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ message: Schema.optionalKey(Schema.NullOr(Schema.String)) })),
  ),
  latest_charge: Schema.NullOr(
    Schema.Struct({ balance_transaction: Schema.NullOr(Schema.Struct({ fee: Amount, currency: Currency })) }),
  ),
  payment_method: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      card: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            display_brand: Schema.NullOr(Schema.String),
            last4: Schema.String,
            exp_month: Schema.Int,
            exp_year: Schema.Int,
          }),
        ),
      ),
    }),
  ),
  payment_method_options: Schema.NullOr(
    Schema.Struct({
      card: Schema.optionalKey(Schema.Struct({ setup_future_usage: Schema.optionalKey(Schema.NullOr(Schema.String)) })),
    }),
  ),
});

const Refund = Schema.Struct({
  id: Schema.String,
  status: Schema.NullOr(Schema.String),
  amount: Amount,
  currency: Currency,
  metadata: Schema.NullOr(Metadata),
});

const PaymentMethod = Schema.Struct({ customer: Schema.NullOr(Schema.String) });

/** The names by which people know the brands of cards. */
const brands: Readonly<Record<string, string>> = {
  american_express: "American Express",
  cartes_bancaires: "Cartes Bancaires",
  diners_club: "Diners Club",
  discover: "Discover",
  eftpos_australia: "eftpos",
  interac: "Interac",
  jcb: "JCB",
  mastercard: "Mastercard",
  union_pay: "UnionPay",
  visa: "Visa",
};

const labelOf = (brand: string | null, last4: string): string =>
  String.trim(`${brands[brand ?? ""] ?? ""} •••• ${last4}`);

/** The card that a payment was asked to keep. A charge of a kept card keeps nothing new. */
const keptBy = (intent: typeof DetailedIntent.Type): Kept | null => {
  const { customer, payment_method: method, payment_method_options: options } = intent;
  const card = method?.card;
  const wasAsked = options?.card?.setup_future_usage === "off_session";
  if (!wasAsked || customer === null || method === null || Predicate.isNullish(card)) return null;
  return {
    token: Redacted.make(`${customer}|${method.id}`),
    label: labelOf(card.display_brand, card.last4),
    expires: `${card.exp_year}-${String.padStart(2, "0")(`${card.exp_month}`)}`,
  };
};

/** What has become of a payment, if it is ours. One that the customer has not finished yet is no news. */
const outcomeOf = (intent: typeof DetailedIntent.Type): ReadonlyArray<Event> => {
  const payableId = payableIn(intent.metadata["wsctl"]);
  if (Option.isNone(payableId)) return [];
  const payment = { payableId: payableId.value, reference: intent.id };
  if (intent.status === "processing") return [{ _tag: "Pending", ...payment }];
  if (intent.status === "requires_payment_method" || intent.status === "canceled") {
    return [{ _tag: "Failed", ...payment, reason: intent.last_payment_error?.message ?? intent.status }];
  }
  if (intent.status !== "succeeded") return [];
  // Stripe tells the fee in the currency that it pays the operator in. The
  // books have no place for one in another currency than the payment.
  const balance = intent.latest_charge?.balance_transaction;
  const fee = balance?.currency === intent.currency ? fromStripe(balance.fee, balance.currency) : null;
  return [
    {
      _tag: "Paid",
      ...payment,
      amount: fromStripe(intent.amount_received, intent.currency),
      fee,
      kept: keptBy(intent),
    },
  ];
};

const refundedBy = (payment: string, { amount, currency, id }: typeof Refund.Type): Event => ({
  _tag: "Refunded",
  payment,
  reference: id,
  amount: fromStripe(amount, currency),
});

/** Says what a payment is for: to us, and to people who look at it at Stripe. */
const metadataOf = (payable: Payable) => ({ wsctl: payable.payableId, invoice: payable.number });

/** Marks a payment that was made without the customer. */
const automatically = "automatically";

/** At once, not some time later, so that the fee is known as soon as the payment is. */
const capture = { capture_method: "automatic" };

/** Stripe puts the name of the session in, if the braces of the placeholder are not escaped. */
const returnAddress = (url: URL): string => {
  const address = new URL(url);
  address.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
  return String.replace("%7BCHECKOUT_SESSION_ID%7D", "{CHECKOUT_SESSION_ID}")(address.href);
};

const connect = (http: Http["Service"], secretKey: Redacted.Redacted) => {
  const ask = Effect.fn("Stripe.ask")(function* <S extends Schema.Constraint>(
    schema: S,
    request: HttpClientRequest.HttpClientRequest,
  ) {
    const answer = yield* exchange(
      http.verifying,
      request.pipe(HttpClientRequest.bearerToken(secretKey), HttpClientRequest.setHeader("Stripe-Version", version)),
    );
    if (isSuccess(answer)) return yield* json(schema)(answer);
    // The words of Stripe would repeat a part of the key.
    if (answer.status === 401) return yield* refused("Stripe does not accept the secret key.");
    const { error } = yield* json(Failure)(answer);
    return yield* failure(answer.status, error.message ?? error.type);
  });

  const get = <S extends Schema.Constraint>(schema: S, path: string, parameters: UrlParams.Input = {}) =>
    ask(schema, HttpClientRequest.get(`${base}${path}`, { urlParams: parameters }));

  const post = <S extends Schema.Constraint>(
    schema: S,
    path: string,
    parameters: UrlParams.Input,
    headers: Headers.Input = {},
  ) =>
    ask(
      schema,
      HttpClientRequest.post(`${base}${path}`, { headers }).pipe(HttpClientRequest.bodyUrlParams(parameters)),
    );

  return { get, post };
};

/**
 * Stripe does once what it is asked to with the same key, but forgets the key
 * after a day. So what must not happen twice is looked for first, and the key
 * is for requests that come at almost the same time.
 */
const once = (key: string) => ({ "Idempotency-Key": key });

/** How old a notification may be, in seconds. Later it may be a copy that someone else sends. */
const tolerance = 300;

const isSigned = Effect.fn("Stripe.isSigned")(function* (
  mac: Mac.Mac["Service"],
  secret: Redacted.Redacted,
  { body, headers }: Notification,
) {
  const header = Option.getOrElse(Headers.get(headers, "stripe-signature"), () => "");
  const fields = Array.map(String.split(header, ","), String.split("="));
  const valuesOf = (name: string) => Array.flatMap(fields, ([key, value = ""]) => (key === name ? [value] : []));
  const [timestamp = ""] = valuesOf("t");
  const age = (yield* Clock.currentTimeMillis) / 1000 - Number.parseInt(timestamp, 10);

  const encoder = new TextEncoder();
  const key = yield* Mac.key(Mac.hmacSha256, encoder.encode(Redacted.value(secret)));
  const signed = encoder.encode(`${timestamp}.${body}`);
  // There is more than one signature while the operator replaces the secret.
  const signatures = Array.getSuccesses(Array.map(valuesOf("v1"), Hex.decode));
  const matches = yield* Effect.forEach(signatures, (signature) => mac.verify(key, signature, signed));
  return age <= tolerance && Array.some(matches, identity);
}, Effect.orDie);

/** Notifications, of which each kind names a payment in its own way. */
const AboutPayment = Schema.Struct({ data: Schema.Struct({ object: Schema.Struct({ id: IntentId }) }) });
const AboutOther = Schema.Struct({
  data: Schema.Struct({ object: Schema.Struct({ payment_intent: Schema.NullOr(IntentId) }) }),
});

type Events = Effect.Effect<ReadonlyArray<Event>, ModuleError>;

/** Nothing is reported where there is no payment. */
const ifAny = (payment: string | null, report: (payment: string) => Events): Events =>
  payment === null ? Effect.succeed([]) : report(payment);

const isUnderway = (status: string): boolean => status === "succeeded" || status === "processing";

export const stripe: Effect.Effect<GatewayDriver, never, Http | Mac.Mac> = Effect.gen(function* () {
  const http = yield* Http;
  const mac = yield* Mac.Mac;

  return define("stripe", ({ saveCards, secretKey, webhookSecret }) => {
    const { get, post } = connect(http, secretKey);

    const paymentOf = (id: string): Events =>
      Effect.map(get(DetailedIntent, `/payment_intents/${id}`, { "expand[]": details }), outcomeOf);

    const refundsOf = (payment: string) =>
      Effect.map(get(listOf(Refund), "/refunds", { payment_intent: payment, limit: 100 }), Struct.get("data"));

    /** The refunds of a payment that have succeeded, if the payment is ours. */
    const refundsMade = Effect.fn("Stripe.refundsMade")(function* (payment: string) {
      const { metadata } = yield* get(Intent, `/payment_intents/${payment}`);
      if (Option.isNone(payableIn(metadata["wsctl"]))) return [];
      const made = Array.filter(yield* refundsOf(payment), ({ status }) => status === "succeeded");
      return Array.map(made, (refund) => refundedBy(payment, refund));
    });

    /** The customer as Stripe knows them, to whom the cards that it keeps belong. */
    const customerOf = Effect.fn("Stripe.customerOf")(function* ({ customer: { email, id, name } }: Payable) {
      const { data } = yield* get(listOf(Customer), "/customers", { email, limit: 100 });
      const known = Array.findFirst(data, ({ metadata }) => metadata["wsctl"] === id);
      if (Option.isSome(known)) return known.value.id;
      const created = yield* post(Customer, "/customers", { email, name, metadata: { wsctl: id } });
      return created.id;
    });

    return {
      trial: Effect.asVoid(get(listOf(Schema.Struct({})), "/checkout/sessions", { limit: 1 })),
      checkout: Effect.fn("Stripe.checkout")(function* (payable) {
        const { amount, cancelUrl, customer, description, payableId, returnUrl } = payable;
        const units = yield* toStripe(amount);
        // Only cards are asked to be kept. Asked of every way to pay, Stripe
        // would hide those that cannot be charged again.
        const payer = saveCards
          ? {
              customer: yield* customerOf(payable),
              payment_method_options: { card: { setup_future_usage: "off_session" } },
            }
          : { customer_email: customer.email };
        const { url } = yield* post(Schema.Struct({ url: Page }), "/checkout/sessions", {
          ...payer,
          mode: "payment",
          client_reference_id: payableId,
          locale: localeOf(locales, customer),
          success_url: returnAddress(returnUrl),
          cancel_url: cancelUrl.href,
          line_items: {
            0: {
              quantity: 1,
              price_data: {
                currency: String.toLowerCase(amount.currency.code),
                unit_amount: units,
                product_data: { name: description },
              },
            },
          },
          payment_intent_data: { ...capture, description, metadata: metadataOf(payable) },
        });
        return { _tag: "Redirect", url };
      }),

      notified: Effect.fn("Stripe.notified")(function* (notification) {
        if (!(yield* isSigned(mac, webhookSecret, notification)))
          return yield* refused("The notification is not signed by Stripe, or it is too old.");
        const { type } = yield* notice(Schema.Struct({ type: Schema.String }))(notification);
        const report = (about: (payment: string) => Events) =>
          Effect.flatMap(notice(AboutOther)(notification), ({ data }) => ifAny(data.object.payment_intent, about));
        return yield* Match.value(type).pipe(
          Match.whenOr("payment_intent.succeeded", "payment_intent.processing", "payment_intent.payment_failed", () =>
            Effect.flatMap(notice(AboutPayment)(notification), ({ data }) => paymentOf(data.object.id)),
          ),
          Match.whenOr(
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
            "checkout.session.async_payment_failed",
            () => report(paymentOf),
          ),
          Match.whenOr("charge.refunded", "refund.created", "refund.updated", () => report(refundsMade)),
          Match.orElse((): Events => Effect.succeed([])),
        );
      }),

      returned: Effect.fn("Stripe.returned")(function* ({ payableId }, parameters) {
        const id = yield* named(SessionId, parameters["session_id"]);
        const session = yield* get(Session, `/checkout/sessions/${id}`);
        return session.client_reference_id === payableId
          ? yield* ifAny(session.payment_intent, paymentOf)
          : yield* refused("The payment is for something else.");
      }),

      charge: Effect.fn("Stripe.charge")(function* (payable, token) {
        const { amount, description, returnUrl } = payable;
        const [customer, , method] = yield* named(Token, Redacted.value(token));
        const units = yield* toStripe(amount);
        const metadata = metadataOf(payable);

        const { data } = yield* get(listOf(Intent), "/payment_intents", { customer, limit: 100 });
        const same = Array.filter(
          data,
          (intent) =>
            intent.metadata["wsctl"] === metadata.wsctl &&
            intent.amount === units &&
            intent.currency === amount.currency.code,
        );
        const paid = Array.findFirst(same, ({ status }) => isUnderway(status));
        if (Option.isSome(paid)) return yield* paymentOf(paid.value.id);

        // One that was declined is tried again, since Stripe lets a payment
        // succeed only once. Those of its own page cannot be tried from here.
        const declined = Array.findFirst(
          same,
          (intent) => intent.status !== "canceled" && intent.metadata["charged"] === automatically,
        );
        const trial = {
          payment_method: method,
          off_session: true,
          return_url: returnUrl.href,
          "expand[]": details,
        };
        const intent = yield* Option.match(declined, {
          onSome: ({ id }) => post(DetailedIntent, `/payment_intents/${id}/confirm`, trial),
          onNone: () =>
            post(
              DetailedIntent,
              "/payment_intents",
              {
                ...trial,
                ...capture,
                confirm: true,
                customer,
                amount: units,
                currency: String.toLowerCase(amount.currency.code),
                description,
                metadata: { ...metadata, charged: automatically },
              },
              once(`charge/${metadata.wsctl}/${units}`),
            ),
        });
        return isUnderway(intent.status)
          ? outcomeOf(intent)
          : yield* refused(`The payment needs the customer (${intent.status}).`);
      }),

      refund: Effect.fn("Stripe.refund")(function* (payment, amount, key) {
        const id = yield* named(IntentId, payment);
        const units = yield* toStripe(amount);
        // Stripe takes a number without a currency, which is that of the payment.
        const { currency } = yield* get(Intent, `/payment_intents/${id}`);
        if (currency !== amount.currency.code) return yield* refused(`The payment was made in ${currency}.`);

        const tried = Array.filter(
          yield* refundsOf(id),
          (refund) => refund.metadata?.["wsctl"] === key && refund.amount === units,
        );
        const standing = Array.findFirst(tried, ({ status }) => status !== "failed" && status !== "canceled");
        const refund = Option.isSome(standing)
          ? standing.value
          : yield* post(
              Refund,
              "/refunds",
              { payment_intent: id, amount: units, metadata: { wsctl: key } },
              once(`refund/${key}/${units}/${tried.length}`),
            );
        if (refund.status === "succeeded") return [refundedBy(id, refund)];
        return refund.status === "pending" || refund.status === "requires_action"
          ? []
          : yield* refused(`The refund is ${refund.status}.`);
      }),

      forget: Effect.fn("Stripe.forget")(function* (token) {
        const [, , method] = yield* named(Token, Redacted.value(token));
        const { customer } = yield* get(PaymentMethod, `/payment_methods/${method}`);
        if (customer !== null) yield* post(PaymentMethod, `/payment_methods/${method}/detach`, {});
      }),
    };
  });
});
