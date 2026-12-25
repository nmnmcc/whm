/**
 * Payments through Mollie, on a page of Mollie. With the setting to keep
 * payment methods, a payment is the first of a series, after which Mollie
 * holds a mandate to charge the same card, PayPal account or bank account
 * again. A card can also be kept without paying: Mollie checks it with a
 * payment of nothing.
 *
 * Mollie signs nothing that it sends. A notification names a payment that has
 * changed, which is then asked of Mollie: one that someone else sends tells
 * nothing that Mollie does not say itself.
 *
 * A chargeback cannot be answered through the API of Mollie. It is a dispute
 * that is lost at once, and won if Mollie reverses it.
 */
import { Domain, Failure, Gateway, Http, Money, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Redacted, Schema, String } from "effect";
import { HttpClientRequest } from "effect/http";

/** Whether payments are made in test mode follows from the key. */
const Settings = Schema.Struct({ keepMethods: Setting.Flag, apiKey: Setting.Secret });

const base = "https://api.mollie.com/v2";

/** The names of Mollie, which begin with what they name, such as `tr_` for a payment. They become parts of addresses. */
const Name = Schema.String.check(Schema.isPattern(/^[a-z]{2,4}_[A-Za-z0-9]{1,28}$/));

const Amount = Schema.Struct({ currency: Domain.CurrencyCode, value: Schema.String });

const Problem = Schema.Struct({ detail: Schema.String });

/** Mollie writes ISK and JPY in whole units, and all of its other currencies with two decimals. */
const decimalsOf = (code: Domain.CurrencyCode): number => (code === "ISK" || code === "JPY" ? 0 : 2);

/** An amount as Mollie writes it: a currency and a decimal number with exactly its decimals. */
const toMollie = (money: Money.Money) =>
  Effect.map(Money.toDecimal(money, decimalsOf(money.currency.code)), (value) => ({
    currency: money.currency.code,
    value,
  }));

const fromMollie = ({ currency, value }: typeof Amount.Type) =>
  Money.fromDecimal(value, currency, decimalsOf(currency), "Mollie");

const Refund = Schema.Struct({ id: Name, status: Schema.String, amount: Amount });

