/**
 * Payments through Stripe. The customer pays in a form of Stripe on the page,
 * or on a page of Stripe if the operator has given no publishable key, with
 * any of the ways that the operator has switched on there and that fit the
 * amount and the country.
 *
 * Notifications only say that something happened to a payment. What happened
 * is asked of Stripe, in a version of its API that is known here, as the
 * version of a notification is a setting of the operator.
 *
 * A kept card or bank account is named by a customer and a payment method of
 * Stripe, since a charge needs both: `cus_…|pm_…`.
 */
import { Domain, Failure, Gateway, Http, Money, Sameness, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  Clock,
  DateTime,
  Effect,
  Match,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  SchemaTransformation,
  Stream,
  String,
  Struct,
} from "effect";
import { Mac } from "effect/crypto";
import { Headers, type HttpClient, HttpClientRequest, type UrlParams } from "effect/http";

/** With a publishable key, customers pay in a form of Stripe on the page. Without it, on a page of Stripe. */
const PublishableKey = Setting.OptionalLine.check(
  Schema.isPattern(/^(pk_\w+)?$/, { expected: "a publishable key, which begins with pk_" }),
);

const Settings = Schema.Struct({
  keepMethods: Setting.Flag,
  publishableKey: PublishableKey,
  secretKey: Setting.Secret,
  webhookSecret: Setting.Secret,
});

const base = "https://api.stripe.com/v1";
const version = "2026-12-16.endive";

/**
 * Stripe still counts in hundredths of ISK and UGX, which have lost theirs,
 * and knows none of MGA. HUF and TWD are no exception here: Stripe wants them
 * whole when it pays the operator, not when a customer pays.
 */
const exceptions: Readonly<Record<string, number>> = { ISK: 2, MGA: 0, UGX: 2 };

const decimalsOf = (code: Domain.CurrencyCode): number => exceptions[code] ?? Money.usualDecimals(code);

/** What every amount at Stripe must be a multiple of. */
const stepOf = (code: Domain.CurrencyCode): number => {
  // There are no fractions of these two, although Stripe counts them.
  if (code === "ISK" || code === "UGX") return 100;
  // Card networks want the last of three decimals to be zero.
  return decimalsOf(code) === 3 ? 10 : 1;
};

/** An amount as the whole number that Stripe writes it as. */
export const toStripe = (money: Money.Money): Effect.Effect<Money.Amount.Amount, Failure.ModuleError> => {
  const { code } = money.currency;
  const units = Option.filter(Money.inDecimals(money, decimalsOf(code)), (number) => number % stepOf(code) === 0);
  return Money.exactly(units, money);
};

export const fromStripe = (units: Money.Amount.Amount, code: Domain.CurrencyCode): Money.Money =>
  Money.fromUnits(units, code, decimalsOf(code));

const locales: Record<Domain.Language, Gateway.StripeLocale> = {
  en: "en",
  "zh-Hans": "zh",
  "zh-Hant": "zh-TW",
  ja: "ja",
  de: "de",
  fr: "fr",
  "pt-BR": "pt-BR",
};

const IntentId = Schema.String.check(Schema.isPattern(/^pi_\w+$/));
const SetupId = Schema.String.check(Schema.isPattern(/^seti_\w+$/));
const SessionId = Schema.String.check(Schema.isPattern(/^cs_\w+$/));
const MethodId = Schema.String.check(Schema.isPattern(/^pm_\w+$/));
const DisputeId = Schema.String.check(Schema.isPattern(/^du_\w+$/));
/** Refunds to cards begin with `re_`, those of some other ways to pay with `pyr_`. */
const RefundId = Schema.String.check(Schema.isPattern(/^(re|pyr)_\w+$/));
const MandateId = Schema.String.check(Schema.isPattern(/^mandate_\w+$/));

const Token = Schema.TemplateLiteralParser([
  Schema.String.check(Schema.isPattern(/^cus_\w+$/)),
  "|",
  Schema.String.check(Schema.isPattern(/^pm_\w+$/)),
]);

/** Stripe writes currencies in lower case. */
const Currency = Schema.String.pipe(
  Schema.decodeTo(
    Domain.CurrencyCode,
    SchemaTransformation.transform({ decode: String.toUpperCase, encode: String.toLowerCase }),
  ),
);

const Metadata = Schema.Record(Schema.String, Schema.String);

const listOf = <S extends Schema.Constraint>(item: S) => Schema.Struct({ data: Schema.Array(item) });

