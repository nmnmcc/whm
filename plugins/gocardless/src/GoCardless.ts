/**
 * Bank debits through GoCardless. The customer gives a mandate on a page of
 * GoCardless, from which wsctl then collects. A mandate is made to be used
 * again, so it is kept as a payment method of the customer. A debit takes
 * some days, in which the invoice waits for it.
 *
 * GoCardless signs its notifications with the secret of the endpoint. An event
 * only names what it is about, which is asked of GoCardless, since events may
 * come late, twice or in another order.
 *
 * A debit that fails after it was paid, or that the customer has their bank
 * take back, is a dispute that is lost at once: nobody can answer it.
 *
 * @see https://docs.gocardless.com/api-reference/
 */
import { Domain, Failure, Gateway, Http, Money, Sameness, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Redacted, Schema, Stream, String } from "effect";
import { Mac } from "effect/crypto";
import { Headers, HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({
  sandbox: Setting.Flag,
  accessToken: Setting.Secret,
  webhookSecret: Setting.Secret,
});

const version = "2015-07-06";

const baseOf = ({ sandbox }: typeof Settings.Type): string =>
  sandbox ? "https://api-sandbox.gocardless.com" : "https://api.gocardless.com";

/** GoCardless writes every amount as a whole number of cents, as all of its currencies have them. */
const toGoCardless = (money: Money.Money) => Money.toUnits(money, 2);

const fromGoCardless = (units: Money.Amount.Amount, code: Domain.CurrencyCode) => Money.fromUnits(units, code, 2);

/** The names of GoCardless for what it keeps. They become parts of addresses. */
const Name = Schema.String.check(Schema.isPattern(/^\w{1,64}$/));

const Metadata = Schema.Record(Schema.String, Schema.String);

const Problem = Schema.Struct({
  error: Schema.Struct({
    type: Schema.String,
    message: Schema.String,
    errors: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          reason: Schema.optionalKey(Schema.String),
          links: Schema.optionalKey(Schema.Struct({ conflicting_resource_id: Schema.optionalKey(Name) })),
        }),
      ),
    ),
  }),
});

const BillingRequest = Schema.Struct({
  billing_requests: Schema.Struct({
    id: Name,
    status: Schema.String,
    metadata: Metadata,
    links: Schema.Struct({ mandate_request_mandate: Schema.optionalKey(Name) }),
  }),
});

const Flow = Schema.Struct({ billing_request_flows: Schema.Struct({ authorisation_url: Gateway.Page }) });

const PaymentFields = Schema.Struct({
  id: Name,
  status: Schema.String,
  amount: Money.Amount.Amount,
  amount_refunded: Money.Amount.Amount,
  currency: Domain.CurrencyCode,
  metadata: Metadata,
});
const Payment = Schema.Struct({ payments: PaymentFields });
type Payment = typeof PaymentFields.Type;

const Mandate = Schema.Struct({
  mandates: Schema.Struct({
    id: Name,
    status: Schema.String,
    metadata: Metadata,
    links: Schema.Struct({ customer_bank_account: Name }),
  }),
});

const BankAccount = Schema.Struct({
  customer_bank_accounts: Schema.Struct({
    bank_name: Schema.NullOr(Schema.String),
    account_number_ending: Schema.NullOr(Schema.String),
  }),
});

const Refund = Schema.Struct({
  refunds: Schema.Struct({
    id: Name,
    status: Schema.String,
    amount: Money.Amount.Amount,
    currency: Domain.CurrencyCode,
    links: Schema.Struct({ payment: Name }),
  }),
});

const Events = Schema.Struct({
  events: Schema.Array(
    Schema.Struct({
      resource_type: Schema.String,
      action: Schema.String,
      links: Schema.Struct({
        payment: Schema.optionalKey(Name),
        mandate: Schema.optionalKey(Name),
        refund: Schema.optionalKey(Name),
        billing_request: Schema.optionalKey(Name),
      }),
      details: Schema.optionalKey(Schema.Struct({ cause: Schema.optionalKey(Schema.String) })),
    }),
  ),
});
type Told = (typeof Events.Type)["events"][number];

/** Where a list of GoCardless goes on, if it does. */
const Meta = Schema.Struct({ cursors: Schema.Struct({ after: Schema.NullOr(Schema.String) }) });

