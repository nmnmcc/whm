/**
 * Payments through PayPal. The customer approves an order on a page of PayPal
 * and comes back, and only then is the money taken. So a customer who does not
 * come back has not paid.
 *
 * A PayPal account is kept without a payment: the customer approves a setup
 * token on a page of PayPal, which wsctl makes into a payment token when they
 * come back. PayPal does not say on the way back which token it was, so wsctl
 * keeps it with the visit.
 *
 * PayPal signs notifications in a way that it verifies for us.
 *
 * @see https://developer.paypal.com/docs/api/orders/v2/
 * @see https://developer.paypal.com/docs/api/payments/v2/
 */
import { Domain, Failure, Gateway, Http, Money, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Clock, DateTime, Effect, Option, pipe, Record, Redacted, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { Hex } from "effect/encoding";
import { type HttpClient, HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({
  clientId: Setting.Line,
  webhookId: Setting.Line,
  sandbox: Setting.Flag,
  keepMethods: Setting.Flag,
  secret: Setting.Secret,
});

type Settings = typeof Settings.Type;

const baseOf = ({ sandbox }: Settings): string =>
  sandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";

const locales: Record<Domain.Language, string> = {
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja-JP",
  de: "de-DE",
  fr: "fr-FR",
  "pt-BR": "pt-BR",
};

/** PayPal takes these three in whole units only. */
const wholeOnly = ["HUF", "JPY", "TWD"];

/** An amount as the decimal number that PayPal writes it as. */
export const toPayPal = (money: Money.Money): Effect.Effect<string, Failure.ModuleError> => {
  const { code } = money.currency;
  return Money.toDecimal(money, Array.contains(wholeOnly, code) ? 0 : Money.usualDecimals(code));
};

/** Reads an amount of PayPal, with or without decimals that are zero. */
export const fromPayPal = (value: string, code: Domain.CurrencyCode): Effect.Effect<Money.Money, Failure.ModuleError> =>
  Money.fromDecimal(value, code, Money.usualDecimals(code), "PayPal");

/** The name of an order, a payment or a refund. */
const Name = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/));

/** The name of a setup token or of a payment token. */
const VaultName = Schema.String.check(Schema.isPattern(/^[0-9a-zA-Z_-]{1,36}$/));

/** What the app may do: a token tells it, and keeping accounts needs the vault. */
const Granted = Schema.Struct({ ...Http.Access.fields, scope: Schema.optionalKey(Schema.String) });
const vault = "https://uri.paypal.com/services/vault/payment-tokens/readwrite";

/** Whose a token is in wsctl. PayPal gives back what it was told. */
const Owner = Schema.optionalKey(Schema.Struct({ merchant_customer_id: Schema.optionalKey(Schema.String) }));

/** An account that the customer approves to be kept, or has approved. */
const SetupToken = Schema.Struct({
  id: VaultName,
  status: Schema.String,
  customer: Owner,
  links: Schema.optionalKey(Schema.Array(Schema.Struct({ rel: Schema.String, href: Gateway.Page }))),
});

/** An account that PayPal keeps for the operator. */
const PaymentToken = Schema.Struct({
  id: VaultName,
  customer: Owner,
  payment_source: Schema.Struct({
    paypal: Schema.optionalKey(Schema.Struct({ email_address: Schema.optionalKey(Schema.String) })),
  }),
});

const Sum = Schema.Struct({ currency_code: Domain.CurrencyCode, value: Schema.String });

const Problem = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error_description: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Array(Schema.Struct({ issue: Schema.String, description: Schema.optionalKey(Schema.String) })),
  ),
});

const Created = Schema.Struct({ links: Schema.Array(Schema.Struct({ rel: Schema.String, href: Gateway.Page })) });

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

/** A refund, and why it waits or failed if PayPal says so, such as `ECHECK` for one paid from the bank of the operator. */
const Refund = Schema.Struct({
  id: Name,
  status: Schema.String,
  amount: Sum,
  status_details: Schema.optionalKey(Schema.Struct({ reason: Schema.optionalKey(Schema.String) })),
});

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