/** What Stripe says of something that went wrong: in a sentence, and by a code, which banks make more precise. */
const Trouble = Schema.Struct({
  message: Schema.optionalKey(Schema.NullOr(Schema.String)),
  code: Schema.optionalKey(Schema.NullOr(Schema.String)),
  decline_code: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const Problem = Schema.Struct({ error: Schema.Struct({ type: Schema.String, ...Trouble.fields }) });

/**
 * The codes that whoever pays can do something about. A card that was lost, stolen or used by a thief is just declined,
 * as Stripe wants it: whoever holds it shall not learn that anybody knows.
 */
const causes: Readonly<Record<string, Gateway.FailureCause>> = {
  insufficient_funds: "funds",
  card_velocity_exceeded: "funds",
  withdrawal_count_limit_exceeded: "funds",
  expired_card: "expired",
  incorrect_number: "details",
  invalid_number: "details",
  incorrect_cvc: "details",
  invalid_cvc: "details",
  invalid_expiry_month: "details",
  invalid_expiry_year: "details",
  incorrect_zip: "details",
  incorrect_address: "details",
  authentication_required: "unconfirmed",
  payment_intent_authentication_failure: "unconfirmed",
  card_not_supported: "disallowed",
  currency_not_supported: "disallowed",
  not_permitted: "disallowed",
  service_not_allowed: "disallowed",
  transaction_not_allowed: "disallowed",
  account_closed: "closed",
  bank_account_restricted: "closed",
  debit_not_authorized: "closed",
  invalid_account: "closed",
  no_account: "closed",
};

const causeOf = ({ code, decline_code: declined }: typeof Trouble.Type) =>
  Option.getOrElse(
    Array.findFirst([declined ?? "", code ?? ""], (one) => Record.get(causes, one)),
    () => (Predicate.isNullish(code) ? undefined : ("declined" as const)),
  );

const Customer = Schema.Struct({ id: Schema.String, metadata: Metadata });

const Session = Schema.Struct({
  client_reference_id: Schema.NullOr(Schema.String),
  payment_intent: Schema.NullOr(IntentId),
  setup_intent: Schema.optionalKey(Schema.NullOr(SetupId)),
});

/** What the page needs of a payment or a method to keep, to finish it in its form. */
const Secret = Schema.Struct({ client_secret: Schema.String });

/** A card or a bank account, with what its holder knows it by. */
const Method = Schema.Struct({
  id: MethodId,
  type: Schema.String,
  customer: Schema.NullOr(Schema.String),
  card: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        display_brand: Schema.NullOr(Schema.String),
        last4: Schema.String,
        exp_month: Schema.Int,
        exp_year: Schema.Int,
        country: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
  sepa_debit: Schema.optionalKey(Schema.NullOr(Schema.Struct({ last4: Schema.NullOr(Schema.String) }))),
  us_bank_account: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ bank_name: Schema.NullOr(Schema.String), last4: Schema.NullOr(Schema.String) })),
  ),
});
type Method = typeof Method.Type;

/** Whether a payment was asked to keep its method. */
const Usage = Schema.optionalKey(
  Schema.NullOr(Schema.Struct({ setup_future_usage: Schema.optionalKey(Schema.NullOr(Schema.String)) })),
);

/** A payment, whether it succeeded or not. */
const Intent = Schema.Struct({
  id: IntentId,
  status: Schema.String,
  amount: Money.Amount.Amount,
  currency: Currency,
  metadata: Metadata,
});

/** What the books and later charges need of a payment, beside the payment itself. */
const details = ["latest_charge.balance_transaction", "payment_method"];

const DetailedIntent = Schema.Struct({
  ...Intent.fields,
  amount_received: Money.Amount.Amount,
  customer: Schema.NullOr(Schema.String),
  /** Why it did not succeed the last time. */
  last_payment_error: Schema.optionalKey(Schema.NullOr(Trouble)),
  latest_charge: Schema.NullOr(
    Schema.Struct({
      balance_transaction: Schema.NullOr(Schema.Struct({ fee: Money.Amount.Amount, currency: Currency })),
    }),
  ),
  payment_method: Schema.NullOr(Method),
  payment_method_options: Schema.NullOr(Schema.Struct({ card: Usage, sepa_debit: Usage, us_bank_account: Usage })),
});

/** A method to keep, which the customer has given or is giving. */
const Setup = Schema.Struct({
  id: SetupId,
  status: Schema.String,
  customer: Schema.NullOr(Schema.String),
  metadata: Schema.NullOr(Metadata),
  payment_method: Schema.NullOr(Method),
  last_setup_error: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ message: Schema.optionalKey(Schema.NullOr(Schema.String)) })),
  ),
});