const Payouts = Schema.Struct({
  payouts: Schema.Array(
    Schema.Struct({
      id: Name,
      amount: Money.Amount.Amount,
      currency: Domain.CurrencyCode,
      arrival_date: Schema.NullOr(Domain.CalendarDate),
      /** What stands on the statement of the bank. */
      reference: Schema.String,
      status: Schema.String,
    }),
  ),
  meta: Meta,
});

/** What is in a payout: the payments that went out with it, and what was taken from it. */
const PayoutItems = Schema.Struct({
  payout_items: Schema.Array(
    Schema.Struct({ type: Schema.String, links: Schema.Struct({ payment: Schema.optionalKey(Name) }) }),
  ),
  meta: Meta,
});

/** So many days before it arrives a payout can have been made, over weekends and holidays. */
const underwayFor = 14;

/** The currencies that GoCardless collects. */
const currencies = Array.map(["AUD", "CAD", "DKK", "EUR", "GBP", "NZD", "SEK", "USD"], (code) =>
  Domain.CurrencyCode.make(code),
);

/** A debit on its way, which the bank may still refuse. */
const underway = ["pending_customer_approval", "pending_submission", "submitted"];

/** A debit whose money has arrived at GoCardless, and one that has been passed on. */
const collected = ["confirmed", "paid_out"];

/** A mandate that can be charged no more. One that is cancelled can be reinstated, but is then asked for anew. */
const ended = ["cancelled", "failed", "expired", "blocked", "consumed"];

/**
 * A refund that did not reach the customer after GoCardless had taken the
 * money for it, which it then gives back. It may fail after GoCardless said
 * that it was paid.
 */
const bounced = ["bounced", "funds_returned"];

/** Which customer of ours a mandate, or a request for one, belongs to. Others are not ours. */
const holderIn = (metadata: Readonly<Record<string, string>>) =>
  Schema.decodeUnknownOption(Gateway.CustomerId)(metadata["wsctl"]);

/** What whoever pays is told of the causes that GoCardless names. */
const causes: Readonly<Record<string, Gateway.FailureCause>> = {
  insufficient_funds: "funds",
  invalid_bank_details: "details",
  customer_approval_denied: "unconfirmed",
  direct_debit_not_enabled: "disallowed",
  authorisation_disputed: "closed",
  bank_account_closed: "closed",
  bank_account_transferred: "closed",
  mandate_cancelled: "closed",
  mandate_expired: "closed",
  refer_to_payer: "declined",
};

/** What has become of a debit, if it is ours. */
const outcomeOf = (payment: Payment, reason: string, isReinstated = false): ReadonlyArray<Gateway.Event> => {
  const payableId = Gateway.payableIn(payment.metadata["wsctl"]);
  if (Option.isNone(payableId)) return [];
  const debit = { payableId: payableId.value, reference: payment.id };
  const amount = fromGoCardless(payment.amount, payment.currency);
  // It names the debit, which has no other dispute than being taken back.
  const takenBack = (state: "lost" | "won"): Gateway.Event => ({
    _tag: "Disputed",
    payment: payment.id,
    reference: payment.id,
    amount,
    reason,
    state,
    dueBy: null,
    fee: null,
    takesBack: true,
  });
  const paid: Gateway.Event = { _tag: "Paid", ...debit, amount, fee: null, kept: null };
  if (Array.contains(underway, payment.status)) return [{ _tag: "Pending", ...debit }];
  if (Array.contains(collected, payment.status)) return isReinstated ? [paid, takenBack("won")] : [paid];
  // Of a debit that the books do not have yet, only the failure counts. Of one that they have, only what is taken back.
  if (payment.status === "failed")
    return [{ _tag: "Failed", ...debit, reason, cause: causes[reason] }, takenBack("lost")];
  if (payment.status === "charged_back") return [takenBack("lost")];
  return [{ _tag: "Failed", ...debit, reason, cause: causes[reason] }];
};

/** Whoever pays gives a mandate for it, which is the customer's own. wsctl offers this way to nobody else. */
const giverOf = ({ holder }: Gateway.Payable) =>
  holder === null ? Failure.refused("Only the customer can give a mandate.") : Effect.succeed(holder);

/** The words of GoCardless for what went wrong, and what a repeated request made already, if that is why. */
const explain = ({ error }: typeof Problem.Type) => ({
  detail: error.message,
  made: Array.findFirst(error.errors ?? [], ({ reason }) => reason === "idempotent_creation_conflict").pipe(
    Option.flatMapNullishOr(({ links }) => links?.conflicting_resource_id),
  ),
});