const stateOf = ({ dispute_outcome: outcome, status }: typeof Dispute.Type): Gateway.DisputeState => {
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
  balances: Schema.Array(
    Schema.Struct({
      total_balance: Sum,
      available_balance: Schema.optionalKey(Sum),
      withheld_balance: Schema.optionalKey(Sum),
    }),
  ),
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
/** The same of what PayPal does not always tell. */
const toldOf = (sum: typeof Sum.Type | undefined) => (sum === undefined ? Effect.succeed(null) : moneyOf(sum));

const isSame = (some: Money.Money, other: Money.Money): boolean =>
  some.currency.code === other.currency.code &&
  Option.contains(Money.inDecimals(some, other.currency.decimals), other.amount);

/** What PayPal tells about a payment. Others tell that it went back. */
const aboutPayments = [
  "PAYMENT.CAPTURE.COMPLETED",
  "PAYMENT.CAPTURE.PENDING",
  "PAYMENT.CAPTURE.DECLINED",
  "PAYMENT.CAPTURE.DENIED",
];

/**
 * What PayPal tells about a refund. A refund that PayPal pays from the bank of
 * the operator waits some days, and may fail then.
 */
const aboutRefunds = ["PAYMENT.CAPTURE.REFUNDED", "PAYMENT.REFUND.FAILED"];

/** What has been taken stays a payment, even if it has been paid back since. */
const taken = ["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"];

/** What has become of a payment, if it is ours. */
const outcomeOf = Effect.fnUntraced(function* (capture: typeof Capture.Type) {
  const payableId = Gateway.payableIn(capture.custom_id);
  if (Option.isNone(payableId)) return [];
  const payment = { payableId: payableId.value, reference: capture.id };
  // PayPal waits for the bank of the customer, or looks at the payment itself.
  if (capture.status === "PENDING") return [{ _tag: "Pending", ...payment }] satisfies ReadonlyArray<Gateway.Event>;
  if (!Array.contains(taken, capture.status)) {
    return [{ _tag: "Failed", ...payment, reason: capture.status }] satisfies ReadonlyArray<Gateway.Event>;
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
  ] satisfies ReadonlyArray<Gateway.Event>;
});

const outcomeFor = ({ purchase_units: [{ payments }] }: typeof Order.Type) =>
  Effect.map(Effect.forEach(payments?.captures ?? [], outcomeOf), Array.flatten);

const refundedBy = Effect.fnUntraced(function* (payment: string, { amount, id, status }: typeof Refund.Type) {
  if (status === "PENDING") return [];
  if (status !== "COMPLETED") return yield* Failure.refused(`The refund is ${status}.`);
  return [
    { _tag: "Refunded", payment, reference: id, amount: yield* moneyOf(amount) },
  ] satisfies ReadonlyArray<Gateway.Event>;
});

/** Refunds that PayPal took and then did not pay, such as one from the bank of the operator that failed. */
const unpaid = ["FAILED", "CANCELLED"];

/** What has become of a refund that PayPal took, as it tells later. One that it has not paid failed after all. */
const settledBy = (payment: string, refund: typeof Refund.Type) => {
  if (!Array.contains(unpaid, refund.status)) return refundedBy(payment, refund);
  const reason = refund.status_details?.reason;
  return Effect.succeed([
    {
      _tag: "RefundFailed",
      payment,
      reference: refund.id,
      reason: reason === undefined ? refund.status : `${refund.status}: ${reason}`,
    },
  ] satisfies ReadonlyArray<Gateway.Event>);
};

/** The words of PayPal for what went wrong. */
const explain = ({ details = [], error_description: short, message }: typeof Problem.Type): string =>
  Array.match(details, {
    onEmpty: () => message ?? short ?? "PayPal does not say what is wrong.",
    onNonEmpty: (all) =>
      Array.join(
        Array.map(all, ({ description, issue }) => (description === undefined ? issue : `${issue}: ${description}`)),
        " ",
      ),
  });

const understand = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, answer: Http.Answer) {
  return Http.isSuccess(answer)
    ? yield* Http.json(schema)(answer)
    : yield* Gateway.failure(answer.status, explain(yield* Http.json(Problem)(answer)));
});