const Refund = Schema.Struct({
  id: Schema.String,
  status: Schema.NullOr(Schema.String),
  amount: Money.Amount.Amount,
  currency: Currency,
  payment_intent: Schema.NullOr(IntentId),
  metadata: Schema.NullOr(Metadata),
  /** Why it failed, once it has. */
  failure_reason: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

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

const labelOf = (name: string, last4: string | null): string => String.trim(`${name} •••• ${last4 ?? ""}`);

/** The ways to pay that are kept for later, and how each is known. A bank account has no end. */
const describe = ({ card, sepa_debit: sepa, type, us_bank_account: bank }: Method) => {
  if (type === "card" && !Predicate.isNullish(card)) {
    return {
      label: labelOf(brands[card.display_brand ?? ""] ?? "", card.last4),
      expires: `${card.exp_year}-${String.padStart(2, "0")(`${card.exp_month}`)}`,
    };
  }
  if (type === "sepa_debit" && !Predicate.isNullish(sepa)) return { label: labelOf("IBAN", sepa.last4), expires: null };
  if (type === "us_bank_account" && !Predicate.isNullish(bank)) {
    return { label: labelOf(bank.bank_name ?? "", bank.last4), expires: null };
  }
  return null;
};

/** What is kept of a method of a customer at Stripe, if it is one that can be charged later. */
const keptOf = (customer: string | null, method: Method | null): Gateway.Kept | null => {
  const described = method === null ? null : describe(method);
  if (customer === null || method === null || described === null) return null;
  return { token: Redacted.make(`${customer}|${method.id}`), ...described };
};

/** What a payment was asked to keep. A charge of a kept method keeps nothing new. */
const keptBy = ({ customer, payment_method: method, payment_method_options: options }: typeof DetailedIntent.Type) => {
  const usage = (type: string) =>
    type === "card" || type === "sepa_debit" || type === "us_bank_account"
      ? options?.[type]?.setup_future_usage
      : undefined;
  return method !== null && usage(method.type) === "off_session" ? keptOf(customer, method) : null;
};

/** The ways to pay that are kept if they are used, as the operator wants it. Others are offered all the same. */
const keeping = {
  card: { setup_future_usage: "off_session" },
  sepa_debit: { setup_future_usage: "off_session" },
  us_bank_account: { setup_future_usage: "off_session" },
};

/** An address as Stripe writes it, which has no place for a district or a sorting code. Parts that are empty are left out. */
const addressOf = ({ area, country, district, lines: [first = "", ...rest], locality, postcode }: Domain.Address) =>
  Record.filter(
    {
      line1: first,
      line2: Array.join(Array.filter([...rest, district], String.isNonEmpty), ", "),
      city: locality,
      state: area,
      postal_code: postcode,
      country,
    },
    String.isNonEmpty,
  );

/** What became of a method that a customer gave to be kept, if it is ours. */
const setupOutcome = (setup: typeof Setup.Type): ReadonlyArray<Gateway.Event> => {
  const customerId = Schema.decodeUnknownOption(Gateway.CustomerId)(setup.metadata?.["wsctl"]);
  const kept = keptOf(setup.customer, setup.payment_method);
  return setup.status === "succeeded" && Option.isSome(customerId) && kept !== null
    ? [{ _tag: "Kept", customerId: customerId.value, kept }]
    : [];
};

/** What has become of a payment, if it is ours. One that the customer has not finished yet is no news. */
const outcomeOf = (intent: typeof DetailedIntent.Type): ReadonlyArray<Gateway.Event> => {
  const payableId = Gateway.payableIn(intent.metadata["wsctl"]);
  if (Option.isNone(payableId)) return [];
  const payment = { payableId: payableId.value, reference: intent.id };
  if (intent.status === "processing") return [{ _tag: "Pending", ...payment }];
  if (intent.status === "requires_payment_method" || intent.status === "canceled") {
    const trouble = intent.last_payment_error ?? {};
    return [{ _tag: "Failed", ...payment, reason: trouble.message ?? intent.status, cause: causeOf(trouble) }];
  }
  if (intent.status !== "succeeded") return [];
  // Stripe tells the fee in the currency that it pays the operator in. The
  // books have no place for one in another currency than the payment.
  const balance = intent.latest_charge?.balance_transaction;
  const fee = balance?.currency === intent.currency ? fromStripe(balance.fee, balance.currency) : null;
  const paidWith = intent.payment_method === null ? null : describe(intent.payment_method);
  return [
    {
      _tag: "Paid",
      ...payment,
      amount: fromStripe(intent.amount_received, intent.currency),
      fee,
      kept: keptBy(intent),
      ...(paidWith === null ? {} : { method: paidWith.label }),
      ...Gateway.cardFrom(intent.payment_method?.card?.country),
    },
  ];
};

/** What came into the balance at Stripe or went out of it, in the currency in which Stripe pays the operator. */
const Moved = Schema.Struct({
  amount: Money.Amount.Amount,
  fee: Money.Amount.Amount,
  net: Money.Amount.Amount,
  currency: Currency,
  created: Schema.Int,
  /** `pending` until it can be paid out. */
  status: Schema.String,
});

const Dispute = Schema.Struct({
  id: DisputeId,
  amount: Schema.Int,
  currency: Currency,
  payment_intent: Schema.NullOr(IntentId),
  reason: Schema.String,
  status: Schema.String,
  evidence_details: Schema.Struct({ due_by: Schema.NullOr(Schema.Int) }),
  balance_transactions: Schema.Array(Moved),
});

const Mandate = Schema.Struct({ payment_method: MethodId, status: Schema.String });

const Funds = Schema.Array(Schema.Struct({ amount: Money.Amount.Amount, currency: Currency }));

/** What Stripe holds: what it can pay out, and what is still on its way, in each currency. */
const Holding = Schema.Struct({ available: Funds, pending: Funds });

/** What came or went, with what it was for: a payment, or anything else that has a name at Stripe. */
const Arriving = Schema.Struct({
  ...Moved.fields,
  id: Schema.String,
  available_on: Schema.Int,
  source: Schema.NullOr(
    Schema.Struct({ id: Schema.String, payment_intent: Schema.optionalKey(Schema.NullOr(Schema.String)) }),
  ),
});

/** What Stripe sent to a bank account, or is about to. */
const Payout = Schema.Struct({
  id: Schema.String,
  amount: Money.Amount.Amount,
  currency: Currency,
  arrival_date: Schema.Int,
  /** Whether Stripe chose what is in it, and only then it tells. */
  automatic: Schema.Boolean,
  statement_descriptor: Schema.NullOr(Schema.String),
  status: Schema.String,
});

/** What is in a payout. */
const PaidOut = Schema.Struct({ id: Schema.String, type: Schema.String, source: Arriving.fields.source });

/** What a payment is called among all that moves the balance: by card, and in any other way. */
const takings = ["charge", "payment"];

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** When Stripe pays out by itself. */
const PayoutSchedule = Schema.Struct({
  payments: Schema.Struct({
    payouts: Schema.NullOr(
      Schema.Struct({
        schedule: Schema.Struct({
          interval: Schema.String,
          weekly_payout_days: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Literals(weekdays)))),
          monthly_payout_days: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Int))),
        }),
      }),
    ),
  }),
});

const dayOf = (seconds: number) => Domain.Days.fromMidnight(DateTime.makeUnsafe(seconds * 1000));

/** The first day from one on that the operator has chosen for payouts. A day that a month lacks is its last one. */
const payoutFrom = (
  ready: Domain.CalendarDate,
  settings: typeof PayoutSchedule.Type | null,
): Gateway.NextPayout | null => {
  const schedule = settings?.payments.payouts?.schedule;
  if (schedule === undefined) return null;
  const { interval, monthly_payout_days: inMonth, weekly_payout_days: inWeek } = schedule;
  if (interval === "manual") return { _tag: "ByHand" };
  const fits = (day: Domain.CalendarDate) => {
    if (interval === "weekly") {
      return Array.some(inWeek ?? [], (name) => weekdays[Domain.Days.weekday(day)] === name);
    }
    if (interval !== "monthly") return true;
    const isLast = Domain.Days.dayOfMonth(Domain.Days.addDays(day, 1)) === 1;
    const number = Domain.Days.dayOfMonth(day);
    return Array.some(inMonth ?? [], (chosen) => chosen === number || (isLast && chosen > number));
  };
  const days = Array.makeBy(31, (count) => Domain.Days.addDays(ready, count));
  return pipe(
    Array.findFirst(days, fits),
    Option.map((day): Gateway.NextPayout => ({ _tag: "On", day })),
    Option.getOrNull,
  );
};