export const gocardless = Gateway.make({
  settings: Settings,
  means: "debit",
  // GoCardless sends all of its events, as nobody chooses them there.
  notifications: { events: [], before: "webhookSecret" },
  open: Effect.fnUntraced(function* (settings) {
    const { verifying: client } = yield* Http.Http;
    const signed = Effect.provideService(Mac.Mac, yield* Mac.Mac);
    const base = baseOf(settings);

    const send = (request: HttpClientRequest.HttpClientRequest) =>
      Http.exchange(
        client,
        request.pipe(
          HttpClientRequest.bearerToken(settings.accessToken),
          HttpClientRequest.setHeaders({ "GoCardless-Version": version, Accept: "application/json" }),
        ),
      );

    const understood = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, answer: Http.Answer) {
      if (Http.isSuccess(answer)) return yield* Http.json(schema)(answer);
      // The words of GoCardless would repeat nothing of the token, but say little more.
      if (answer.status === 401) return yield* Failure.refused("GoCardless does not accept the access token.");
      return yield* Gateway.failure(answer.status, explain(yield* Http.json(Problem)(answer)).detail);
    });

    const get = <S extends Schema.Constraint>(schema: S, path: string) =>
      Effect.flatMap(send(HttpClientRequest.get(`${base}${path}`)), (answer) => understood(schema, answer));

    /**
     * Asks GoCardless to make something once for a key. What a repeated
     * request made already is asked for instead.
     */
    const make = Effect.fn("GoCardless.make")(function* <S extends Schema.Constraint>(
      schema: S,
      path: string,
      body: object,
      key: string | null,
    ) {
      const answer = yield* send(
        HttpClientRequest.post(`${base}${path}`, { headers: key === null ? {} : { "Idempotency-Key": key } }).pipe(
          HttpClientRequest.bodyJsonUnsafe(body),
        ),
      );
      if (answer.status !== 409) return yield* understood(schema, answer);
      const { made } = explain(yield* Http.json(Problem)(answer));
      return Option.isSome(made) ? yield* get(schema, `${path}/${made.value}`) : yield* understood(schema, answer);
    });

    /** All that a list has, five hundred at a time. */
    const allOf = <A, S extends Schema.Codec<{ readonly meta: typeof Meta.Type }, unknown>>(
      schema: S,
      path: string,
      parameters: Readonly<Record<string, string>>,
      entries: (page: S["Type"]) => ReadonlyArray<A>,
    ) =>
      Stream.paginate({}, (after) =>
        Effect.map(get(schema, `${path}?${new URLSearchParams({ ...parameters, limit: "500", ...after })}`), (page) => [
          entries(page),
          Option.map(Option.fromNullishOr(page.meta.cursors.after), (cursor) => ({ after: cursor })),
        ]),
      ).pipe(Stream.runCollect);

    const paymentOf = (id: string) => Effect.map(get(Payment, `/payments/${id}`), ({ payments }) => payments);

    /** A mandate of a customer of ours, as the customer knows it. */
    const keptOf = Effect.fn("GoCardless.keptOf")(function* (id: string) {
      const { mandates: mandate } = yield* get(Mandate, `/mandates/${id}`);
      const { customer_bank_accounts: account } = yield* get(
        BankAccount,
        `/customer_bank_accounts/${mandate.links.customer_bank_account}`,
      );
      const kept: Gateway.Kept = {
        token: Redacted.make(mandate.id),
        label: String.trim(`${account.bank_name ?? ""} •••• ${account.account_number_ending ?? ""}`),
        expires: null,
      };
      return { mandate, kept };
    });

    /** A mandate that the customer has given, which is kept for them. */
    const given = Effect.fn("GoCardless.given")(function* (request: (typeof BillingRequest.Type)["billing_requests"]) {
      const holder = holderIn(request.metadata);
      const id = request.links.mandate_request_mandate;
      if (Option.isNone(holder) || request.status !== "fulfilled" || id === undefined) return Option.none();
      const { kept } = yield* keptOf(id);
      return Option.some({ _tag: "Kept", customerId: holder.value, kept } satisfies Gateway.Event);
    });

    /** Collects what is left to pay by debit from a mandate. */
    const collect = Effect.fn("GoCardless.collect")(function* (payable: Gateway.Payable, mandate: string, key: string) {
      const { amount, description, payableId } = payable;
      const { payments } = yield* make(
        Payment,
        "/payments",
        {
          payments: {
            amount: yield* toGoCardless(amount),
            currency: amount.currency.code,
            description,
            metadata: { wsctl: payableId },
            links: { mandate },
          },
        },
        key,
      );
      return outcomeOf(payments, payments.status);
    });

    /** Asks the customer for a mandate on a page of GoCardless, for a payment or for nothing yet. */
    const askForMandate = Effect.fn("GoCardless.askForMandate")(function* (
      customer: Gateway.Holder,
      currency: Domain.CurrencyCode,
      metadata: Readonly<Record<string, string>>,
      { cancelUrl, returnUrl }: { readonly returnUrl: URL; readonly cancelUrl: URL },
    ) {
      const { billing_requests: request } = yield* make(
        BillingRequest,
        "/billing_requests",
        {
          billing_requests: {
            mandate_request: { currency, metadata: { wsctl: customer.id } },
            metadata: { ...metadata, wsctl: customer.id },
          },
        },
        null,
      );
      const { billing_request_flows: flow } = yield* make(
        Flow,
        "/billing_request_flows",
        {
          billing_request_flows: {
            redirect_uri: returnUrl.href,
            exit_uri: cancelUrl.href,
            prefilled_customer: { email: customer.email },
            links: { billing_request: request.id },
          },
        },
        null,
      );
      return { _tag: "Redirect", url: flow.authorisation_url } as const;
    });

    /** The request for a mandate that a customer comes back from. */
    const requestOf = Effect.fnUntraced(function* (
      parameters: Readonly<Record<string, string>>,
      customer: Gateway.Holder,
    ) {
      const id = yield* Gateway.named(Name, parameters["billing_request_id"]);
      const { billing_requests: request } = yield* get(BillingRequest, `/billing_requests/${id}`);
      return Option.contains(holderIn(request.metadata), customer.id)
        ? request
        : yield* Failure.refused("The mandate is for someone else.");
    });

    /** What an event tells of, as GoCardless knows it now. */
    const news = Effect.fn("GoCardless.news")(function* ({ action, details, links, resource_type: type }: Told) {
      if (type === "payments" && links.payment !== undefined) {
        const payment = yield* paymentOf(links.payment);
        return outcomeOf(payment, details?.cause ?? payment.status, action === "chargeback_cancelled");
      }
      if (type === "mandates" && links.mandate !== undefined && Array.contains(ended, action)) {
        const { mandates: mandate } = yield* get(Mandate, `/mandates/${links.mandate}`);
        return Option.isSome(holderIn(mandate.metadata)) && Array.contains(ended, mandate.status)
          ? [{ _tag: "Lapsed", token: Redacted.make(mandate.id) } satisfies Gateway.Event]
          : [];
      }
      if (type === "billing_requests" && action === "fulfilled" && links.billing_request !== undefined) {
        const { billing_requests: request } = yield* get(BillingRequest, `/billing_requests/${links.billing_request}`);
        return Option.toArray(yield* given(request));
      }
      if (type === "refunds" && links.refund !== undefined) {
        const { refunds: refund } = yield* get(Refund, `/refunds/${links.refund}`);
        const isPaid = refund.status === "paid";
        if (!isPaid && !Array.contains(bounced, refund.status)) return [];
        const payment = yield* paymentOf(refund.links.payment);
        if (Option.isNone(Gateway.payableIn(payment.metadata["wsctl"]))) return [];
        const told: Gateway.Event = isPaid
          ? {
              _tag: "Refunded",
              payment: payment.id,
              reference: refund.id,
              amount: fromGoCardless(refund.amount, refund.currency),
            }
          : { _tag: "RefundFailed", payment: payment.id, reference: refund.id, reason: refund.status };
        return [told];
      }
      return [];
    });

    return {
      currencies,
      isTest: settings.sandbox,

      trial: Effect.asVoid(get(Schema.Struct({ events: Schema.Array(Schema.Struct({})) }), "/events")).pipe(
        Effect.withSpan("GoCardless.trial"),
      ),

      paysFromKept: true,

      checkout: (payable) =>
        Effect.flatMap(giverOf(payable), (holder) =>
          askForMandate(holder, payable.amount.currency.code, { payable: payable.payableId }, payable),
        ),

      returned: Effect.fn("GoCardless.returned")(function* (payable, parameters) {
        const request = yield* requestOf(parameters, yield* giverOf(payable));
        if (request.metadata["payable"] !== payable.payableId)
          return yield* Failure.refused("The mandate is for something else.");
        const kept = yield* given(request);
        // GoCardless says by notification when the mandate is there, and it is then charged as any other.
        if (Option.isNone(kept) || request.links.mandate_request_mandate === undefined) return [];
        const debit = yield* collect(payable, request.links.mandate_request_mandate, `pay/${request.id}`);
        return [kept.value, ...debit];
      }),

      notified: Effect.fn("GoCardless.notified")(function* (notification) {
        const signatures = Option.toArray(Headers.get(notification.headers, "webhook-signature"));
        if (!(yield* signed(Sameness.isSigned(settings.webhookSecret, notification.body, signatures))))
          return yield* Failure.refused("The notification is not signed by GoCardless.");
        const { events } = yield* Gateway.notice(Events)(notification);
        return Array.flatten(yield* Effect.forEach(events, news));
      }),

      // A debit from a mandate is the same whoever starts it: GoCardless has no word for that.
      charge: Effect.fn("GoCardless.charge")(function* (payable, token) {
        const mandate = yield* Gateway.named(Name, Redacted.value(token));
        const units = yield* toGoCardless(payable.amount);
        // A debit that failed is not tried again by itself, so the next one is a new debit with a key of its day.
        const today = DateTime.formatIsoDate(yield* DateTime.now);
        return yield* collect(payable, mandate, `charge/${payable.payableId}/${units}/${today}`);
      }),

      refund: Effect.fn("GoCardless.refund")(function* (reference, amount, key) {
        const id = yield* Gateway.named(Name, reference);
        const payment = yield* paymentOf(id);
        if (payment.currency !== amount.currency.code)
          return yield* Failure.refused(`The payment was made in ${payment.currency}.`);
        const units = yield* toGoCardless(amount);
        const total = Money.Amount.sum(units, payment.amount_refunded);
        const { refunds: refund } = yield* make(
          Refund,
          "/refunds",
          {
            refunds: {
              amount: units,
              // GoCardless wants to hear what it pays back of the payment in all, which tells a repeated request.
              total_amount_confirmation: total,
              metadata: { wsctl: key },
              links: { payment: id },
            },
          },
          `refund/${key}/${units}`,
        );
        return refund.status === "paid"
          ? [{ _tag: "Refunded", payment: id, reference: refund.id, amount } satisfies Gateway.Event]
          : [];
      }),

      settlements: Effect.fn("GoCardless.settlements")(function* (since) {
        const from = Domain.Days.addDays(since, -underwayFor);
        const parameters = { "created_at[gte]": `${from}T00:00:00.000Z`, payout_type: "merchant", status: "paid" };
        const payouts = yield* allOf(Payouts, "/payouts", parameters, (page) => page.payouts);
        const sent = Array.flatMap(payouts, ({ arrival_date: day, ...payout }) =>
          day === null || day < since ? [] : [{ day, ...payout }],
        );
        return yield* Effect.forEach(
          sent,
          Effect.fnUntraced(function* ({ amount, currency, day, id, reference: statement }) {
            const items = yield* allOf(PayoutItems, "/payout_items", { payout: id }, (page) => page.payout_items);
            const out = Array.filter(items, ({ type }) => type === "payment_paid_out");
            return {
              reference: id,
              day,
              amount: fromGoCardless(amount, currency),
              statement,
              payments: Array.flatMap(out, ({ links }) => Array.fromNullishOr(links.payment)),
            } satisfies Gateway.Settlement;
          }),
        );
      }),

      forget: Effect.fn("GoCardless.forget")(function* (token) {
        const id = yield* Gateway.named(Name, Redacted.value(token));
        const { mandates: mandate } = yield* get(Mandate, `/mandates/${id}`);
        if (Array.contains(ended, mandate.status)) return;
        yield* make(Mandate, `/mandates/${id}/actions/cancel`, {}, null);
      }),

      keep: ({ currency, customer, ...addresses }) => askForMandate(customer, currency, {}, addresses),

      kept: Effect.fn("GoCardless.kept")(function* (customer, parameters) {
        const request = yield* requestOf(parameters, customer);
        if (request.status === "cancelled") return yield* Failure.refused("The customer has given no mandate.");
        return Option.toArray(yield* given(request));
      }),
    } satisfies Gateway.Gateway;
  }),
});