/** Asks PayPal for a token of the app, and for what it may do. */
const grantWith = (client: HttpClient.HttpClient) => (settings: Settings) =>
  Http.exchange(
    client,
    HttpClientRequest.post(`${baseOf(settings)}/v1/oauth2/token`).pipe(
      HttpClientRequest.basicAuth(settings.clientId, settings.secret),
      HttpClientRequest.bodyUrlParams({ grant_type: "client_credentials" }),
    ),
  ).pipe(Effect.flatMap((answer) => understand(Granted, answer)));

/** Sends a request with a token of the app in the settings. */
type Sender = (
  settings: Settings,
  request: HttpClientRequest.HttpClientRequest,
) => Effect.Effect<Http.Answer, Failure.ModuleError>;

export const paypal = Gateway.make({
  settings: Settings,
  means: "online",
  notifications: {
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
  },
  open: Effect.fnUntraced(function* (settings) {
    const { verifying: client } = yield* Http.Http;
    const digest = yield* Digest.Digest;
    // wsctl keeps what it opened while the settings stay, and so the token, which serves for hours.
    const send: Sender = yield* Http.authorized(client, grantWith(client));
    const base = baseOf(settings);

    /** Names a request, so that PayPal does it only once. A name has 38 characters at most. */
    const nameRequest = (request: string) =>
      digest.digest(Digest.sha256, new TextEncoder().encode(request)).pipe(
        Effect.map((hash) => ({ "PayPal-Request-Id": Hex.encode(hash.slice(0, 16)) })),
        Effect.orDie,
      );

    const call = Effect.fn("PayPal.call")(function* <S extends Schema.Constraint>(
      schema: S,
      request: HttpClientRequest.HttpClientRequest,
    ) {
      return yield* understand(schema, yield* send(settings, request));
    });

    /** Asks for an order or a payment, which PayPal then tells in full. */
    const ask = <S extends Schema.Constraint>(schema: S, request: HttpClientRequest.HttpClientRequest) =>
      // Without being asked, PayPal tells little more than that it is done.
      call(schema, HttpClientRequest.setHeader(request, "Prefer", "return=representation"));

    /** Makes the setup token that the customer approved into a payment token, once. */
    const tokenFrom = Effect.fn("PayPal.tokenFrom")(function* (id: string) {
      const made = yield* call(
        PaymentToken,
        HttpClientRequest.post(`${base}/v3/vault/payment-tokens`, { headers: yield* nameRequest(`kept/${id}`) }).pipe(
          HttpClientRequest.bodyJsonUnsafe({ payment_source: { token: { id, type: "SETUP_TOKEN" } } }),
        ),
      );
      const kept: Gateway.Kept = {
        token: Redacted.make(made.id),
        label: made.payment_source.paypal?.email_address ?? "PayPal",
        expires: null,
      };
      return kept;
    });

    const verify = Effect.fn("PayPal.verify")(function* ({ body, headers }: Gateway.Notification) {
      const signed = yield* Schema.decodeUnknownEffect(Signature)(headers).pipe(
        Effect.catchTag("SchemaError", () => Failure.refused("The notification is not signed.")),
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
      return verdict === "SUCCESS" ? undefined : yield* Failure.refused("The notification is not signed by PayPal.");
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
      if (Option.isNone(payment)) return yield* Failure.unreachable("The refund does not say what it belongs to.");
      const capture = yield* ask(Capture, HttpClientRequest.get(`${base}/v2/payments/captures/${payment.value}`));
      return Option.isNone(Gateway.payableIn(capture.custom_id)) ? [] : yield* settledBy(capture.id, refund);
    });

    /** A dispute, if the payment that it is about is ours. */
    const disputed = Effect.fn("PayPal.disputed")(function* (name: string) {
      const dispute = yield* ask(Dispute, HttpClientRequest.get(`${base}/v1/customer/disputes/${name}`));
      const [disputedOne] = dispute.disputed_transactions;
      const payment = disputedOne?.seller_transaction_id;
      if (payment === undefined) return [];
      const capture = yield* ask(Capture, HttpClientRequest.get(`${base}/v2/payments/captures/${payment}`));
      if (Option.isNone(Gateway.payableIn(capture.custom_id))) return [];
      const state = stateOf(dispute);
      const due = dispute.seller_response_due_date;
      const event: Gateway.Event = {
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
      isTest: settings.sandbox,
      disputesPage: new URL(
        settings.sandbox ? "https://www.sandbox.paypal.com/disputes" : "https://www.paypal.com/disputes",
      ),
      // It also finds out whether the webhook is one of this account.
      balance: Effect.gen(function* () {
        const { balances } = yield* ask(Holdings, HttpClientRequest.get(`${base}/v1/reporting/balances`));
        return {
          balances: yield* Effect.forEach(balances, (each) =>
            Effect.gen(function* () {
              return {
                available: yield* toldOf(each.available_balance),
                inTransit: null,
                held: yield* toldOf(each.withheld_balance),
                total: yield* moneyOf(each.total_balance),
                // Money stays at PayPal until the operator takes it out there.
                payout: { _tag: "ByHand" },
              } satisfies Gateway.Balance;
            }),
          ),
          movements: [],
        };
      }).pipe(Effect.withSpan("PayPal.balance")),
      trial: Effect.gen(function* () {
        const id = yield* Gateway.named(Name, settings.webhookId);
        yield* ask(Schema.Struct({ id: Name }), HttpClientRequest.get(`${base}/v1/notifications/webhooks/${id}`));
        const { scope = "" } = yield* grantWith(client)(settings);
        if (settings.keepMethods && !Array.contains(String.split(scope, " "), vault)) {
          return yield* Failure.refused(
            "PayPal does not let this app keep payment methods. Switch on Save payment methods for the app in the PayPal Developer Dashboard, or ask PayPal to allow it.",
          );
        }
        return undefined;
      }).pipe(Effect.withSpan("PayPal.trial")),
      checkout: Effect.fn("PayPal.checkout")(function* (payable) {
        const { amount, cancelUrl, description, payableId, payer, number, returnUrl } = payable;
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
                locale: Gateway.localeOf(locales, payer),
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
          : yield* Failure.unreachable("PayPal does not say where the customer can pay.");
      }),

      returned: Effect.fn("PayPal.returned")(function* ({ amount, payableId }, parameters) {
        const id = yield* Gateway.named(Name, parameters["token"]);
        const find = ask(Order, HttpClientRequest.get(`${base}/v2/checkout/orders/${id}`));
        const order = yield* find;
        const [purchase] = order.purchase_units;
        if (purchase.custom_id !== payableId) return yield* Failure.refused("The payment is for something else.");
        if (order.status === "COMPLETED") return yield* outcomeFor(order);
        if (order.status !== "APPROVED") return [];

        // The invoice may have changed since the customer went to PayPal.
        const approved = purchase.amount === undefined ? null : yield* moneyOf(purchase.amount);
        if (approved === null || !isSame(approved, amount))
          return yield* Failure.refused("The customer approved another amount than is left to pay.");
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
        const { event_type: type } = yield* Gateway.notice(Schema.Struct({ event_type: Schema.String }))(notification);
        yield* verify(notification);
        if (Array.contains(aboutPayments, type))
          return yield* outcomeOf((yield* Gateway.notice(AboutPayment)(notification)).resource);
        if (Array.contains(aboutRefunds, type))
          return yield* refundOf((yield* Gateway.notice(AboutRefund)(notification)).resource);
        if (String.startsWith("CUSTOMER.DISPUTE.")(type))
          return yield* disputed((yield* Gateway.notice(AboutDispute)(notification)).resource.dispute_id);
        return [];
      }),

      ...(settings.keepMethods
        ? {
            // Only the holder can sign in to their account to approve it.
            keepsFromHolder: true,
            keep: Effect.fn("PayPal.keep")(function* ({ cancelUrl, customer, returnUrl }) {
              const now = yield* Clock.currentTimeMillis;
              const token = yield* call(
                SetupToken,
                HttpClientRequest.post(`${base}/v3/vault/setup-tokens`, {
                  headers: yield* nameRequest(`keep/${customer.id}/${now}`),
                }).pipe(
                  HttpClientRequest.bodyJsonUnsafe({
                    customer: { merchant_customer_id: customer.id },
                    payment_source: {
                      paypal: {
                        // Renewals are charged before the time that they pay for, of an amount that can change.
                        usage_pattern: "RECURRING_PREPAID",
                        usage_type: "MERCHANT",
                        permit_multiple_payment_tokens: false,
                        experience_context: {
                          locale: Gateway.localeOf(locales, customer),
                          return_url: returnUrl.href,
                          cancel_url: cancelUrl.href,
                          shipping_preference: "NO_SHIPPING",
                        },
                      },
                    },
                  }),
                ),
              );
              const approval = Array.findFirst(token.links ?? [], ({ rel }) => rel === "approve");
              return Option.isSome(approval)
                ? { _tag: "Redirect", url: approval.value.href, held: token.id }
                : yield* Failure.unreachable("PayPal does not say where the customer can approve it.");
            }),

            kept: Effect.fn("PayPal.kept")(function* (customer, _parameters, held) {
              if (held === null) return yield* Failure.refused("Nothing was begun at PayPal on this visit.");
              const id = yield* Gateway.named(VaultName, held);
              const token = yield* call(SetupToken, HttpClientRequest.get(`${base}/v3/vault/setup-tokens/${id}`));
              if (token.customer?.merchant_customer_id !== customer.id)
                return yield* Failure.refused("The account is for someone else.");
              if (token.status !== "APPROVED" && token.status !== "VAULTED")
                return yield* Failure.refused("The customer has not approved it.");
              const event: Gateway.Event = { _tag: "Kept", customerId: customer.id, kept: yield* tokenFrom(id) };
              return [event];
            }),

            charge: Effect.fn("PayPal.charge")(function* (payable, token, started) {
              const { amount, description, number, payableId } = payable;
              const value = yield* toPayPal(amount);
              const order = yield* ask(
                Order,
                HttpClientRequest.post(`${base}/v2/checkout/orders`, {
                  headers: yield* nameRequest(`charge/${payableId}/${value} ${amount.currency.code}`),
                }).pipe(
                  HttpClientRequest.bodyJsonUnsafe({
                    intent: "CAPTURE",
                    purchase_units: [
                      {
                        custom_id: payableId,
                        invoice_id: number,
                        description,
                        amount: { currency_code: amount.currency.code, value },
                      },
                    ],
                    payment_source: {
                      paypal: {
                        vault_id: yield* Gateway.named(VaultName, Redacted.value(token)),
                        // The pattern stays the one that the account was kept with, so a charge does not name it again.
                        stored_credential: {
                          payment_initiator: started === "customer" ? "CUSTOMER" : "MERCHANT",
                          usage: "SUBSEQUENT",
                        },
                      },
                    },
                  }),
                ),
              );
              return order.status === "COMPLETED"
                ? yield* outcomeFor(order)
                : yield* Failure.refused(`PayPal wants the customer to do something first: ${order.status}.`);
            }),

            forget: Effect.fn("PayPal.forget")(function* (token) {
              const id = yield* Gateway.named(VaultName, Redacted.value(token));
              const answer = yield* send(settings, HttpClientRequest.delete(`${base}/v3/vault/payment-tokens/${id}`));
              // What PayPal does not know any more is forgotten all the same.
              if (Http.isSuccess(answer) || answer.status === 404) return undefined;
              return yield* Gateway.failure(answer.status, explain(yield* Http.json(Problem)(answer)));
            }),
          }
        : {}),

      refund: Effect.fn("PayPal.refund")(function* (payment, amount, key) {
        const id = yield* Gateway.named(Name, payment);
        const value = yield* toPayPal(amount);
        const refund = yield* ask(
          Refund,
          HttpClientRequest.post(`${base}/v2/payments/captures/${id}/refund`, {
            headers: yield* nameRequest(`refund/${key}/${value}`),
          }).pipe(HttpClientRequest.bodyJsonUnsafe({ amount: { currency_code: amount.currency.code, value } })),
        );
        return yield* refundedBy(id, refund);
      }),
    } satisfies Gateway.Gateway;
  }),
});