/** A list of Stripe, of which it tells a hundred at once. */
const pageOf = <S extends Schema.Constraint>(entry: S) =>
  Schema.Struct({ ...listOf(entry).fields, has_more: Schema.Boolean });

const { subtract, sum, sumAll } = Money.Amount;

const netOf = (moves: ReadonlyArray<typeof Moved.Type>) => sumAll(Array.map(moves, Struct.get("net")));

/** Some money that moved, all of it in one currency, as one movement. */
const movementOf = (
  kind: Gateway.Movement["kind"],
  reference: string,
  moves: Array.NonEmptyReadonlyArray<typeof Moved.Type>,
): Gateway.Movement => {
  const [{ created, currency }] = moves;
  const all = (part: "amount" | "fee" | "net") => fromStripe(sumAll(Array.map(moves, Struct.get(part))), currency);
  return { kind, reference, day: dayOf(created), gross: all("amount"), fee: all("fee"), net: all("net") };
};

/**
 * What Stripe holds, in its parts. It takes the money of a dispute out of the balance at once and gives it back if the
 * dispute is won, so what is missing for open ones stands apart from what could be paid out without them.
 */
const holdingsOf = (
  { available, pending }: typeof Holding.Type,
  arriving: ReadonlyArray<typeof Arriving.Type>,
  disputes: ReadonlyArray<typeof Dispute.Type> | null,
  settings: typeof PayoutSchedule.Type | null,
  today: Domain.CalendarDate,
): Gateway.Holdings => {
  const taken = pipe(
    disputes ?? [],
    Array.filter((dispute) => Array.contains(["answer", "waits"], stateOf(dispute))),
    Array.flatMap(({ balance_transactions: moves, id }) =>
      Array.isReadonlyArrayNonEmpty(moves) ? [{ id, moves }] : [],
    ),
  );
  const codes = Array.dedupe(Array.map([...available, ...pending], Struct.get("currency")));
  const balances = Array.map(codes, (code): Gateway.Balance => {
    const within = <A extends { readonly currency: Domain.CurrencyCode }>(all: ReadonlyArray<A>) =>
      Array.filter(all, ({ currency }) => currency === code);
    const amountOf = (funds: typeof Funds.Type) => sumAll(Array.map(within(funds), Struct.get("amount")));
    const [waiting, gone] = Array.partition(
      within(Array.flatMap(taken, ({ moves }) => moves)),
      Result.liftPredicate(
        ({ status }) => status === "pending",
        (move) => move,
      ),
    );
    const [ready, later] = [amountOf(available), amountOf(pending)];
    const total = sum(ready, later);
    const nextOne = Array.map(
      Array.filter(within(arriving), ({ net }) => net > 0),
      ({ available_on: at }) => dayOf(at),
    );
    const from = ready > 0 ? Option.some(today) : Array.head(Array.sort(nextOne, Order.String));
    const money = (units: Money.Amount.Amount) => fromStripe(units, code);
    return {
      available: money(subtract(ready, netOf(gone))),
      inTransit: money(subtract(later, netOf(waiting))),
      held: disputes === null ? null : money(sum(netOf(gone), netOf(waiting))),
      total: money(total),
      payout:
        total > 0
          ? Option.getOrNull(Option.map(from, (day) => payoutFrom(Domain.Days.max(day, today), settings)))
          : null,
    };
  });
  const ownOf = ({ source }: typeof Arriving.Type) => source?.payment_intent ?? source?.id;
  const disputed = Array.map(taken, ({ id }) => id);
  return {
    balances,
    movements: [
      ...pipe(
        arriving,
        Array.filter((move) => !Array.contains(disputed, move.source?.id)),
        Array.take(100),
        Array.map((move) => movementOf("inTransit", ownOf(move) ?? move.id, [move])),
      ),
      ...Array.map(taken, ({ id, moves }) => movementOf("held", id, moves)),
    ],
  };
};

/** Where a dispute stands. One that the bank lets nobody answer waits for its end. */
const stateOf = ({ evidence_details: { due_by: due }, status }: typeof Dispute.Type): Gateway.DisputeState => {
  if (status === "needs_response" || status === "warning_needs_response") return (due ?? 0) > 0 ? "answer" : "waits";
  if (status === "lost") return "lost";
  return status === "won" || status === "warning_closed" || status === "prevented" ? "won" : "waits";
};

/** What Stripe kept of the operator for a dispute, in the currency of the payment. */
const disputeFee = ({ balance_transactions: moves, currency }: typeof Dispute.Type) => {
  const fees = Array.filter(moves, (move) => move.currency === currency && move.fee > 0);
  return Array.isReadonlyArrayNonEmpty(fees) ? fromStripe(sumAll(Array.map(fees, Struct.get("fee"))), currency) : null;
};

const disputedBy = (payment: string, dispute: typeof Dispute.Type): Gateway.Event => {
  const state = stateOf(dispute);
  const due = dispute.evidence_details.due_by;
  return {
    _tag: "Disputed",
    payment,
    reference: dispute.id,
    amount: fromStripe(Money.Amount.Amount.make(dispute.amount), dispute.currency),
    reason: dispute.reason,
    state,
    dueBy: state === "answer" && due !== null ? DateTime.makeUnsafe(due * 1000) : null,
    fee: state === "lost" ? disputeFee(dispute) : null,
    takesBack: true,
  };
};