const Chargeback = Schema.Struct({
  id: Name,
  amount: Amount,
  /** Only for direct debits, as the bank gives it. */
  reason: Schema.optionalKey(Schema.NullOr(Schema.Struct({ code: Schema.String }))),
  reversedAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const PaymentFields = Schema.Struct({
  id: Name,
  status: Schema.String,
  amount: Amount,
  sequenceType: Schema.optionalKey(Schema.String),
  customerId: Schema.optionalKey(Schema.NullOr(Name)),
  mandateId: Schema.optionalKey(Schema.NullOr(Name)),
  metadata: Schema.optionalKey(Schema.Unknown),
  details: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        failureReason: Schema.optionalKey(Schema.String),
        cardCountryCode: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
  amountChargedBack: Schema.optionalKey(Amount),
  links: Schema.Struct({ checkout: Schema.optionalKey(Schema.NullOr(Schema.Struct({ href: Gateway.Page }))) }),
  embedded: Schema.optionalKey(
    Schema.Struct({
      refunds: Schema.optionalKey(Schema.Array(Refund)),
      chargebacks: Schema.optionalKey(Schema.Array(Chargeback)),
    }),
  ),
}).pipe(Schema.encodeKeys({ links: "_links", embedded: "_embedded" }));
type Payment = typeof PaymentFields.Type;

const Customer = Schema.Struct({ id: Name });

const Mandate = Schema.Struct({
  id: Name,
  status: Schema.String,
  method: Schema.String,
  details: Schema.Struct({
    cardNumber: Schema.optionalKey(Schema.NullOr(Schema.String)),
    cardLabel: Schema.optionalKey(Schema.NullOr(Schema.String)),
    cardExpiryDate: Schema.optionalKey(Schema.NullOr(Schema.String)),
    consumerAccount: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
});

/** What wsctl gives a payment to keep: the payable it pays, or the customer for whom it keeps a card. */
const Marks = Schema.Struct({ wsctl: Schema.optionalKey(Schema.String), holder: Schema.optionalKey(Schema.String) });

const marksOf = (payment: Payment): typeof Marks.Type =>
  Option.getOrElse(Schema.decodeUnknownOption(Marks)(payment.metadata), () => ({}));

/** The languages of the pages of Mollie. It has none for Brazil, Japan or China, whose customers read the browser's. */
const locales: Readonly<Partial<Record<Domain.Language, string>>> = { en: "en_US", de: "de_DE", fr: "fr_FR" };

/** Those of some countries that Mollie has apart. */
const regional = ["de_AT", "de_CH", "de_LU", "en_BE", "en_GB", "en_NL", "fr_BE", "fr_LU"];

const localeOf = ({ country, language }: Gateway.Payer) => {
  const usual = locales[language];
  if (usual === undefined) return {};
  const own = `${String.slice(0, 2)(usual)}_${country ?? ""}`;
  return { locale: Array.contains(regional, own) ? own : usual };
};

/** A mandate and the customer of Mollie that it belongs to, which is what charging it needs. */
const tokenOf = (customer: string, mandate: string) => Redacted.make(`${customer}/${mandate}`);

const lastOf = (text: string | null | undefined) => String.slice(-4)(text ?? "");

const labelOf = (name: string, last: string) => String.trim(`${name} •••• ${last}`);

/** How the holder knows what a mandate charges. A card ends in a month. */
const describe = ({ details, method }: typeof Mandate.Type) => {
  if (method === "creditcard") {
    return {
      label: labelOf(details.cardLabel ?? "", details.cardNumber ?? ""),
      expires: Option.getOrNull(Schema.decodeOption(Gateway.Month)(String.slice(0, 7)(details.cardExpiryDate ?? ""))),
    };
  }
  if (method === "paypal") return { label: details.consumerAccount ?? "PayPal", expires: null };
  return { label: labelOf("IBAN", lastOf(details.consumerAccount)), expires: null };
};

/** Statuses of a payment that are final without the money. */
const unpaid = ["canceled", "expired", "failed"];

/** What whoever pays is told of the reasons that Mollie gives for cards, and of the statuses that need none. */
const causes: Readonly<Record<string, Gateway.FailureCause>> = {
  insufficient_funds: "funds",
  card_expired: "expired",
  invalid_card_holder_name: "details",
  invalid_card_number: "details",
  invalid_cvv: "details",
  authentication_abandoned: "unconfirmed",
  authentication_failed: "unconfirmed",
  authentication_required: "unconfirmed",
  invalid_card_type: "disallowed",
  inactive_card: "closed",
  canceled: "abandoned",
  expired: "abandoned",
  card_declined: "declined",
  possible_fraud: "declined",
  refused_by_issuer: "declined",
};

/** Where the customer pays. */
const checkoutOf = ({ links }: Payment) =>
  links.checkout === undefined || links.checkout === null
    ? Failure.unreachable("Mollie gave no page to pay on.")
    : Effect.succeed({ _tag: "Redirect", url: links.checkout.href } as const);

/** What has become of a payment for a payable, if it is ours, and of the money that was paid back or taken back since. */
const outcomeOf = Effect.fnUntraced(function* (payment: Payment, kept: Gateway.Kept | null) {
  const payableId = Gateway.payableIn(marksOf(payment).wsctl);
  if (Option.isNone(payableId)) return [];
  const own = { payableId: payableId.value, reference: payment.id };
  if (payment.status === "pending" || payment.status === "authorized")
    return [{ _tag: "Pending", ...own } satisfies Gateway.Event];
  if (Array.contains(unpaid, payment.status)) {
    const reason = payment.details?.failureReason ?? payment.status;
    return [{ _tag: "Failed", ...own, reason, cause: causes[reason] } satisfies Gateway.Event];
  }
  if (payment.status !== "paid") return [];
  const paid: Gateway.Event = {
    _tag: "Paid",
    ...own,
    amount: yield* fromMollie(payment.amount),
    fee: null,
    kept,
    ...Gateway.cardFrom(payment.details?.cardCountryCode),
  };
  // A refund that fails after Mollie took it is told of as well. Its money goes back to the balance of the operator.
  const refunds = yield* Effect.forEach(
    Array.filter(payment.embedded?.refunds ?? [], ({ status }) => status === "refunded" || status === "failed"),
    Effect.fnUntraced(function* (refund) {
      if (refund.status === "failed") {
        const { id: reference, status: reason } = refund;
        return { _tag: "RefundFailed", payment: payment.id, reference, reason } satisfies Gateway.Event;
      }
      const amount = yield* fromMollie(refund.amount);
      return { _tag: "Refunded", payment: payment.id, reference: refund.id, amount } satisfies Gateway.Event;
    }),
  );
  const chargebacks = yield* Effect.forEach(
    payment.embedded?.chargebacks ?? [],
    Effect.fnUntraced(function* (chargeback) {
      return {
        _tag: "Disputed",
        payment: payment.id,
        reference: chargeback.id,
        amount: yield* fromMollie(chargeback.amount),
        reason: chargeback.reason?.code ?? "chargeback",
        state: chargeback.reversedAt === undefined || chargeback.reversedAt === null ? "lost" : "won",
        dueBy: null,
        fee: null,
        takesBack: true,
      } satisfies Gateway.Event;
    }),
  );
  return [paid, ...refunds, ...chargebacks];
});

export const mollie = Gateway.make({
  settings: Settings,
  means: "online",
  open: Effect.fnUntraced(function* ({ apiKey, keepMethods }) {
    const { verifying: client } = yield* Http.Http;

    const send = (request: HttpClientRequest.HttpClientRequest) =>
      Http.exchange(client, request.pipe(HttpClientRequest.bearerToken(apiKey), HttpClientRequest.acceptJson));

    const understood = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, answer: Http.Answer) {
      if (Http.isSuccess(answer)) return yield* Http.json(schema)(answer);
      if (answer.status === 401) return yield* Failure.refused("Mollie does not accept the API key.");
      return yield* Gateway.failure(answer.status, (yield* Http.json(Problem)(answer)).detail);
    });

    const get = <S extends Schema.Constraint>(schema: S, path: string) =>
      Effect.flatMap(send(HttpClientRequest.get(`${base}${path}`)), (answer) => understood(schema, answer));

    /** Asks Mollie to make something. A key makes Mollie answer a repeated request within an hour as the first. */
    const make = <S extends Schema.Constraint>(schema: S, path: string, body: object, key: string | null) =>
      Effect.flatMap(
        send(
          HttpClientRequest.post(`${base}${path}`, { headers: key === null ? {} : { "Idempotency-Key": key } }).pipe(
            HttpClientRequest.bodyJsonUnsafe(body),
          ),
        ),
        (answer) => understood(schema, answer),
      );

    /** A payment with the refunds that it has, and the chargebacks, if there are any. Nothing if Mollie knows none. */
    const paymentOf = Effect.fn("Mollie.paymentOf")(function* (id: string) {
      const answer = yield* send(HttpClientRequest.get(`${base}/payments/${id}?embed=refunds`));
      if (answer.status === 404) return Option.none<Payment>();
      const payment = yield* understood(PaymentFields, answer);
      if (payment.amountChargedBack === undefined) return Option.some<Payment>(payment);
      const { embedded } = yield* get(PaymentFields, `/payments/${id}?embed=chargebacks`);
      const chargebacks = embedded?.chargebacks ?? [];
      return Option.some<Payment>({ ...payment, embedded: { ...payment.embedded, chargebacks } });
    });

    /** What the holder gave in a first payment, if Mollie holds a mandate for it. */
    const keptBy = Effect.fn("Mollie.keptBy")(function* (payment: Payment) {
      const { customerId: customer, mandateId: id, sequenceType } = payment;
      if (sequenceType !== "first" || customer === undefined || customer === null || id === undefined || id === null)
        return null;
      const mandate = yield* get(Mandate, `/customers/${customer}/mandates/${id}`);
      if (mandate.status === "invalid") return null;
      return { token: tokenOf(customer, mandate.id), ...describe(mandate) } satisfies Gateway.Kept;
    });

    /** A customer of Mollie for each payment method that is kept, as the mandates of one are charged by choosing one. */
    const holderOf = (customer: Gateway.Holder) =>
      make(
        Customer,
        "/customers",
        { name: customer.name, email: customer.email, metadata: { wsctl: customer.id } },
        null,
      );

    /** What a mandate of a token is, and the customer of Mollie that it belongs to. */
    const mandateOf = Effect.fnUntraced(function* (token: Redacted.Redacted) {
      const [customer, mandate = ""] = String.split(Redacted.value(token), "/");
      return { customer: yield* Gateway.named(Name, customer), mandate: yield* Gateway.named(Name, mandate) };
    });

    const keeps = keepMethods
      ? {
          // A mandate of a first payment is for recurring payments, which Mollie charges without the customer.
          chargesAbsentOnly: true,
          charge: Effect.fn("Mollie.charge")(function* (
            payable: Gateway.Payable,
            token: Redacted.Redacted,
            started: Gateway.Started,
          ) {
            if (started === "customer")
              return yield* Failure.refused(
                "Mollie charges a mandate only without the customer, who pays on its page instead.",
              );
            const { customer, mandate } = yield* mandateOf(token);
            const amount = yield* toMollie(payable.amount);
            // Mollie charges at once, so a request that is repeated must not charge again. It knows a key for an hour.
            const today = DateTime.formatIsoDate(yield* DateTime.now);
            const payment = yield* make(
              PaymentFields,
              "/payments",
              {
                amount,
                description: payable.description,
                sequenceType: "recurring",
                customerId: customer,
                mandateId: mandate,
                webhookUrl: payable.notifyUrl.href,
                metadata: { wsctl: payable.payableId },
              },
              `charge/${payable.payableId}/${amount.value}/${today}`,
            );
            return yield* outcomeOf(payment, null);
          }),

          forget: Effect.fn("Mollie.forget")(function* (token: Redacted.Redacted) {
            const { customer, mandate } = yield* mandateOf(token);
            const answer = yield* send(HttpClientRequest.delete(`${base}/customers/${customer}/mandates/${mandate}`));
            // One that is gone already is forgotten as well.
            if (Http.isSuccess(answer) || answer.status === 404 || answer.status === 410) return;
            yield* understood(Schema.Unknown, answer);
          }),

          // Mollie checks a card with a payment of nothing. It keeps other ways to pay only from a payment.
          keep: Effect.fn("Mollie.keep")(function* (keeping: Gateway.Keeping) {
            const { cancelUrl, currency, customer, description, notifyUrl, returnUrl } = keeping;
            const { id } = yield* holderOf(customer);
            const payment = yield* make(
              PaymentFields,
              "/payments",
              {
                amount: yield* toMollie({
                  amount: Money.Amount.zero,
                  currency: { code: currency, decimals: Money.usualDecimals(currency) },
                }),
                description,
                method: "creditcard",
                sequenceType: "first",
                customerId: id,
                redirectUrl: returnUrl.href,
                cancelUrl: cancelUrl.href,
                webhookUrl: notifyUrl.href,
                ...localeOf(customer),
                metadata: { holder: customer.id },
              },
              null,
            );
            return { ...(yield* checkoutOf(payment)), held: payment.id };
          }),

          kept: Effect.fn("Mollie.kept")(function* (
            customer: Gateway.Holder,
            _parameters: unknown,
            held: string | null,
          ) {
            if (held === null) return yield* Failure.refused("Nothing was begun at Mollie on this visit.");
            const payment = yield* paymentOf(yield* Gateway.named(Name, held));
            if (Option.isNone(payment) || marksOf(payment.value).holder !== customer.id)
              return yield* Failure.refused("The card is someone else's.");
            if (Array.contains(unpaid, payment.value.status))
              return yield* Failure.refused("The card was not checked.");
            // Mollie tells by notification when the card has been checked.
            const kept = payment.value.status === "paid" ? yield* keptBy(payment.value) : null;
            return kept === null ? [] : [{ _tag: "Kept", customerId: customer.id, kept } satisfies Gateway.Event];
          }),
        }
      : {};

    return {
      isTest: String.startsWith("test_")(Redacted.value(apiKey)),
      trial: Effect.asVoid(get(Schema.Struct({}), "/methods")).pipe(Effect.withSpan("Mollie.trial")),

      checkout: Effect.fn("Mollie.checkout")(function* (payable) {
        const { cancelUrl, description, holder, notifyUrl, payableId, payer, returnUrl } = payable;
        // A first payment leaves a mandate behind, from which the next ones are charged.
        const series =
          keepMethods && holder !== null ? { sequenceType: "first", customerId: (yield* holderOf(holder)).id } : {};
        const payment = yield* make(
          PaymentFields,
          "/payments",
          {
            amount: yield* toMollie(payable.amount),
            description,
            redirectUrl: returnUrl.href,
            cancelUrl: cancelUrl.href,
            webhookUrl: notifyUrl.href,
            ...localeOf(payer),
            ...series,
            metadata: { wsctl: payableId },
          },
          null,
        );
        return yield* checkoutOf(payment);
      }),

      notified: Effect.fn("Mollie.notified")(function* ({ body }) {
        const id = new URLSearchParams(body).get("id") ?? "";
        // Mollie names payments only. Whatever else is named, or not known to Mollie, tells nothing.
        if (!String.startsWith("tr_")(id)) return [];
        const payment = yield* paymentOf(yield* Gateway.named(Name, id));
        if (Option.isNone(payment)) return [];
        const holder = Schema.decodeUnknownOption(Gateway.CustomerId)(marksOf(payment.value).holder);
        if (Option.isSome(holder)) {
          const kept = payment.value.status === "paid" ? yield* keptBy(payment.value) : null;
          return kept === null ? [] : [{ _tag: "Kept", customerId: holder.value, kept } satisfies Gateway.Event];
        }
        return yield* outcomeOf(payment.value, payment.value.status === "paid" ? yield* keptBy(payment.value) : null);
      }),

      refund: Effect.fn("Mollie.refund")(function* (reference, money, key) {
        const id = yield* Gateway.named(Name, reference);
        const amount = yield* toMollie(money);
        const refund = yield* make(
          Refund,
          `/payments/${id}/refunds`,
          { amount, metadata: { wsctl: key } },
          `refund/${key}/${amount.value}`,
        );
        // Mollie pays back some hours later, and tells when it has, or that it could not.
        return refund.status === "refunded"
          ? [{ _tag: "Refunded", payment: id, reference: refund.id, amount: money } satisfies Gateway.Event]
          : [];
      }),

      ...keeps,
    } satisfies Gateway.Gateway;
  }),
});