/** The evidence as Stripe names it. */
const evidenceOf = (evidence: Gateway.Evidence) => ({
  product_description: evidence.productDescription,
  customer_name: evidence.customerName,
  customer_email_address: evidence.customerEmailAddress,
  billing_address: evidence.billingAddress,
  service_date: evidence.serviceDate,
  access_activity_log: evidence.accessActivityLog,
  cancellation_policy_disclosure: evidence.cancellationPolicyDisclosure,
  refund_policy_disclosure: evidence.refundPolicyDisclosure,
  uncategorized_text: evidence.uncategorizedText,
});

const refundedBy = (payment: string, { amount, currency, id }: typeof Refund.Type): Gateway.Event => ({
  _tag: "Refunded",
  payment,
  reference: id,
  amount: fromStripe(amount, currency),
});

/** Says what a payment is for: to us, and to people who look at it at Stripe. */
const metadataOf = (payable: Gateway.Payable) => ({ wsctl: payable.payableId, invoice: payable.number });

/** Marks a payment that wsctl charged from a kept payment method, which it can confirm again, unlike one of the page of Stripe. */
const fromKept = "kept";

/** At once, not some time later, so that the fee is known as soon as the payment is. */
const capture = { capture_method: "automatic" };

/** Stripe puts the name of the session in, if the braces of the placeholder are not escaped. */
const returnAddress = (url: URL): string => {
  const address = new URL(url);
  address.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
  return String.replace("%7BCHECKOUT_SESSION_ID%7D", "{CHECKOUT_SESSION_ID}")(address.href);
};

const connect = (client: HttpClient.HttpClient, secretKey: Redacted.Redacted) => {
  const ask = Effect.fn("Stripe.ask")(function* <S extends Schema.Constraint>(
    schema: S,
    request: HttpClientRequest.HttpClientRequest,
  ) {
    const answer = yield* Http.exchange(
      client,
      request.pipe(HttpClientRequest.bearerToken(secretKey), HttpClientRequest.setHeader("Stripe-Version", version)),
    );
    if (Http.isSuccess(answer)) return yield* Http.json(schema)(answer);
    // The words of Stripe would repeat a part of the key.
    if (answer.status === 401) return yield* Failure.refused("Stripe does not accept the secret key.");
    const { error } = yield* Http.json(Problem)(answer);
    const detail = error.message ?? error.type;
    return yield* error.type === "card_error"
      ? Failure.refused(detail, causeOf(error))
      : Gateway.failure(answer.status, detail);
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

/** Whether it is young enough, and signed. There is more than one signature while the operator replaces the secret. */
const isGenuine = Effect.fnUntraced(function* (secret: Redacted.Redacted, { body, headers }: Gateway.Notification) {
  const header = Option.getOrElse(Headers.get(headers, "stripe-signature"), () => "");
  const fields = Array.map(String.split(header, ","), String.split("="));
  const valuesOf = (name: string) => Array.flatMap(fields, ([key, value = ""]) => (key === name ? [value] : []));
  const [timestamp = ""] = valuesOf("t");
  const age = (yield* Clock.currentTimeMillis) / 1000 - Number.parseInt(timestamp, 10);
  return age <= tolerance && (yield* Sameness.isSigned(secret, `${timestamp}.${body}`, valuesOf("v1")));
});

/** Notifications, of which each kind names a payment in its own way. */
const aboutOne = <S extends Schema.Constraint>(id: S) =>
  Schema.Struct({ data: Schema.Struct({ object: Schema.Struct({ id }) }) });
const AboutPayment = aboutOne(IntentId);
const AboutSetup = aboutOne(SetupId);
const AboutMethod = aboutOne(MethodId);
const AboutDispute = aboutOne(DisputeId);
const AboutRefund = aboutOne(RefundId);
const AboutMandate = aboutOne(MandateId);
const AboutOther = Schema.Struct({
  data: Schema.Struct({ object: Schema.Struct({ payment_intent: Schema.NullOr(IntentId) }) }),
});

type Events = Effect.Effect<ReadonlyArray<Gateway.Event>, Failure.ModuleError>;

/** Nothing is reported where there is no payment. */
const ifAny = (payment: string | null, report: (payment: string) => Events): Events =>
  payment === null ? Effect.succeed([]) : report(payment);

/** The method in a token of a kept card or bank account. */
const methodOf = (token: Redacted.Redacted) =>
  Effect.map(Gateway.named(Token, Redacted.value(token)), ([, , id]) => id);

const isUnderway = (status: string): boolean => status === "succeeded" || status === "processing";

export const stripe = Gateway.make({
  settings: Settings,
  means: "card",
  notifications: {
    events: [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
      "checkout.session.async_payment_failed",
      "payment_intent.processing",
      "payment_intent.succeeded",
      "payment_intent.payment_failed",
      "charge.refunded",
      "refund.created",
      "refund.updated",
      "refund.failed",
      "setup_intent.succeeded",
      "payment_method.automatically_updated",
      "mandate.updated",
      "charge.dispute.created",
      "charge.dispute.updated",
      "charge.dispute.closed",
      "charge.dispute.funds_withdrawn",
      "charge.dispute.funds_reinstated",
    ],
    before: "webhookSecret",
  },
  open: Effect.fnUntraced(function* ({ keepMethods, publishableKey, secretKey, webhookSecret }) {
    const { verifying: client } = yield* Http.Http;
    const signed = Effect.provideService(Mac.Mac, yield* Mac.Mac);
    const { get, post } = connect(client, secretKey);

    const paymentOf = (id: string): Events =>
      Effect.map(get(DetailedIntent, `/payment_intents/${id}`, { "expand[]": details }), outcomeOf);

    const setupOf = (id: string) => get(Setup, `/setup_intents/${id}`, { "expand[]": ["payment_method"] });

    const refundsOf = (payment: string) =>
      Effect.map(get(listOf(Refund), "/refunds", { payment_intent: payment, limit: 100 }), Struct.get("data"));

    /** Whether a payment is one of wsctl's, as the account may take others too. */
    const isOurs = (payment: string) =>
      Effect.map(get(Intent, `/payment_intents/${payment}`), ({ metadata }) =>
        Option.isSome(Gateway.payableIn(metadata["wsctl"])),
      );

    /** The refunds of a payment that have succeeded, if the payment is ours. */
    const refundsMade = Effect.fn("Stripe.refundsMade")(function* (payment: string) {
      if (!(yield* isOurs(payment))) return [];
      const made = Array.filter(yield* refundsOf(payment), ({ status }) => status === "succeeded");
      return Array.map(made, (refund) => refundedBy(payment, refund));
    });

    /** A refund that Stripe could not pay back, as it may tell weeks later, if its payment is ours. */
    const refundFailed = Effect.fn("Stripe.refundFailed")(function* (id: string) {
      const refund = yield* get(Refund, `/refunds/${id}`);
      const { failure_reason: reason, payment_intent: payment, status } = refund;
      // Stripe counts a refund that the operator cancelled among those that failed.
      if ((status !== "failed" && status !== "canceled") || payment === null || !(yield* isOurs(payment))) return [];
      return [
        { _tag: "RefundFailed", payment, reference: refund.id, reason: reason ?? status } satisfies Gateway.Event,
      ];
    });

    /** What Stripe knows of a method that it keeps for a customer of ours. */
    const renewed = Effect.fn("Stripe.renewed")(function* (id: string) {
      const method = yield* get(Method, `/payment_methods/${id}`);
      const kept = keptOf(method.customer, method);
      if (kept === null) return [];
      const { metadata } = yield* get(Customer, `/customers/${method.customer}`);
      return Option.isSome(Schema.decodeUnknownOption(Gateway.CustomerId)(metadata["wsctl"]))
        ? [{ _tag: "Renewed", kept } satisfies Gateway.Event]
        : [];
    });

    /** A dispute, if the payment that it is about is ours. */
    const disputed = Effect.fn("Stripe.disputed")(function* (dispute: typeof Dispute.Type) {
      const payment = dispute.payment_intent;
      return payment !== null && (yield* isOurs(payment)) ? [disputedBy(payment, dispute)] : [];
    });

    /**
     * What is not ready to be paid out yet, the newest first. Stripe lists it among all that has moved, so it is looked
     * for until a page has none of it, and not beyond the tenth.
     */
    const arrivals = Stream.paginate({ after: {}, page: 1 }, ({ after, page }) =>
      Effect.map(
        get(pageOf(Arriving), "/balance_transactions", {
          limit: 100,
          "expand[]": ["data.source"],
          ...after,
        }),
        ({ data, has_more: hasMore }) => {
          const waiting = Array.filter(data, ({ status }) => status === "pending");
          const last = Array.last(waiting);
          return [
            waiting,
            hasMore && page < 10
              ? Option.map(last, () => ({ after: { starting_after: data.at(-1)?.id }, page: page + 1 }))
              : Option.none(),
          ];
        },
      ),
    ).pipe(Stream.runCollect);

    /** All that a list has, a hundred at a time. */
    const allOf = <A extends { readonly id: string }, S extends Schema.Codec<A, unknown>>(
      entry: S,
      path: string,
      parameters: Readonly<Record<string, string | ReadonlyArray<string>>>,
    ) =>
      Stream.paginate({}, (after) =>
        Effect.map(get(pageOf(entry), path, { limit: 100, ...parameters, ...after }), ({ data, has_more: hasMore }) => [
          data,
          hasMore ? Option.map(Array.last(data), ({ id }) => ({ starting_after: id })) : Option.none(),
        ]),
      ).pipe(Stream.runCollect);

    /** The payments in a payout. Of one that the operator asked for, Stripe does not tell them. */
    const paymentsIn = ({ automatic, id }: typeof Payout.Type) =>
      automatic
        ? Effect.map(
            allOf(PaidOut, "/balance_transactions", { payout: id, "expand[]": ["data.source"] }),
            Array.flatMap(({ source, type }) =>
              Array.contains(takings, type) ? Array.fromNullishOr(source?.payment_intent) : [],
            ),
          )
        : Effect.succeed([]);

    /** A bank account whose mandate ended, if it is kept for a customer of ours. */
    const lapsed = Effect.fn("Stripe.lapsed")(function* (id: string) {
      const mandate = yield* get(Mandate, `/mandates/${id}`);
      if (mandate.status !== "inactive") return [];
      const kept = yield* renewed(mandate.payment_method);
      return Array.map(kept, (event): Gateway.Event => ({ _tag: "Lapsed", token: event.kept.token }));
    });

    /** The customer as Stripe knows them, to whom the methods that it keeps belong. */
    const customerOf = Effect.fn("Stripe.customerOf")(function* ({ email, id, name }: Gateway.Holder) {
      const { data } = yield* get(listOf(Customer), "/customers", { email, limit: 100 });
      const known = Array.findFirst(data, ({ metadata }) => metadata["wsctl"] === id);
      if (Option.isSome(known)) return known.value.id;
      const created = yield* post(Customer, "/customers", { email, name, metadata: { wsctl: id } });
      return created.id;
    });

    /** The form of Stripe on the page, for a payment or for a method to keep. */
    const embedded = (
      payer: Gateway.Payer,
      intent: Gateway.Element["intent"],
      returnUrl: URL,
      { client_secret }: typeof Secret.Type,
    ): Gateway.Embedded => ({
      _tag: "Embedded",
      element: {
        _tag: "Stripe",
        publishableKey,
        clientSecret: client_secret,
        locale: Gateway.localeOf(locales, payer),
        intent,
        returnUrl: returnUrl.href,
      },
    });

    const isEmbedded = publishableKey !== "";

    return {
      // The form of Stripe is one that wsctl knows, and lets in what it loads.
      ...(isEmbedded ? { element: "Stripe" } : {}),
      // Keys of the test mode say so, secret ones and restricted ones alike.
      isTest: /^[rs]k_test_/.test(Redacted.value(secretKey)),
      trial: Effect.asVoid(get(listOf(Schema.Struct({})), "/checkout/sessions", { limit: 1 })),
      balance: Effect.gen(function* () {
        const today = yield* DateTime.withCurrentZoneOffset(Domain.Days.today, 0);
        // A restricted key may be allowed to see the balance and nothing else of it.
        const [holding, arriving, disputes, schedule] = yield* Effect.all(
          [
            get(Holding, "/balance"),
            Effect.option(arrivals),
            Effect.option(get(listOf(Dispute), "/disputes", { limit: 100 })),
            Effect.option(get(PayoutSchedule, "/balance_settings")),
          ],
          { concurrency: "unbounded" },
        );
        return holdingsOf(
          holding,
          Option.getOrElse(arriving, () => []),
          Option.getOrNull(Option.map(disputes, Struct.get("data"))),
          Option.getOrNull(schedule),
          today,
        );
      }).pipe(Effect.withSpan("Stripe.balance")),
      settlements: Effect.fn("Stripe.settlements")(function* (since) {
        const from = DateTime.toEpochMillis(Domain.Days.midnight(since)) / 1000;
        const payouts = yield* allOf(Payout, "/payouts", { "arrival_date[gte]": `${from}` });
        return yield* Effect.forEach(
          Array.filter(payouts, ({ status }) => status !== "failed" && status !== "canceled"),
          Effect.fnUntraced(function* (payout) {
            const { amount, arrival_date: at, currency, id, statement_descriptor: statement } = payout;
            return {
              reference: id,
              day: dayOf(at),
              amount: fromStripe(amount, currency),
              // Without a text of the operator, banks write the name of Stripe.
              statement: statement ?? "Stripe",
              payments: yield* paymentsIn(payout),
            } satisfies Gateway.Settlement;
          }),
        );
      }),
      checkout: Effect.fn("Stripe.checkout")(function* (payable) {
        const { amount, cancelUrl, description, holder, payableId, payer, returnUrl } = payable;
        const units = yield* toStripe(amount);
        const currency = String.toLowerCase(amount.currency.code);
        if (isEmbedded) {
          const paidBy =
            keepMethods && holder !== null
              ? { customer: yield* customerOf(holder), payment_method_options: keeping }
              : { receipt_email: payer.email };
          const intent = yield* post(Secret, "/payment_intents", {
            ...paidBy,
            ...capture,
            amount: units,
            currency,
            description,
            metadata: metadataOf(payable),
            automatic_payment_methods: { enabled: true },
          });
          return embedded(payer, "payment", returnUrl, intent);
        }
        // Only methods that can be charged again are asked to be kept. Asked
        // of every way to pay, Stripe would hide the others.
        const paidBy =
          keepMethods && holder !== null
            ? { customer: yield* customerOf(holder), payment_method_options: keeping }
            : { customer_email: payer.email };
        const { url } = yield* post(Schema.Struct({ url: Gateway.Page }), "/checkout/sessions", {
          ...paidBy,
          mode: "payment",
          client_reference_id: payableId,
          locale: Gateway.localeOf(locales, payer),
          success_url: returnAddress(returnUrl),
          cancel_url: cancelUrl.href,
          line_items: {
            0: {
              quantity: 1,
              price_data: { currency, unit_amount: units, product_data: { name: description } },
            },
          },
          payment_intent_data: { ...capture, description, metadata: metadataOf(payable) },
        });
        return { _tag: "Redirect", url };
      }),

      notified: Effect.fn("Stripe.notified")(function* (notification) {
        if (!(yield* signed(isGenuine(webhookSecret, notification))))
          return yield* Failure.refused("The notification is not signed by Stripe, or it is too old.");
        const { type } = yield* Gateway.notice(Schema.Struct({ type: Schema.String }))(notification);
        const report = (about: (payment: string) => Events) =>
          Effect.flatMap(Gateway.notice(AboutOther)(notification), ({ data }) =>
            ifAny(data.object.payment_intent, about),
          );
        return yield* Match.value(type).pipe(
          Match.whenOr("payment_intent.succeeded", "payment_intent.processing", "payment_intent.payment_failed", () =>
            Effect.flatMap(Gateway.notice(AboutPayment)(notification), ({ data }) => paymentOf(data.object.id)),
          ),
          Match.whenOr(
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
            "checkout.session.async_payment_failed",
            () => report(paymentOf),
          ),
          Match.whenOr("charge.refunded", "refund.created", "refund.updated", () => report(refundsMade)),
          Match.when("refund.failed", () =>
            Effect.flatMap(Gateway.notice(AboutRefund)(notification), ({ data }) => refundFailed(data.object.id)),
          ),
          Match.when("setup_intent.succeeded", () =>
            Effect.flatMap(Gateway.notice(AboutSetup)(notification), ({ data }) =>
              Effect.map(setupOf(data.object.id), setupOutcome),
            ),
          ),
          Match.when("payment_method.automatically_updated", () =>
            Effect.flatMap(Gateway.notice(AboutMethod)(notification), ({ data }) => renewed(data.object.id)),
          ),
          Match.whenOr(
            "charge.dispute.created",
            "charge.dispute.updated",
            "charge.dispute.closed",
            "charge.dispute.funds_withdrawn",
            "charge.dispute.funds_reinstated",
            () =>
              Effect.flatMap(Gateway.notice(AboutDispute)(notification), ({ data }) =>
                Effect.flatMap(get(Dispute, `/disputes/${data.object.id}`), disputed),
              ),
          ),
          Match.when("mandate.updated", () =>
            Effect.flatMap(Gateway.notice(AboutMandate)(notification), ({ data }) => lapsed(data.object.id)),
          ),
          Match.orElse((): Events => Effect.succeed([])),
        );
      }),

      returned: Effect.fn("Stripe.returned")(function* ({ payableId }, parameters) {
        // The form on the page names the payment, the page of Stripe its session.
        if (parameters["payment_intent"] !== undefined) {
          const id = yield* Gateway.named(IntentId, parameters["payment_intent"]);
          const intent = yield* get(DetailedIntent, `/payment_intents/${id}`, { "expand[]": details });
          return intent.metadata["wsctl"] === payableId
            ? outcomeOf(intent)
            : yield* Failure.refused("The payment is for something else.");
        }
        const id = yield* Gateway.named(SessionId, parameters["session_id"]);
        const session = yield* get(Session, `/checkout/sessions/${id}`);
        return session.client_reference_id === payableId
          ? yield* ifAny(session.payment_intent, paymentOf)
          : yield* Failure.refused("The payment is for something else.");
      }),

      keep: Effect.fn("Stripe.keep")(function* ({ cancelUrl, currency, customer, onPage, returnUrl }) {
        const payer = yield* customerOf(customer);
        const metadata = { wsctl: customer.id };
        if (isEmbedded && onPage) {
          const intent = yield* post(Secret, "/setup_intents", {
            customer: payer,
            usage: "off_session",
            metadata,
            automatic_payment_methods: { enabled: true },
          });
          return embedded(customer, "setup", returnUrl, intent);
        }
        const { url } = yield* post(Schema.Struct({ url: Gateway.Page }), "/checkout/sessions", {
          mode: "setup",
          customer: payer,
          // Stripe offers what fits a currency, and asks for one even if nothing is paid.
          currency: String.toLowerCase(currency),
          client_reference_id: customer.id,
          locale: Gateway.localeOf(locales, customer),
          success_url: returnAddress(returnUrl),
          cancel_url: cancelUrl.href,
          setup_intent_data: { metadata },
        });
        return { _tag: "Redirect", url };
      }),

      kept: Effect.fn("Stripe.kept")(function* (customer, parameters) {
        // The form on the page names what it kept, the page of Stripe its session.
        const id =
          parameters["setup_intent"] === undefined
            ? (yield* get(Session, `/checkout/sessions/${yield* Gateway.named(SessionId, parameters["session_id"])}`))
                .setup_intent
            : yield* Gateway.named(SetupId, parameters["setup_intent"]);
        if (Predicate.isNullish(id)) return yield* Failure.refused("The session keeps nothing.");
        const setup = yield* setupOf(id);
        if (setup.metadata?.["wsctl"] !== customer.id) return yield* Failure.refused("The method is for someone else.");
        if (setup.status === "requires_payment_method" || setup.status === "canceled") {
          return yield* Failure.refused(setup.last_setup_error?.message ?? setup.status);
        }
        return setupOutcome(setup);
      }),

      change: Effect.fn("Stripe.change")(function* (token, { address, expires }) {
        const id = yield* methodOf(token);
        const { type } = yield* get(Method, `/payment_methods/${id}`);
        const [year, month = ""] = String.split(expires ?? "", "-");
        yield* post(Method, `/payment_methods/${id}`, {
          ...(type === "card" && expires !== null
            ? { card: { exp_month: Number.parseInt(month, 10), exp_year: Number.parseInt(year, 10) } }
            : {}),
          // An empty address takes the one that Stripe had away.
          billing_details: { address: address === null ? "" : addressOf(address) },
        });
      }),

      answer: Effect.fn("Stripe.answer")(function* (reference, evidence, submit) {
        const id = yield* Gateway.named(DisputeId, reference);
        const dispute = yield* post(Dispute, `/disputes/${id}`, { evidence: evidenceOf(evidence), submit });
        return yield* disputed(dispute);
      }),

      accept: Effect.fn("Stripe.accept")(function* (reference) {
        const id = yield* Gateway.named(DisputeId, reference);
        return yield* disputed(yield* post(Dispute, `/disputes/${id}/close`, {}));
      }),

      charge: Effect.fn("Stripe.charge")(function* (payable, token, started) {
        const { amount, description, returnUrl } = payable;
        const [customer, , method] = yield* Gateway.named(Token, Redacted.value(token));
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
          (intent) => intent.status !== "canceled" && intent.metadata["charged"] === fromKept,
        );
        // A customer who pays on the page is in the flow of the payment, but cannot confirm it to their bank there.
        const trial = {
          payment_method: method,
          ...(started === "customer" ? { error_on_requires_action: true } : { off_session: true }),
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
                metadata: { ...metadata, charged: fromKept },
              },
              once(`charge/${metadata.wsctl}/${units}`),
            ),
        });
        return isUnderway(intent.status)
          ? outcomeOf(intent)
          : yield* Failure.refused(`The payment needs the customer (${intent.status}).`, "unconfirmed");
      }),

      refund: Effect.fn("Stripe.refund")(function* (payment, amount, key) {
        const id = yield* Gateway.named(IntentId, payment);
        const units = yield* toStripe(amount);
        // Stripe takes a number without a currency, which is that of the payment.
        const { currency } = yield* get(Intent, `/payment_intents/${id}`);
        if (currency !== amount.currency.code) return yield* Failure.refused(`The payment was made in ${currency}.`);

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
          : yield* Failure.refused(`The refund is ${refund.status}.`);
      }),

      forget: Effect.fn("Stripe.forget")(function* (token) {
        const id = yield* methodOf(token);
        const { customer } = yield* get(Method, `/payment_methods/${id}`);
        if (customer !== null) yield* post(Method, `/payment_methods/${id}/detach`, {});
      }),
    } satisfies Gateway.Gateway;
  }),
});
