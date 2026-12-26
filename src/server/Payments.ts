/**
 * Paying through payment processors, and paying money back.
 *
 * A processor is asked outside of transactions. What it reports is booked as
 * events, each of which counts once, whether it comes with an answer, in a
 * notification or both.
 */
import { and, eq, inArray, isNull, max, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Redacted, Result, Schema, Struct } from "effect";
import { Base64Url } from "effect/encoding";

import { type CustomerSession, mayAccess } from "#domain/Access";
import { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import { isWrongIban } from "#domain/BankTransfers";
import type { CalendarDate } from "#domain/CalendarDate";
import { NotFound, Refused } from "#domain/Errors";
import {
  type CorrectionId,
  CustomerId,
  type InvoiceId,
  type PayableId,
  type PayMethodId,
  type TransactionId,
  UserId,
} from "#domain/Ids";
import { Language } from "#domain/Language";
import { GatewayName, type ModuleInput } from "#domain/Modules";
import { convert, type Money } from "#domain/Money";
import type { MoneyMoved } from "#domain/MoneyMoved";
import {
  type Checkout,
  type Element,
  hasEnded,
  type Keepers,
  type Keeping as KeepingView,
  KeepingWishes,
  type KeptMethod,
  kindOf,
  type KeptOutcome,
  type PaymentStarter,
  type PayMethodEdit,
  type PayMethodOrder,
  type PayMethodView,
  type Refund,
  type Side,
  type Unpaid,
  type WayToPay,
  type WayView,
} from "#domain/Payments";
import type { Email } from "#domain/Text";

import { Actor, ActorKind, system } from "./Actor.ts";
import * as Currencies from "./Currencies.ts";
import { beyond, remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { naming } from "./database/Search.ts";
import * as Disputes from "./Disputes.ts";
import * as Failures from "./Failures.ts";
import * as Holds from "./Holds.ts";
import * as Jobs from "./Jobs.ts";
import { mailCustomer, mailStaff } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Mergers from "./Mergers.ts";
import * as Modules from "./Modules.ts";
import {
  type Event,
  type Holder,
  type Keeping,
  type Kept,
  type Notification,
  type Payable,
  type Posted,
  type Started,
  type Visitor,
} from "./modules/Gateway.ts";
import { isRefusal, type ModuleError } from "./modules/ModuleError.ts";
import {
  Account,
  accountMoney,
  accountWording,
  asked,
  auditAccount,
  first,
  inquiry,
  known,
  ofAccount,
  Office,
  office,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Payables from "./Payables.ts";
import { verifyArea } from "./Places.ts";
import { Registry } from "./plugins/Registry.ts";
import * as PaymentTokens from "./security/PaymentTokens.ts";
import { Vault } from "./security/Vault.ts";
import {
  forwardPage,
  keptPage,
  methodLinkPage,
  methodReturnPage,
  notificationsPage,
  payMethodsPage,
  orderReturnPage,
  returnPage,
  sharedPaymentPage,
  sharedReturnPage,
} from "./Site.ts";
import * as Ways from "./Ways.ts";
import { wordingFor } from "./Wording.ts";

/** What is paid, and whose it is. What belongs to someone else is not found. */
export interface Subject extends Payables.Payment {
  readonly customerId: CustomerId;
  /** With what somebody else pays for the customer. */
  readonly link?: {
    readonly token: Redacted.Redacted;
    readonly language: Language;
    /** Where the receipt goes. Nothing until they have begun to pay. */
    readonly email: Email | null;
  };
}

/** Keeps a payment method for later, with who has left it if that is known. It is charged after those that are there already. */
const keep = Effect.fnUntraced(function* (
  gateway: GatewayName,
  { token, label, expires }: Kept,
  userId: UserId | null = null,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payMethods } = tables;
  const last = writer
    .select({ position: max(payMethods.position) })
    .from(payMethods)
    .where(eq(payMethods.customerId, customer.id));
  const stored = yield* PaymentTokens.stored(token);
  const added = yield* (
    writer
      .insert(payMethods)
      .values({
        customerId: customer.id,
        gateway,
        userId,
        ...stored,
        label,
        expires,
        position: sql`coalesce((${last}), -1) + 1`,
      })
      .onConflictDoUpdate({
        target: [payMethods.customerId, payMethods.gateway, payMethods.digest],
        // Whoever was told that it ends is told again of another end.
        set: {
          label,
          expires,
          endingTold: sql`${payMethods.endingTold} and ${payMethods.expires} is not distinct from excluded.expires`,
        },
      })
      // A row that was there before has been changed by this transaction.
      .returning({ isNew: sql<boolean>`xmax = 0` })
  );
  if (Array.some(added, Struct.get("isNew"))) yield* auditAccount({ _tag: "PayMethodKept", label });
});

/** Takes in what a processor now knows of a kept payment method, such as the end of a card that the bank sent anew. */
const renew = Effect.fnUntraced(function* (gateway: GatewayName, { expires, label, token }: Kept) {
  const { read } = yield* Database;
  const { payMethods } = tables;
  const digest = yield* PaymentTokens.digestOf(token);
  const found = yield* inquiry(
    first(
      read
        .select()
        .from(payMethods)
        .where(and(eq(payMethods.gateway, gateway), eq(payMethods.digest, digest))),
    ),
  );
  if (found === undefined) return;
  yield* operation(
    withAccount(found.customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer
          .update(payMethods)
          .set({ label, expires, endingTold: found.expires === expires && found.endingTold })
          .where(eq(payMethods.id, found.id));
        yield* auditAccount({ _tag: "PayMethodChanged", label });
      }),
    ),
  );
});

/** Forgets a kept payment method that its processor can charge no more. */
const lapse = Effect.fnUntraced(function* (gateway: GatewayName, token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { payMethods } = tables;
  const digest = yield* PaymentTokens.digestOf(token);
  const found = yield* inquiry(
    first(
      read
        .select()
        .from(payMethods)
        .where(and(eq(payMethods.gateway, gateway), eq(payMethods.digest, digest))),
    ),
  );
  if (found === undefined) return;
  yield* operation(
    withAccount(found.customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.delete(payMethods).where(eq(payMethods.id, found.id));
        yield* auditAccount({ _tag: "PayMethodLapsed", label: found.label });
      }),
    ),
  );
});

/** The invoices that an event is about. */
const aboutOf = Effect.fnUntraced(function* (id: PayableId) {
  const { customer } = yield* Account;
  return Array.map(yield* Payables.invoicesOf(id, customer.id), Struct.get("id"));
});

/**
 * What a payment in another currency settles: what the customer was asked
 * for, if that was taken, or else as much as was taken at the rate at which it
 * was asked for.
 */
const settled = Effect.fnUntraced(function* (gateway: GatewayName, payableId: PayableId, money: Money) {
  const writer = yield* Writer;
  const taken = yield* Ledger.inDecimalsOf(money);
  const currency = money.currency.code;
  const quotes = yield* writer.query.conversions.findMany({
    where: { payableId, gateway, currency },
    orderBy: { createdAt: "desc" },
  });
  const quote = Array.findFirst(quotes, (one) => one.taken === taken).pipe(Option.orElse(() => Array.head(quotes)));
  if (Option.isNone(quote)) return yield* Ledger.refuse("payment_currency_wrong");
  const { amount, rate } = quote.value;
  return {
    amount: quote.value.taken === taken ? amount : Amount.Amount.make(Math.round((amount * taken) / quote.value.taken)),
    taken: { takenAmount: taken, takenCurrency: currency, rate },
  };
});

/** Who has begun to pay some invoices at a provider, if that is one person of the account and nobody else. */
const payerOf = Effect.fnUntraced(function* (ids: ReadonlyArray<InvoiceId>, gateway: GatewayName) {
  const writer = yield* Writer;
  const begun = yield* writer.query.activities.findMany({
    columns: { actor: true, actorId: true },
    where: {
      RAW: ({ activity, names }) =>
        sql`${naming(names, ids)} and ${activity}->>'_tag' = 'PaymentBegun' and ${activity}->>'gateway' = ${gateway}`,
    },
  });
  const people = Array.dedupe(
    Array.map(begun, ({ actor, actorId }) => (actor === "customer" && actorId !== null ? UserId.make(actorId) : null)),
  );
  return people.length === 1 ? (people[0] ?? null) : null;
});

const bookPayment = Effect.fnUntraced(function* (gateway: GatewayName, event: Extract<Event, { _tag: "Paid" }>) {
  const { payableId, reference } = event;
  const { currency, customer } = yield* Account;
  const invoices = yield* Payables.invoicesOf(payableId, customer.id);
  const [{ startedBy }] = invoices;
  const { amount, taken } =
    event.amount.currency.code === currency.code
      ? { amount: yield* Ledger.inAccountCurrency(event.amount), taken: undefined }
      : yield* settled(gateway, payableId, event.amount);
  const inBooks = (money: Money) =>
    taken === undefined ? Ledger.inAccountCurrency(money) : Ledger.inCurrencyOf({ amount, ...taken }, money);
  const payment = {
    gateway,
    method: event.method ?? event.kept?.label,
    reference,
    amount,
    taken,
    fee: yield* Ledger.feeIn(event.fee, reference, inBooks),
    cardCountry: event.cardCountry,
    startedBy,
  };
  const ids = Array.map(invoices, Struct.get("id"));
  const only = Array.findFirst(ids, (id) => id === payableId);
  yield* Option.isSome(only)
    ? Ledger.receive(yield* Ledger.invoiceOf(only.value), payment)
    : Ledger.distribute(
        Array.map(ids, (id) => ({ id })),
        payment,
        true,
      );
  if (Predicate.isNotNull(event.kept)) yield* keep(gateway, event.kept, yield* payerOf(ids, gateway));
});

/** Tells the customer that a payment takes some days, or that it did not go through. */
const tellHowItStands = Effect.fnUntraced(function* (_tag: "PaymentFailed" | "PaymentPending", payableId: PayableId) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag, payableId });
});

/** What staff said about a refund that they make. */
type Terms = Pick<Refund, "invoiceId" | "notify" | "reason">;

/** A refund that was made at the processor is news for the customer. */
const unasked: Terms = { notify: true, reason: "" };

/** Why money goes back, in the language of the customer. */
const reasonFor = ({ reason }: Terms) =>
  reason === "" ? Effect.map(accountWording, ({ messages }) => messages.invoice.refunded) : Effect.succeed(reason);

interface Returned {
  readonly invoiceId: InvoiceId;
  readonly amount: Amount.Amount;
  readonly correctionId: CorrectionId | null;
}

/** The credit notes that money took which went back. An invoice that is owed again needs none. */
const notesOf = (returned: ReadonlyArray<Pick<Returned, "correctionId">>): ReadonlyArray<CorrectionId> =>
  Array.filter(Array.map(returned, Struct.get("correctionId")), Predicate.isNotNull);

/** Tells the customer about money that goes back, with the credit note that it took. */
const tell = Effect.fnUntraced(function* (
  _tag: "PaymentCredited" | "PaymentRefunded",
  { amount, ...returned }: Returned,
) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag, ...returned, amount: yield* accountMoney(amount) });
});

/** Books a refund of the locked account. Answers with its credit notes, or with nothing if it was known. */
const payBack = Effect.fnUntraced(function* (id: TransactionId, amount: Amount.Amount, refund: string, terms: Terms) {
  const payment = yield* Ledger.movementOf(id);
  const sources = yield* Ledger.sourcesOf(payment, amount, terms.invoiceId);
  const made = yield* Ledger.payBack(payment, sources, refund, yield* reasonFor(terms));
  if (Option.isSome(made) && terms.notify) {
    yield* Effect.forEach(made.value, (each) => tell("PaymentRefunded", each), { discard: true });
  }
  return Option.map(made, notesOf);
});

/** Whose some money is, for someone who may see that of every customer. */
const ownerOf = (id: TransactionId) =>
  Database.use(({ read }) => read.query.transactions.findFirst({ where: { id }, columns: { customerId: true } })).pipe(
    asked,
    inquiry,
    Effect.map(Struct.get("customerId")),
  );

const bookRefund = Effect.fnUntraced(function* (
  gateway: GatewayName,
  event: Extract<Event, { _tag: "Refunded" }>,
  terms: Terms,
) {
  const { read } = yield* Database;
  const payment = yield* inquiry(
    asked(read.query.transactions.findFirst({ where: Ledger.called(gateway, event.payment) })),
  );
  const made = yield* operation(
    withAccount(payment.customerId)(
      Effect.flatMap(Ledger.inCurrencyOf(payment, event.amount), (amount) =>
        payBack(payment.id, amount, event.reference, terms),
      ),
    ),
  );
  return Option.getOrElse(made, Array.empty<CorrectionId>);
});

/**
 * Tells the staff once of a refund that failed after the provider took it,
 * which providers may tell again with each later notice of the payment. The
 * money is back with the operator, so whatever was booked for it is for staff
 * to settle.
 */
const refundFailed = Effect.fnUntraced(function* (
  gateway: GatewayName,
  { payment, reason, reference }: Extract<Event, { _tag: "RefundFailed" }>,
) {
  const { read } = yield* Database;
  const found = yield* inquiry(asked(read.query.transactions.findFirst({ where: Ledger.called(gateway, payment) })));
  yield* operation(
    withAccount(found.customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { activity, customerId } = tables.activities;
        const told = yield* Effect.orDie(
          writer
            .select({ id: tables.activities.id })
            .from(tables.activities)
            .where(
              and(
                eq(customerId, found.customerId),
                sql`${activity}->>'_tag' = 'RefundFailed'`,
                sql`${activity}->>'gateway' = ${gateway}`,
                sql`${activity}->>'refund' = ${reference}`,
              ),
            )
            .limit(1),
        );
        if (Array.isReadonlyArrayNonEmpty(told)) return;
        yield* auditAccount({
          _tag: "RefundFailed",
          transactionId: found.id,
          gateway,
          payment: found.reference ?? payment,
          refund: reference,
          reason,
        });
        yield* mailStaff({
          _tag: "StaffRefundFailed",
          transactionId: found.id,
          refund: reference,
          reason,
        });
      }),
    ),
  );
});

/**
 * Writes into the log that somebody could not pay at the provider. A provider
 * tells the same more than once, which is no news until it is tried again.
 */
const noteFailure = Effect.fnUntraced(function* (id: InvoiceId, gateway: GatewayName, why: Holds.Why) {
  const writer = yield* Writer;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid") return;
  const latest = yield* writer.query.activities.findFirst({
    columns: { activity: true },
    where: {
      RAW: ({ activity, names }) =>
        sql`${naming(names, [id])}
          and ${activity}->>'_tag' in ('PaymentBegun', 'PaymentFailed', 'ChargeFailed')`,
    },
    orderBy: { id: "desc" },
  });
  const told = latest?.activity;
  if (told !== undefined && "reason" in told && told.reason === why.reason) return;
  yield* auditAccount({ _tag: "PaymentFailed", ...Ledger.reference(invoice), gateway, ...why });
});

const bookOther = Effect.fnUntraced(function* (
  gateway: GatewayName,
  event: Exclude<Event, { _tag: "Refunded" }>,
  toldAt: DateTime.Utc,
) {
  if (event._tag === "RefundFailed") return yield* refundFailed(gateway, event);
  if (event._tag === "Kept") return yield* operation(withAccount(event.customerId)(keep(gateway, event.kept)));
  if (event._tag === "Renewed") return yield* renew(gateway, event.kept);
  if (event._tag === "Lapsed") return yield* lapse(gateway, event.token);
  if (event._tag === "Disputed") return yield* Disputes.record(gateway, event, toldAt);
  const { payableId } = event;
  const named = { gateway, reference: event.reference };
  return yield* operation(
    withAccount(yield* Payables.ownerOf(payableId))(
      Effect.gen(function* () {
        if (event._tag === "Paid") return yield* bookPayment(gateway, event);
        const ids = yield* aboutOf(payableId);
        if (event._tag === "Pending") {
          const waiting = yield* Effect.forEach(ids, (id) => Holds.wait(id, named));
          return Array.some(waiting, Boolean) ? yield* tellHowItStands("PaymentPending", payableId) : undefined;
        }
        const why = { reason: event.reason, cause: event.cause ?? null };
        const failed = yield* Effect.forEach(ids, (id) => Holds.fail(id, named, why));
        // Nobody who waits for it has read yet that it did not go through.
        if (Array.some(failed, Boolean)) return yield* tellHowItStands("PaymentFailed", payableId);
        return yield* Effect.forEach(ids, (id) => noteFailure(id, gateway, why), { discard: true });
      }),
    ),
  );
});

/** Books what has happened and was told at a time, and answers with the credit notes that it took. */
const bookEvent = (gateway: GatewayName, event: Event, terms: Terms, toldAt: DateTime.Utc) =>
  (event._tag === "Refunded"
    ? bookRefund(gateway, event, terms)
    : Effect.as(bookOther(gateway, event, toldAt), Array.empty<CorrectionId>())
  ).pipe(Effect.provideService(Actor, { _tag: "Gateway", name: gateway }));

/** What an event is about, as the staff find it at the processor. */
const referenceOf = (event: Event) => {
  if ("reference" in event) return event.reference;
  return "kept" in event ? event.kept.label : "lapsed";
};

/** What an event is about, as far as the books know it: the invoices that are to be paid, or the payment. */
const concernOf = Effect.fnUntraced(function* (gateway: GatewayName, event: Event) {
  if (event._tag === "Kept") return { customerId: event.customerId, matters: [] } satisfies Modules.Concern;
  if (event._tag === "Renewed" || event._tag === "Lapsed") return Modules.nothing;
  const payment = yield* inquiry(
    Database.use(({ read }) =>
      read.query.transactions.findFirst({
        columns: { id: true, customerId: true },
        where: Ledger.called(gateway, "payment" in event ? event.payment : event.reference),
      }),
    ),
  );
  const { customerId, matters } = "payableId" in event ? yield* Payables.concernOf(event.payableId) : Modules.nothing;
  return {
    customerId: customerId ?? payment?.customerId ?? null,
    matters: payment === undefined ? matters : [...matters, { _tag: "Payment", id: payment.id }],
  } satisfies Modules.Concern;
});

/** What staff know some money by that a processor told of. */
export const subjectOf = (gateway: GatewayName, { reference }: MoneyMoved) =>
  Effect.map(Modules.nameOf(gateway), (name) => `${name} ${reference}`);

/** Why something is not booked. What it belongs to may be missing. */
const refusalOf = ({ _tag }: MoneyMoved, error: NotFound | Refused) =>
  error._tag === "Refused" ? error : new Refused({ rule: _tag === "Paid" ? "invoice_unknown" : "payment_unknown" });

/**
 * Sees to money that has moved and could not be booked. It waits for the
 * staff, who are told, and an invoice that it pays waits as for any payment
 * that is on its way: nobody is reminded of it, or charged for it again.
 */
const keepUnbooked = Effect.fnUntraced(function* (
  gateway: GatewayName,
  event: MoneyMoved,
  error: NotFound | Refused,
  toldAt: DateTime.Utc,
) {
  const job = { _tag: "Book", gateway, event, toldAt } as const;
  const isMissing = error._tag === "NotFound";
  // A refund may be told before its payment.
  if (isMissing && event._tag === "Refunded") {
    yield* Jobs.Jobs.use((jobs) => jobs.offer(job));
    return;
  }
  // A bank debit that failed before it arrived was never booked, and nothing is taken back of it.
  const isOver = isMissing && event._tag === "Disputed" && event.state === "lost";
  if (isOver && !(yield* inquiry(Failures.isUnbooked(gateway, event.payment)))) return;
  const { detail = null, rule } = refusalOf(event, error);
  const subject = yield* subjectOf(gateway, event);
  yield* operation(Failures.record(job, subject, { _tag: "Rule", rule, detail }));
  if (!isMissing && event._tag === "Paid") {
    const { payableId, reference } = event;
    yield* Effect.ignore(bookEvent(gateway, { _tag: "Pending", payableId, reference }, unasked, toldAt));
  }
});

const hasMoved = (event: Event): event is MoneyMoved =>
  event._tag === "Paid" || event._tag === "Refunded" || event._tag === "Disputed";

/** Books what a processor tells, or writes down that this is not possible. Answers with the credit notes if it is. */
const bookOrKeep = Effect.fnUntraced(function* (gateway: GatewayName, event: Event, terms: Terms) {
  const toldAt = yield* DateTime.now;
  return yield* bookEvent(gateway, event, terms, toldAt).pipe(
    Effect.asSome,
    Effect.catch(
      Effect.fnUntraced(function* (error) {
        yield* Modules.log(yield* concernOf(gateway, event), {
          module: gateway,
          action: "booking",
          request: referenceOf(event),
          response: error._tag === "Refused" ? error.rule : "There is no such invoice or payment.",
          failed: true,
          took: null,
        });
        if (hasMoved(event)) yield* keepUnbooked(gateway, event, error, toldAt);
        return Option.none();
      }),
    ),
  );
});

/** Books money that a processor told of and that could not be booked then. */
export const bookLater = Effect.fn("Payments.bookLater")(
  ({
    event,
    gateway,
    toldAt,
  }: {
    readonly event: MoneyMoved;
    readonly gateway: GatewayName;
    readonly toldAt: DateTime.Utc;
  }) => Effect.mapError(bookEvent(gateway, event, unasked, toldAt), (error) => refusalOf(event, error)),
);

/** Books what a processor has answered, with the credit notes that it took. */
const bookAll = Effect.fnUntraced(function* (gateway: GatewayName, events: ReadonlyArray<Event>, terms: Terms) {
  const made = yield* Effect.forEach(events, (event) =>
    Effect.map(bookOrKeep(gateway, event, terms), (notes) => ({ event, notes })),
  );
  return {
    // Whether money has moved and is in the books, and will not only be there later.
    isBooked: Array.some(made, ({ event, notes }) => Option.isSome(notes) && hasMoved(event)),
    corrections: Array.flatMap(made, ({ notes }) => Option.getOrElse(notes, Array.empty<CorrectionId>)),
  };
});

/** Books what a processor has answered. Answers whether money has moved: if not, it will be told later. */
const book = (gateway: GatewayName, events: ReadonlyArray<Event>) =>
  Effect.map(bookAll(gateway, events, unasked), Struct.get("isBooked"));

/** How often one customer, or whoever has a link, may have processors do something. Stolen cards need many tries. */
const tries = { limit: 30, window: "1 hour" } as const;
const allow = (who: CustomerId | PayableId) => Limits.allow(["pay", who], tries);

/** The customer of the account, as a processor sees them. */
const holder = Effect.map(Account, ({ customer }): Holder => ({
  ...Struct.pick(customer, ["id", "name", "email", "language"]),
  country: customer.address?.country ?? null,
}));

/** What is paid, as a processor sees it. */
const payableOf = Effect.fnUntraced(function* ({ id, link, order }: Subject, gateway: GatewayName) {
  const { settings } = yield* Office;
  const customer = yield* holder;
  const { messages } =
    link === undefined
      ? yield* accountWording
      : wordingFor({ language: link.language, region: customer.country, timeZone: null }, settings);
  const invoices = yield* Payables.openOf(id);
  const number = Payables.nameOf(invoices);
  return {
    payableId: id,
    number,
    amount: yield* accountMoney(Payables.balanceOf(invoices)),
    description: messages.invoice.payment(number, settings.companyName),
    ...(link === undefined
      ? {
          payer: customer,
          holder: customer,
          returnUrl: yield* order === undefined ? returnPage(id, gateway) : orderReturnPage(order, gateway),
          cancelUrl: yield* Payables.pageOf({ id, order }),
        }
      : {
          payer: { ...customer, language: link.language, email: link.email ?? customer.email },
          holder: null,
          returnUrl: yield* sharedReturnPage(link.token, gateway),
          cancelUrl: yield* sharedPaymentPage(link.token),
        }),
    notifyUrl: yield* notificationsPage(gateway),
  } satisfies Payable;
});

/**
 * The ways that are offered for some invoices, of which so much is owed. If the operator holds customers to the one that
 * was chosen for them, it is that one, unless it takes the money no more: then it binds nobody.
 */
export const offeredFor = Effect.fnUntraced(function* (
  payer: Ways.Payer,
  invoices: ReadonlyArray<{ readonly gateway: GatewayName | null }>,
  owed: Amount.Amount,
) {
  const { settings } = yield* Office;
  const taking = Ways.taking(yield* Ways.inUse, payer, owed);
  const chosen = Array.dedupe(Array.map(invoices, Struct.get("gateway")));
  const isChosen = ({ gateway }: WayView) => Array.contains(chosen, gateway);
  const fixed = settings.gatewayChoice || chosen.length > 1 ? [] : Array.filter(taking, isChosen);
  const offered = Array.isReadonlyArrayNonEmpty(fixed)
    ? fixed
    : Array.filter(taking, (way) => way.atInvoice || isChosen(way));
  return Array.map(offered, Struct.get("gateway"));
});

/** Refuses a way to pay that is not offered for what the customer pays. */
export const holdTo = Effect.fnUntraced(function* ({ customerId, id }: Subject, gateway: GatewayName) {
  const { read } = yield* Database;
  const payer = yield* known(
    read.query.customers.findFirst({ where: { id: customerId }, columns: { currency: true, groupId: true } }),
  );
  const invoices = yield* Payables.invoicesOf(id, customerId);
  const owed = Payables.balanceOf(Array.filter(invoices, Payables.isOpen));
  if (Array.contains(yield* offeredFor(payer, invoices, owed), gateway)) return undefined;
  const found = Array.findFirst(yield* Ways.inUse, ({ way }) => way.gateway === gateway);
  return yield* Ledger.refuse(
    Option.match(found, {
      onNone: () => "gateway_disabled",
      onSome: ({ hindrance }) => (hindrance(payer) === "currency" ? "gateway_currency" : "way_not_offered"),
    }),
  );
});

/** How long a rate holds for the same amount, so that what the customer was shown in the morning is what is taken. */
const rateHolds = Duration.days(1);

/**
 * What a way takes instead of what is owed, if it takes another currency: at the rate that was kept for the same amount,
 * or else at the one of the moment.
 */
export const conversionOf = Effect.fnUntraced(function* (id: PayableId | null, gateway: GatewayName, owed: Money) {
  const { convertsTo } = yield* Ways.of(gateway);
  if (convertsTo === null || convertsTo === owed.currency.code || owed.amount <= 0) return Option.none();
  const all = yield* Currencies.list;
  const from = Array.findFirst(all, ({ code }) => code === owed.currency.code);
  const to = Array.findFirst(all, ({ code }) => code === convertsTo);
  if (Option.isNone(from) || Option.isNone(to)) return Option.none();
  const { read } = yield* Database;
  // Whether a rate still holds changes without the database.
  yield* beyond;
  const since = DateTime.subtractDuration(yield* DateTime.now, rateHolds);
  const kept =
    id === null
      ? undefined
      : yield* read.query.conversions.findFirst({
          where: { payableId: id, gateway, currency: convertsTo, amount: owed.amount, createdAt: { gt: since } },
          orderBy: { createdAt: "desc" },
        });
  const amount = kept?.taken ?? convert(owed.amount, from.value, to.value);
  return amount <= 0
    ? Option.none()
    : Option.some({
        taken: { amount, currency: Struct.pick(to.value, ["code", "decimals"]) } satisfies Money,
        rate: kept?.rate ?? to.value.rate / from.value.rate,
        isKept: kept !== undefined,
      });
});

/**
 * What a way takes of a payable: what is owed, or else as much of the currency
 * that the way takes instead. The rate is kept, and tells what the payment
 * settles once it is taken.
 */
const quoted = Effect.fnUntraced(function* ({ customerId, id }: Subject, gateway: GatewayName, payable: Payable) {
  const { amount } = payable.amount;
  const found = yield* inquiry(conversionOf(id, gateway, payable.amount));
  if (Option.isNone(found)) return payable;
  const { isKept, rate, taken } = found.value;
  if (!isKept) {
    const { conversions } = tables;
    const createdAt = yield* DateTime.now;
    const { code: currency } = taken.currency;
    yield* operation(
      Writer.use((writer) =>
        writer
          .insert(conversions)
          .values({ customerId, payableId: id, gateway, amount, currency, taken: taken.amount, rate, createdAt })
          .onConflictDoUpdate({
            target: [conversions.payableId, conversions.gateway, conversions.currency, conversions.taken],
            set: { amount, rate, createdAt },
          }),
      ),
    );
  }
  return { ...payable, amount: taken };
});

const beginning = (subject: Subject, gateway: GatewayName) =>
  payableOf(subject, gateway).pipe(
    ofAccount(subject.customerId),
    inquiry,
    Effect.flatMap((payable) => quoted(subject, gateway, payable)),
  );

/** Keeps who has a provider take what is owed, as it may tell of the payment days later. Answers what is paid. */
const noteStarter = Effect.fnUntraced(function* (id: PayableId) {
  const writer = yield* Writer;
  const { _tag: who } = yield* Actor;
  const invoices = yield* Payables.openOf(id);
  const startedBy: PaymentStarter = who === "System" ? "wsctl" : who === "Admin" ? "staff" : "customer";
  const ids = Array.map(invoices, Struct.get("id"));
  yield* writer.update(tables.invoices).set({ startedBy }).where(inArray(tables.invoices.id, ids));
  return invoices;
});

/** Writes into the log that the customer went on to pay at a provider. */
const noteBegun = ({ customerId, id }: Subject, gateway: GatewayName) =>
  operation(
    withAccount(customerId)(
      Effect.flatMap(
        noteStarter(id),
        Effect.forEach(
          Effect.fnUntraced(function* (invoice) {
            const amount = yield* accountMoney(Ledger.balanceOf(invoice));
            yield* auditAccount({ _tag: "PaymentBegun", ...Ledger.reference(invoice), gateway, amount });
          }),
          { discard: true },
        ),
      ),
    ),
  );

/**
 * Begins a payment: where the customer goes to pay, or a code that they scan.
 * Whoever makes a transfer begins nothing here, as nobody would tell what came
 * of it.
 */
export const checkout = Effect.fn("Payments.checkout")(function* (
  subject: Subject,
  gateway: GatewayName,
  visitor: Visitor,
) {
  yield* allow(subject.link === undefined ? subject.customerId : subject.id);
  yield* inquiry(holdTo(subject, gateway));
  // They come back to nothing else than what they pay for.
  if (subject.order !== undefined && (yield* Payables.ofOrder(subject.order)).id !== subject.id) {
    return yield* new NotFound();
  }
  const opened = yield* Modules.gateway(gateway);
  // Somebody else has nothing kept here with which they could pay.
  if (subject.link !== undefined && opened.paysFromKept === true) return yield* new NotFound();
  const payable = yield* beginning(subject, gateway);
  const { amount } = payable;
  if ("instructions" in opened) return { _tag: "Transfer" } satisfies Checkout;
  const begun = yield* opened
    .checkout(payable, visitor)
    .pipe(Modules.logged(gateway, "checkout", payable.number, yield* Payables.concernOf(subject.id)));
  // Nothing has begun where nobody can pay.
  if (begun._tag === "Elsewhere") return begun satisfies Checkout;
  yield* noteBegun(subject, gateway);
  switch (begun._tag) {
    case "Posted":
      return (yield* forwarded(begun, payable.payer.language)) satisfies Checkout;
    case "Scan":
      return { ...begun, amount } satisfies Checkout;
    default:
      return begun satisfies Checkout;
  }
});

/**
 * Saves the settings of a provider. One that takes only some currencies is
 * switched on only if one of them is on offer, in which customers pay or into
 * which their way converts. Nobody is told to send money to an IBAN that is
 * none.
 */
export const saveGateway = (input: ModuleInput) =>
  Modules.saveGateway(
    input,
    Effect.fnUntraced(function* (opened) {
      const { currencies } = opened;
      if ("instructions" in opened && isWrongIban(opened.instructions.payee?.number ?? "")) {
        return yield* Ledger.refuse("iban_wrong");
      }
      const offered = yield* Currencies.list;
      return currencies === undefined || Array.some(offered, ({ code }) => Array.contains(currencies, code))
        ? undefined
        : yield* new Refused({ rule: "gateway_currencies", detail: Array.join(currencies, ", ") });
    }),
  );

/** A form that the browser posts to a processor, and the language of the page that it is posted from. */
const Forwarded = Schema.fromJsonString(
  Schema.Struct({
    url: Schema.URLFromString,
    fields: Schema.Record(Schema.String, Schema.String),
    language: Language,
    until: Schema.DateTimeUtcFromString,
  }),
);

/**
 * Sends the browser to a page of wsctl that posts the form of a processor.
 * The form is sealed into its address, so that nobody else can make wsctl
 * post one, and holds a quarter of an hour, as long as processors keep a
 * token for it.
 */
export const forwarded = Effect.fnUntraced(function* ({ fields, url }: Posted, language: Language) {
  const until = DateTime.addDuration(yield* DateTime.now, Duration.minutes(15));
  const text = yield* Effect.orDie(Schema.encodeEffect(Forwarded)({ url, fields, language, until }));
  const sealed = yield* Vault.use((vault) => vault.seal("forwarding", Redacted.make(text)));
  return { _tag: "Redirect", url: yield* forwardPage(Base64Url.encode(sealed)) } as const;
});

/** The form that a page of wsctl posts to a processor, if wsctl sealed it, and not too long ago. */
export const forwarding = Effect.fn("Payments.forwarding")(function* (note: string) {
  // Whether it is too late changes without the database.
  yield* beyond;
  const sealed = Result.getSuccess(Base64Url.decode(note));
  if (Option.isNone(sealed)) return Option.none();
  const opened = yield* Vault.use((vault) => vault.tryOpen("forwarding", sealed.value));
  const now = yield* DateTime.now;
  return pipe(
    Option.flatMap(opened, (text) => Schema.decodeOption(Forwarded)(Redacted.value(text))),
    Option.filter(({ until }) => DateTime.isGreaterThan(until, now)),
  );
});

/** Asks a processor what became of a payment, and books it. Answers why it is not paid, if it is not. */
const finish = Effect.fnUntraced(function* (
  subject: Subject,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) {
  const opened = yield* Modules.formerGateway(gateway);
  const payable = yield* beginning(subject, gateway).pipe(
    Effect.asSome,
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(payable)) return null;
  if (opened.returned === undefined) return "pending";
  const events = yield* opened
    .returned(payable.value, parameters)
    .pipe(Modules.logged(gateway, "return", payable.value.number, yield* Payables.concernOf(subject.id)));
  if (yield* book(gateway, events)) return null;
  const unpaid: Unpaid = Array.some(events, ({ _tag }) => _tag === "Failed") ? "failed" : "pending";
  return unpaid;
});

/**
 * Finishes a payment when someone comes back from the processor. Coming back
 * takes nothing from how often the customer may begin to pay.
 */
export const cameBack = Effect.fn("Payments.cameBack")(function* (
  subject: Subject,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) {
  yield* Limits.allow(["back", subject.customerId], tries);
  return yield* finish(subject, gateway, parameters);
});

/** The same for whoever it is that comes back: it counts only what the processor says. */
export const returned = (
  payment: Payables.Payment,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) =>
  Effect.flatMap(Payables.ownerOf(payment.id), (customerId) =>
    cameBack({ ...payment, customerId }, gateway, parameters),
  );

/**
 * Whether what a customer pays by a code is paid. While they look at codes,
 * the provider is asked about them at most every ten seconds; its
 * notification is usually there first.
 */
export const scanned = Effect.fn("Payments.scanned")(function* (subject: Subject, gateway: GatewayName) {
  if (yield* Limits.isFirst(["scan", subject.customerId], "10 seconds")) {
    yield* finish(subject, gateway, {}).pipe(
      Effect.catchTags({ ModuleError: () => Effect.void, Refused: () => Effect.void }),
    );
  }
  const invoices = yield* inquiry(Payables.invoicesOf(subject.id, subject.customerId));
  return { isPaid: !Array.some(invoices, ({ status }) => status === "unpaid") };
});

/**
 * Tells the staff that a notification was turned away, which happens if the
 * settings are wrong. Anyone can send one, so that is written once an hour.
 */
const turnedAway = (gateway: GatewayName) =>
  Effect.fnUntraced(function* ({ detail }: ModuleError) {
    if (!(yield* Limits.isFirst(["turned away", gateway], "1 hour"))) return;
    const call = { module: gateway, action: "notification", request: "", response: detail, failed: true, took: null };
    yield* Modules.log(Modules.nothing, call);
  });

/**
 * Writes into the log what a processor has told and what was done with it. Some
 * sign nothing, so that anyone can have them tell the same again, and it is
 * written at most once in a while.
 */
const noteTold = Effect.fnUntraced(function* (
  gateway: GatewayName,
  request: string,
  response: string,
  event: Event | null,
) {
  const isNews = yield* Limits.isFirst(["told", gateway, request, response], event === null ? "1 hour" : "1 minute");
  if (!isNews) return;
  const concern = event === null ? Modules.nothing : yield* concernOf(gateway, event);
  yield* Modules.log(concern, {
    module: gateway,
    action: "notification",
    request,
    response,
    failed: false,
    took: null,
  });
});

/** Whether the money of which a processor tells is in the books already. */
const isInBooks = (gateway: GatewayName, reference: string) =>
  inquiry(
    Database.use(({ read }) =>
      read.query.transactions.findFirst({ columns: { id: true }, where: Ledger.called(gateway, reference) }),
    ),
  ).pipe(Effect.map(Predicate.isNotUndefined));

/** Books what a processor tells by itself, and writes down what became of it. */
const bookTold = Effect.fnUntraced(function* (gateway: GatewayName, event: Event) {
  const money = event._tag === "Paid" || event._tag === "Refunded" ? event : null;
  const isKnown = money !== null && (yield* isInBooks(gateway, money.reference));
  const done = yield* bookOrKeep(gateway, event, unasked);
  const request = Array.join(
    [
      event._tag,
      referenceOf(event),
      ...(money === null
        ? []
        : [Amount.format(money.amount.amount, money.amount.currency.decimals), money.amount.currency.code]),
    ],
    " ",
  );
  const made = money === null ? "Noted." : "Booked.";
  yield* noteTold(gateway, request, Option.isNone(done) ? "Not booked." : isKnown ? "Known already." : made, event);
});

/** Takes a notification of a processor. It fails only if the processor shall send it again. */
export const notified = Effect.fn("Payments.notified")(function* (
  gateway: GatewayName,
  notification: Notification,
  ip: string,
) {
  yield* Limits.allow(["notification", Limits.visitorOf(ip)], { limit: 600, window: "1 minute" });
  const opened = yield* Modules.formerGateway(gateway);
  if (opened.notified === undefined) return yield* Ledger.refuse("gateway_disabled");
  const events = yield* opened.notified(notification).pipe(
    Effect.catchTag("ModuleError", (error) =>
      // What was signed before the secret was replaced may still be under way.
      Effect.flatMap(
        Modules.replacedGateway(gateway),
        Option.match({
          onNone: () => Effect.fail(error),
          onSome: ({ notified: read }) =>
            read === undefined ? Effect.fail(error) : Effect.mapError(read(notification), () => error),
        }),
      ),
    ),
    Effect.tapErrorTag("ModuleError", turnedAway(gateway)),
  );
  if (Array.isReadonlyArrayEmpty(events)) return yield* noteTold(gateway, "", "Nothing in it is for wsctl.", null);
  return yield* Effect.forEach(events, (event) => bookTold(gateway, event), { discard: true });
});

/** The order in which payment methods are charged. */
export const inTurn = { orderBy: { position: "asc", id: "asc" } } as const;

const keptBy = (customerId: CustomerId) =>
  Database.use(({ read }) => read.query.payMethods.findMany({ ...inTurn, where: { customerId } }));

/** The payment methods of a customer in the order in which they are charged. */
export const methodsOf = Effect.fn("Payments.methodsOf")(function* (
  customer: Ways.Payer & { readonly id: CustomerId },
) {
  const taking = Ways.taking(yield* Ways.inUse, customer, Amount.zero);
  return Array.map(yield* keptBy(customer.id), ({ createdAt: keptAt, ...method }): PayMethodView => ({
    ...Struct.pick(method, ["id", "gateway", "label", "name", "expires", "address"]),
    keptAt,
    isUsable: Array.some(taking, ({ gateway }) => gateway === method.gateway),
  }));
});

/** The payment methods of the account. */
export const methods = Effect.flatMap(Account, ({ customer }) => methodsOf(customer));

/** What is to be paid with a payment method that is kept: by whom, in which way if one was chosen, and how much. */
interface Due {
  readonly payer: Ways.Payer;
  readonly gateway: GatewayName | null;
  /** Nothing if it is not known yet. */
  readonly amount: Amount.Amount;
}

/**
 * Which of the payment methods that a customer has left, in their order, are charged for something by themselves. If no
 * way was chosen for it, any can be. A card that has ended is tried only after the others.
 */
export const methodsAmong = <A extends Pick<typeof tables.payMethods.$inferSelect, "expires" | "gateway">>(
  kept: ReadonlyArray<A>,
  { amount, gateway, payer }: Due,
  inUse: ReadonlyArray<Ways.WayInUse>,
  today: CalendarDate,
): ReadonlyArray<A> => {
  const taking = Ways.taking(inUse, payer, amount);
  // A way that is off, or that does not take it, is as if none was chosen, and nothing kept with it can be charged.
  const chosen = Array.filter(taking, (way) => way.gateway === gateway);
  const ways = Array.filter(Array.isReadonlyArrayNonEmpty(chosen) ? chosen : taking, Struct.get("atRenewal"));
  const fit = Array.filter(kept, (method) => Array.some(ways, (way) => way.gateway === method.gateway));
  return [
    ...Array.filter(fit, (method) => !hasEnded(method, today)),
    ...Array.filter(fit, (method) => hasEnded(method, today)),
  ];
};

/** Whether so much is charged by itself. More than the customer allows, and all of an exempt one, is paid by hand. */
export const isCharged = (
  { chargeExempt, chargeLimit }: Pick<typeof tables.customers.$inferSelect, "chargeExempt" | "chargeLimit">,
  amount: Amount.Amount,
): boolean => !chargeExempt && (chargeLimit === null || amount <= chargeLimit);

/**
 * Tells what is charged by itself for so much that the account pays in a way, one if the other is not kept any more, and
 * for which record that is, if there is one yet.
 */
export const charged = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const inUse = yield* Ways.inUse;
  const kept = yield* keptBy(customer.id);
  const pays = yield* Mergers.payingFor(customer.id);
  return (gateway: GatewayName | null, amount: Amount.Amount, about: string | null): ReadonlyArray<KeptMethod> => {
    const meant = Array.filter(kept, ({ id }) => pays(id, about));
    return isCharged(customer, amount)
      ? Array.map(
          methodsAmong(meant, { payer: customer, gateway, amount }, inUse, today),
          Struct.pick(["id", "label", "name", "expires"]),
        )
      : [];
  };
}).pipe(Effect.withSpan("Payments.charged"));

const nothingKept: Effect.Success<typeof charged> = () => [];

/** The same for whoever asks. Only who sees the invoices of the account is told what is kept to pay them with. */
export const chargedFor = Effect.fnUntraced(function* (session: CustomerSession) {
  return mayAccess(session, "billing") ? yield* charged : nothingKept;
});

type Method = typeof tables.payMethods.$inferSelect;

const methodOf = (customerId: CustomerId, id: PayMethodId) =>
  Database.use(({ read }) => read.query.payMethods.findFirst({ where: { customerId, id } }));

/** Charges a payment method. Answers whether the payment is booked already. */
const chargeBy = Effect.fnUntraced(function* (subject: Subject, { gateway, label, token }: Method, reason: Started) {
  const opened = yield* Modules.gateway(gateway);
  if (opened.charge === undefined) return yield* Ledger.refuse("gateway_disabled");
  const payable = yield* beginning(subject, gateway);
  const secret = yield* PaymentTokens.open(token);
  yield* operation(withAccount(subject.customerId)(noteStarter(subject.id)));
  const events = yield* opened
    .charge(payable, secret, reason)
    .pipe(Modules.logged(gateway, "charge", payable.number, yield* Payables.concernOf(subject.id)));
  return yield* book(
    gateway,
    Array.map(events, (event) => (event._tag === "Paid" ? { method: label, ...event } : event)),
  );
});

/** Nobody pays an invoice twice at the same time. */
const alone = <A, E, R>(effect: Effect.Effect<A, E, R>, { customerId, id }: Subject) =>
  Effect.flatMap(inquiry(Payables.invoicesOf(id, customerId)), (invoices) =>
    exclusively(...Array.map(invoices, (invoice) => `invoice:${invoice.id}`))(effect),
  );

/** Writes into the log that a charge was declined, and does what follows from it. */
const declined = <E, R>(
  { customerId, id }: Subject,
  { gateway, label: method }: Method,
  { cause, detail: reason }: ModuleError,
  then: Effect.Effect<void, E, R>,
) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const invoices = yield* Payables.openOf(id);
        yield* Effect.forEach(
          invoices,
          Effect.fnUntraced(function* (invoice) {
            const amount = yield* accountMoney(Ledger.balanceOf(invoice));
            yield* auditAccount({
              _tag: "ChargeFailed",
              ...Ledger.reference(invoice),
              gateway,
              method,
              amount,
              reason,
              cause: cause ?? null,
            });
          }),
        );
        yield* then;
      }),
    ),
  );

/** The payment methods with which an invoice of the account is paid by itself, in the order in which they are charged. */
export const methodsFor = Effect.fnUntraced(function* (
  invoice: Pick<Ledger.Invoice, "credit" | "gateway" | "id" | "paid" | "payable">,
) {
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const pays = yield* Mergers.payingFor(customer.id);
  const meant = Array.filter(yield* keptBy(customer.id), (method) => pays(method.id, invoice.id));
  const due = { payer: customer, gateway: invoice.gateway, amount: Ledger.balanceOf(invoice) };
  return methodsAmong(meant, due, yield* Ways.inUse, today);
});

/**
 * Pays an invoice with the first of the payment methods that the customer
 * left for the way in which it is paid, other than those that were declined
 * for it before. Nothing happens if there is none, or if the customer does not
 * want it charged any more, as this may come long after it was ordered: then
 * the customer pays by hand. After one that was declined the next one is
 * charged, or the customer is told, and one that nobody answered is tried again.
 */
export const charge = Effect.fn("Payments.charge")(function* (
  subject: Subject & Pick<Ledger.Invoice, "credit" | "gateway" | "id" | "paid" | "payable">,
  before: ReadonlyArray<PayMethodId>,
) {
  const { customerId, id } = subject;
  const kept = yield* Effect.gen(function* () {
    const { customer } = yield* Account;
    return isCharged(customer, Ledger.balanceOf(subject)) ? yield* methodsFor(subject) : [];
  }).pipe(ofAccount(customerId), inquiry);
  const [method, next] = Array.filter(kept, (each) => !Array.contains(before, each.id));
  if (method === undefined) return;
  const goOn = Effect.gen(function* () {
    const { customer } = yield* Account;
    return next !== undefined && customer.chargesNext
      ? yield* Jobs.charge(id, [...before, method.id])
      : yield* tellHowItStands("PaymentFailed", id);
  });
  const started = (yield* inquiry(renews(id))) ? "renewal" : "unscheduled";
  yield* chargeBy(subject, method, started).pipe(
    Effect.catchTag(
      "ModuleError",
      Effect.fnUntraced(function* (error) {
        if (error.reason === "Unreachable") return yield* error;
        return yield* declined(subject, method, error, goOn);
      }),
    ),
  );
}, alone);

/**
 * Whether an invoice pays for a time of something that runs on, which a
 * renewal does, other than the days until a due day that was moved, or what was
 * used. Others that are charged by themselves were written by staff.
 */
const renews = (invoiceId: InvoiceId) =>
  Database.use(({ read }) =>
    read.query.invoiceItems.findFirst({
      columns: { id: true },
      where: { invoiceId, periodStart: { isNotNull: true }, moves: false, kind: { ne: "usage" } },
    }),
  ).pipe(Effect.map(Predicate.isNotUndefined));

/**
 * Whether whoever acts can be the holder of a way to pay. Staff cannot, also where they are in the account of a customer
 * and use its pages, on which what they do looks like what the customer does.
 */
const isHolder = Effect.map(Actor, ({ _tag }) => _tag !== "Admin");

/** Pays with a kept payment method while someone waits for the answer, which is whether it is booked. */
const chargeNow = Effect.fn("Payments.chargeNow")(function* (subject: Subject, id: PayMethodId, started: Started) {
  const method = yield* inquiry(asked(methodOf(subject.customerId, id)));
  return yield* chargeBy(subject, method, started).pipe(
    Effect.tapErrorTag("ModuleError", (error) =>
      isRefusal(error) ? declined(subject, method, error, Effect.void) : Effect.void,
    ),
  );
}, alone);

/** Pays with a payment method that the customer chose, or staff who are there for them. */
export const pay = Effect.fn("Payments.pay")(function* (subject: Subject, id: PayMethodId) {
  yield* allow(subject.customerId);
  const { gateway } = yield* inquiry(asked(methodOf(subject.customerId, id)));
  if (!Array.contains(yield* payingWays, gateway)) return yield* Ledger.refuse("gateway_disabled");
  yield* inquiry(holdTo(subject, gateway));
  // The bank of the holder is told who started the charge.
  return yield* chargeNow(subject, id, (yield* isHolder) ? "customer" : "unscheduled").pipe(
    Effect.mapError((error) =>
      error._tag === "ModuleError" && isRefusal(error) ? new Refused({ rule: "payment_declined" }) : error,
    ),
  );
});

/** Has staff charge a payment method of the customer. */
export const collect = Effect.fn("Payments.collect")(function* (id: PayableId, methodId: PayMethodId) {
  return yield* chargeNow({ customerId: yield* Payables.ownerOf(id), id }, methodId, "unscheduled");
});

/**
 * Whether a payment came through a payment provider that is loaded, and not
 * by a way that staff noted, such as a transfer or a cheque, whose name may
 * look the same.
 */
const providerNamed = Effect.gen(function* () {
  const { gateway: modules } = yield* Registry;
  return (gateway: string): gateway is GatewayName => Schema.is(GatewayName)(gateway) && modules.has(gateway);
});

/** The payments of an invoice through which an amount can go back to where it came from, and how much of it through each. */
export const returnable = Effect.fn("Payments.returnable")(function* (
  invoice: Pick<Ledger.Invoice, "id">,
  amount: Amount.Amount,
) {
  const { read } = yield* Database;
  const shares = yield* read.query.allocations.findMany({
    where: { invoiceId: invoice.id },
    with: { transaction: { with: Ledger.withShares } },
    orderBy: { transactionId: "asc" },
  });
  const payments = Array.filter(
    Array.map(shares, Struct.get("transaction")),
    (payment) => kindOf(payment) === "payment",
  );
  const isModule = yield* providerNamed;
  const able = yield* Effect.filter(payments, ({ gateway }) =>
    isModule(gateway)
      ? Effect.map(Modules.formerGateway(gateway), ({ refund }) => refund !== undefined)
      : Effect.succeed(false),
  );
  const open = Array.map(able, (payment) => ({
    payment: payment.id,
    rest: Amount.sumAll(
      Array.map(
        Array.filter(Ledger.leftOf(payment).parts, ({ invoiceId }) => invoiceId === invoice.id),
        Struct.get("amount"),
      ),
    ),
  }));
  const [, parts] = Array.mapAccum(open, amount, (left, { payment, rest }) => {
    const part = Amount.min(left, rest);
    return [Amount.subtract(left, part), { payment, amount: part }];
  });
  return Array.filter(parts, (part) => part.amount > 0);
});

const refundThroughGateway = Effect.fnUntraced(function* (
  customerId: CustomerId,
  id: TransactionId,
  amount: Amount.Amount,
  terms: Terms,
) {
  const { left, money, payment } = yield* inquiry(
    ofAccount(customerId)(
      Effect.gen(function* () {
        const { read } = yield* Database;
        const { customer } = yield* Account;
        const found = yield* asked(
          read.query.transactions.findFirst({
            where: { id, ...Ledger.byItself },
            with: { ...Ledger.withShares, credit: { columns: { id: true } }, takenIn: true },
          }),
        );
        const sources = yield* Ledger.sourcesOf(found, amount, terms.invoiceId);
        const ids = Array.filter(Array.map(sources, Struct.get("invoiceId")), Predicate.isNotNull);
        const invoices = yield* read.query.invoices.findMany({ where: { id: { in: ids } } });
        const noted = Array.isReadonlyArrayEmpty(found.credit) ? Ledger.leftOf(found).rest : Amount.zero;
        // What nobody holds any more has become credit, which the customer may have spent.
        const there = Amount.sumAll([noted, customer.credit, ...Array.map(invoices, Ledger.heldBy)]);
        if (amount > there) return yield* Ledger.refuse("amount_exceeds_credit");
        // A payment that the processor took in another currency goes back in that one, in the same share.
        const taking = Ledger.takingOf(found, amount);
        const back: Money =
          taking === undefined || found.takenIn === null
            ? yield* accountMoney(amount)
            : { amount: taking.takenAmount, currency: Struct.pick(found.takenIn, ["code", "decimals"]) };
        return { payment: found, left: Ledger.leftOf(found).total, money: back };
      }),
    ),
  );
  const { gateway, reference } = payment;
  if (!(yield* providerNamed)(gateway)) return yield* Ledger.refuse("module_unavailable");
  const opened = yield* Modules.formerGateway(gateway);
  if (opened.refund === undefined) return yield* Ledger.refuse("module_unavailable");
  // What is left tells a second refund of the same amount from a repeated call.
  const events = yield* opened
    .refund(reference, money, `${id}:${left}`)
    .pipe(Modules.logged(gateway, "refund", reference, { customerId, matters: [{ _tag: "Payment", id }] }));
  return yield* bookAll(gateway, events, terms);
});

/** Turns a payment or a part of it into credit, which its invoices give. */
const turnIntoCredit = Effect.fnUntraced(function* (id: TransactionId, amount: Amount.Amount, terms: Terms) {
  const payment = yield* Ledger.movementOf(id);
  const sources = yield* Ledger.sourcesOf(payment, amount, terms.invoiceId);
  const reason = yield* reasonFor(terms);
  const made = yield* Effect.forEach(
    sources,
    Effect.fnUntraced(function* ({ amount: part, invoiceId }) {
      // What no invoice got is credit already, or staff have said that it shall be none.
      if (invoiceId === null) return yield* Ledger.refuse("amount_exceeds_balance");
      const credited = yield* Ledger.refundToCredit(yield* Ledger.invoiceOf(invoiceId), payment, part, reason);
      if (terms.notify) yield* tell("PaymentCredited", { invoiceId, amount: part, ...credited });
      return credited;
    }),
  );
  return notesOf(made);
});

/** The credit notes as people call them. */
const called = Effect.fnUntraced(function* (ids: ReadonlyArray<CorrectionId>) {
  const { read } = yield* Database;
  return yield* read.query.corrections.findMany({
    where: { id: { in: [...ids] } },
    columns: { id: true, number: true },
    orderBy: { id: "asc" },
  });
});

/** Pays back a payment or a part of it. Answers whether that is booked; if not, the processor will tell. */
export const refund = Effect.fn("Payments.refund")(
  function* (id: TransactionId, { amount, way, ...terms }: Refund) {
    const customerId = yield* ownerOf(id);
    if (way._tag === "Gateway") {
      const { corrections, isBooked } = yield* refundThroughGateway(customerId, id, amount, terms);
      return { isBooked, corrections: yield* inquiry(called(corrections)) };
    }
    const made = yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          if (way._tag === "Credit") return yield* turnIntoCredit(id, amount, terms);
          const notes = yield* payBack(id, amount, way.reference, terms);
          return Option.isSome(notes) ? notes.value : yield* Ledger.refuse("transactions_reference_taken");
        }),
      ),
    );
    return { isBooked: true, corrections: yield* inquiry(called(made)) };
  },
  (effect, id) => exclusively(`payment:${id}`)(effect),
);

/** Takes money out of the books that never moved. The invoices that it paid are owed again. */
export const strike = Effect.fn("Payments.strike")(
  function* (id: TransactionId) {
    const customerId = yield* ownerOf(id);
    yield* operation(
      withAccount(customerId)(Effect.flatMap(Ledger.movementOf(id), (payment) => Ledger.strike(payment))),
    );
  },
  (effect, id) => exclusively(`payment:${id}`)(effect),
);

/** The providers that customers can pay through. */
export const available = remembering<ReadonlyArray<GatewayName>>()(
  "available",
  Effect.map(Effect.all([Ways.list, Modules.offeredGateways]), ([all, offered]) =>
    Array.filter(Array.map(all, Struct.get("gateway")), (name) => Array.contains(offered, name)),
  ).pipe(Effect.withSpan("Payments.available")),
);

/** Ways to pay as customers see them, in their order. */
export const seen = (names: ReadonlyArray<GatewayName>) =>
  Effect.map(Effect.all([Ways.list, Registry]), ([all, { gateway: modules }]) =>
    Array.filterMap(all, ({ gateway, name }) => {
      const module = modules.get(gateway);
      return module !== undefined && Array.contains(names, gateway)
        ? Result.succeed({ gateway, name, pay: module.nature.pay } satisfies WayToPay)
        : Result.failVoid;
    }),
  );

/** The ways in which someone can pay for an order that costs so much now. Staff can agree on more than the form offers. */
export const forOrder = Effect.fnUntraced(function* (payer: Ways.Payer, total: Amount.Amount, isAgreed = false) {
  const taking = Ways.taking(yield* Ways.inUse, payer, total);
  return Array.map(
    Array.filter(taking, ({ atOrder }) => atOrder || isAgreed),
    Struct.get("gateway"),
  );
});

/** The processors with which customers can have a payment method kept without paying. */
const keepingWays = remembering<ReadonlyArray<{ readonly name: GatewayName; readonly fromHolder: boolean }>>()(
  "keepingWays",
  Effect.flatMap(available, (names) =>
    Effect.filterMapEffect(names, (name) =>
      Modules.gateway(name).pipe(
        Effect.map((opened) =>
          opened.keep === undefined
            ? Result.failVoid
            : Result.succeed({ name, fromHolder: opened.keepsFromHolder === true }),
        ),
        Effect.orElseSucceed(() => Result.failVoid),
      ),
    ),
  ).pipe(Effect.withSpan("Payments.keepingWays")),
);

export const keepers = Effect.map(keepingWays, Array.map(Struct.get("name")));

/** Those of them with which what is kept is charged by itself. */
export const renewers = Effect.map(Effect.all([keepers, Ways.inUse]), ([names, inUse]) =>
  Array.filter(names, (name) => Array.some(inUse, ({ way }) => way.gateway === name && way.atRenewal)),
);

/**
 * The ways whose kept payment methods their holder can pay with on a page of
 * wsctl. Some processors charge what they keep only without the holder.
 */
export const payingWays = remembering<ReadonlyArray<GatewayName>>()(
  "payingWays",
  Effect.flatMap(available, (names) =>
    Effect.filter(names, (name) =>
      Modules.gateway(name).pipe(
        Effect.map((opened) => opened.charge !== undefined && opened.chargesAbsentOnly !== true),
        Effect.orElseSucceed(() => false),
      ),
    ),
  ).pipe(Effect.withSpan("Payments.payingWays")),
);

/** The ways with which somebody pays for a customer who has sent them a link. */
export const waysForOthers = remembering<ReadonlyArray<GatewayName>>()(
  "waysForOthers",
  Effect.flatMap(available, (names) =>
    Effect.filter(names, (name) =>
      Modules.gateway(name).pipe(
        Effect.map((opened) => opened.paysFromKept !== true),
        Effect.orElseSucceed(() => false),
      ),
    ),
  ).pipe(Effect.withSpan("Payments.waysForOthers")),
);

/** The processors that keep a payment method for the account, whether its holder gives it or somebody for them. */
const keepersOf = Effect.fnUntraced(function* (byHolder: boolean) {
  const { customer } = yield* Account;
  const taking = Array.map(Ways.taking(yield* Ways.inUse, customer, Amount.zero), Struct.get("gateway"));
  const offered = Array.filter(
    yield* keepingWays,
    ({ fromHolder, name }) => Array.contains(taking, name) && (byHolder || !fromHolder),
  );
  return Array.map(offered, Struct.get("name"));
});

/** Those with which the holder has one kept, whoever asks. */
export const keepersOfHolder = keepersOf(true).pipe(Effect.withSpan("Payments.keepersOfHolder"));

/**
 * What someone on a side can do to the kept payment methods of the account.
 * Staff can remove them in any case, and add only those that the holder
 * need not give themselves.
 */
export const keepersFor = Effect.fn("Payments.keepersFor")(function* (side: Side) {
  const { settings } = yield* Office;
  return {
    gateways: yield* keepersOf(yield* isHolder),
    canRemove: side === "staff" || settings.payMethodsRemovable,
  } satisfies Keepers;
});

/**
 * What each form of a provider that wsctl draws on its pages loads from and
 * talks to, as the provider documents it. Stripe's comes with Link, its way to
 * pay with what a customer keeps there.
 */
const elementHosts: Readonly<Record<Element["_tag"], ReadonlyArray<string>>> = {
  Stripe: [
    "https://js.stripe.com",
    "https://*.js.stripe.com",
    "https://api.stripe.com",
    "https://hooks.stripe.com",
    "https://link.com",
    "https://*.link.com",
  ],
};

/** The hosts that the forms of providers on the pages for customers load from and talk to. */
export const formHosts = remembering<ReadonlyArray<string>>()(
  "formHosts",
  Effect.flatMap(available, (names) =>
    Effect.forEach(names, (name) =>
      Modules.gateway(name).pipe(
        Effect.map(({ element }) => (element === undefined ? [] : elementHosts[element])),
        Effect.orElseSucceed(() => []),
      ),
    ),
  ).pipe(Effect.map(Array.flatten), Effect.map(Array.dedupe), Effect.withSpan("Payments.formHosts")),
);

/** From where somebody has a payment method kept, and what they want of it. */
interface Origin {
  /** On whose pages they are, and come back to. */
  readonly side: Side;
  /** With which link, if they need not sign in. */
  readonly link?: Redacted.Redacted;
  readonly wishes?: KeepingWishes;
}

/** Who has a payment method kept, as a processor sees them, and where they come back to. */
const keepingOf = Effect.fnUntraced(function* (gateway: GatewayName, { link, side }: Origin) {
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const { messages } = yield* accountWording;
  return {
    customer: yield* holder,
    onPage: side === "customer",
    currency: currency.code,
    description: messages.invoice.keeping(settings.companyName),
    returnUrl: yield* link === undefined ? keptPage(side, customer.id, gateway) : methodReturnPage(link, gateway),
    cancelUrl: yield* link === undefined ? payMethodsPage(side, customer.id) : methodLinkPage(link),
    notifyUrl: yield* notificationsPage(gateway),
  } satisfies Keeping;
});

/** What is to be known again when someone comes back who has a payment method kept: what the processor holds, and what they want. */
const Held = Schema.Struct({
  held: Schema.NullOr(Schema.String),
  wishes: Schema.NullOr(KeepingWishes),
  /** Who has begun it. Whoever comes back may be anybody. */
  by: ActorKind,
});
/** It is good for an hour, for one customer. */
const Note = Schema.fromJsonString(
  Schema.Struct({
    ...Held.fields,
    gateway: GatewayName,
    customerId: CustomerId,
    until: Schema.DateTimeUtcFromString,
  }),
);

/** Seals what is to be known again, for the browser to bring back. */
const noteOf = Effect.fnUntraced(function* (gateway: GatewayName, customerId: CustomerId, about: typeof Held.Type) {
  const until = DateTime.addDuration(yield* DateTime.now, Duration.hours(1));
  const text = yield* Effect.orDie(Schema.encodeEffect(Note)({ ...about, gateway, customerId, until }));
  return Base64Url.encode(yield* Vault.use((vault) => vault.seal("keeping", Redacted.make(text))));
});

/** What a note holds, if wsctl wrote it for this customer and this processor, and not too long ago. */
const heldIn = Effect.fnUntraced(function* (note: string | null, gateway: GatewayName, customerId: CustomerId) {
  const sealed = Option.flatMap(Option.fromNullOr(note), (text) => Result.getSuccess(Base64Url.decode(text)));
  const nothing: typeof Held.Type = { held: null, wishes: null, by: system };
  if (Option.isNone(sealed)) return nothing;
  const opened = yield* Vault.use((vault) => vault.tryOpen("keeping", sealed.value));
  const now = yield* DateTime.now;
  return pipe(
    Option.flatMap(opened, (text) => Schema.decodeOption(Note)(Redacted.value(text))),
    Option.filter(
      (found) =>
        found.gateway === gateway && found.customerId === customerId && DateTime.isGreaterThan(found.until, now),
    ),
    Option.getOrElse(() => nothing),
  );
});

/**
 * Begins to keep a payment method without a payment: where the customer
 * gives it, on the page or at the processor. Answers also the note that the
 * browser keeps until it comes back.
 */
export const beginKeeping = Effect.fn("Payments.beginKeeping")(function* (
  customerId: CustomerId,
  gateway: GatewayName,
  origin: Origin,
) {
  const { side, wishes = null } = origin;
  yield* allow(customerId);
  const { gateways } = yield* keepersFor(side).pipe(ofAccount(customerId), inquiry);
  const opened = yield* Modules.gateway(gateway);
  if (opened.keep === undefined || !Array.contains(gateways, gateway)) return yield* Ledger.refuse("gateway_disabled");
  // Nobody is sent to a processor with an address that would be refused afterwards.
  const wanted = wishes === null ? null : { ...wishes, address: yield* verifyArea(wishes.address) };
  const keeping = yield* keepingOf(gateway, origin).pipe(ofAccount(customerId), inquiry);
  const { held = null, ...way } = yield* opened
    .keep(keeping)
    .pipe(Modules.logged(gateway, "keep", customerId, { customerId, matters: [] }));
  const begun: KeepingView = way._tag === "Posted" ? yield* forwarded(way, keeping.customer.language) : way;
  return { begun, note: yield* noteOf(gateway, customerId, { held, wishes: wanted, by: yield* Actor }) };
});

/** Writes down who has left a payment method. The processor may have told of it before they came back, but not of whom. */
const attribute = Effect.fnUntraced(function* (
  customerId: CustomerId,
  gateway: GatewayName,
  { token }: Kept,
  userId: UserId,
) {
  const digest = yield* PaymentTokens.digestOf(token);
  const { payMethods } = tables;
  yield* operation(
    Writer.use((writer) =>
      writer
        .update(payMethods)
        .set({ userId })
        .where(
          and(
            eq(payMethods.customerId, customerId),
            eq(payMethods.gateway, gateway),
            eq(payMethods.digest, digest),
            isNull(payMethods.userId),
          ),
        ),
    ),
  );
});

/** A payment method that was just kept, as it is known here. */
const keptAs = Effect.fnUntraced(function* (customerId: CustomerId, gateway: GatewayName, { token }: Kept) {
  const digest = yield* PaymentTokens.digestOf(token);
  const { read } = yield* Database;
  const { payMethods } = tables;
  return yield* inquiry(
    asked(
      first(
        read
          .select()
          .from(payMethods)
          .where(
            and(eq(payMethods.customerId, customerId), eq(payMethods.gateway, gateway), eq(payMethods.digest, digest)),
          ),
      ),
    ),
  );
});

/** Gives it the name, the address and the place that somebody wanted for it. */
const fulfil = Effect.fnUntraced(function* (
  { customerId, expires, id }: Method,
  { address, name, position }: KeepingWishes,
) {
  if (name !== "" || address !== null) yield* edit(customerId, id, { name, address, expires });
  const kept = Array.map(yield* inquiry(keptBy(customerId)), Struct.get("id"));
  const others = Array.filter(kept, (each) => each !== id);
  if (position === null || position >= others.length) return;
  yield* operation(
    withAccount(customerId)(arrange([...Array.take(others, position), id, ...Array.drop(others, position)])),
  );
});

/**
 * Finishes keeping a payment method when someone comes back from the
 * processor, whoever it is: it counts only what the processor says, about what
 * the note of the visit holds, if any. Answers also what was kept for whoever
 * has begun it in this browser and wanted something of it.
 */
export const finishKeeping = Effect.fn("Payments.finishKeeping")(function* (
  customerId: CustomerId,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
  note: string | null,
) {
  yield* allow(customerId);
  const opened = yield* Modules.formerGateway(gateway);
  if (opened.kept === undefined) return { outcome: "pending" as const, methods: [] };
  const customer = yield* holder.pipe(ofAccount(customerId), inquiry);
  const { by, held, wishes } = yield* heldIn(note, gateway, customerId);
  const events = yield* opened
    .kept(customer, parameters, held)
    .pipe(Modules.logged(gateway, "kept", customerId, { customerId, matters: [] }));
  yield* book(gateway, events);
  const added = Array.flatMap(events, (event) => (event._tag === "Kept" ? [event.kept] : []));
  if (by._tag === "User") yield* Effect.forEach(added, (kept) => attribute(customerId, gateway, kept, by.id));
  const wanted = wishes === null ? [] : yield* Effect.forEach(added, (kept) => keptAs(customerId, gateway, kept));
  if (wishes !== null) {
    // It is kept in any case. If the processor does not take the address, the page shows what is missing.
    yield* Effect.forEach(wanted, (method) => fulfil(method, wishes), { discard: true }).pipe(
      Effect.catchTag("ModuleError", () => Effect.void),
      Effect.provideService(Actor, by),
    );
  }
  const outcome: KeptOutcome = Array.isReadonlyArrayEmpty(added) ? "pending" : "kept";
  return { outcome, methods: Array.map(wanted, Struct.get("id")) };
});

const sameAddress = Schema.toEquivalence(Schema.NullOr(Address));

/**
 * Changes a kept payment method of the account. The processor learns first
 * what it needs to know, so that nothing is kept here that it does not know.
 */
export const edit = Effect.fn("Payments.edit")(function* (
  customerId: CustomerId,
  id: PayMethodId,
  change: PayMethodEdit,
) {
  const method = yield* inquiry(asked(methodOf(customerId, id)));
  // A bank account has no end, and a card never loses its end.
  const changed = {
    ...change,
    address: yield* verifyArea(change.address),
    expires: method.expires === null ? null : (change.expires ?? method.expires),
  };
  const told = method.expires === changed.expires && sameAddress(method.address, changed.address);
  const opened = yield* Modules.formerGateway(method.gateway);
  if (!told && opened.change !== undefined) {
    const token = yield* PaymentTokens.open(method.token);
    yield* opened
      .change(token, changed)
      .pipe(Modules.logged(method.gateway, "change", method.label, { customerId: method.customerId, matters: [] }));
  }
  const { payMethods } = tables;
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer
          .update(payMethods)
          .set({ ...changed, endingTold: method.expires === changed.expires && method.endingTold })
          .where(and(eq(payMethods.customerId, customerId), eq(payMethods.id, id)));
        yield* auditAccount({ _tag: "PayMethodChanged", label: method.label });
      }),
    ),
  );
});

/** Puts the payment methods of the account in the order in which they are charged. */
export const arrange = Effect.fn("Payments.arrange")(function* (ids: PayMethodOrder) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payMethods } = tables;
  const kept = yield* keptBy(customer.id);
  const named = yield* Effect.forEach(ids, (id) =>
    asked(Effect.succeed(Option.getOrUndefined(Array.findFirst(kept, (each) => each.id === id)))),
  );
  const arranged = [...named, ...Array.filter(kept, ({ id }) => !Array.contains(ids, id))];
  yield* Effect.forEach(
    arranged,
    ({ id }, position) => writer.update(payMethods).set({ position }).where(eq(payMethods.id, id)),
    { discard: true },
  );
  yield* auditAccount({ _tag: "PayMethodsArranged", methods: Array.map(arranged, Struct.get("label")) });
});

/** Forgets payment methods of the account here, and has their processors forget them too. Answers how many there were. */
const drop = Effect.fnUntraced(function* (which?: SQL) {
  const { payMethods } = tables;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const removed = yield* writer
    .delete(payMethods)
    .where(and(eq(payMethods.customerId, customer.id), which))
    .returning();
  yield* Effect.forEach(
    removed,
    (method) => Effect.andThen(auditAccount({ _tag: "PayMethodRemoved", label: method.label }), Jobs.forget(method)),
    { discard: true },
  );
  return removed.length;
});

/** Forgets one of them. */
export const forget = Effect.fn("Payments.forget")(function* (customerId: CustomerId, id: PayMethodId) {
  const dropped = yield* operation(withAccount(customerId)(drop(eq(tables.payMethods.id, id))));
  return dropped === 0 ? yield* new NotFound() : undefined;
});

/** Forgets all of them. They are those of whoever owns the account, and nobody else pays with them. */
export const forgetAll = Effect.asVoid(drop()).pipe(Effect.withSpan("Payments.forgetAll"));

/** Forgets some of them. */
export const forgetSome = Effect.fn("Payments.forgetSome")((ids: Array.NonEmptyReadonlyArray<PayMethodId>) =>
  drop(inArray(tables.payMethods.id, ids)),
);

/** Has a processor forget a payment method. One that was never set up has nothing to forget. */
export const letGo = Effect.fn("Payments.letGo")(function* (gateway: GatewayName, token: Uint8Array) {
  const opened = yield* Modules.formerGateway(gateway);
  yield* opened.forget?.(yield* PaymentTokens.open(token)) ?? Effect.void;
});

/** Has a customer remove a payment method, if the operator lets them. */
export const forgetOwn = Effect.fn("Payments.forgetOwn")(function* (customerId: CustomerId, id: PayMethodId) {
  const { settings } = yield* office;
  return settings.payMethodsRemovable
    ? yield* forget(customerId, id)
    : yield* Ledger.refuse("pay_method_removal_closed");
});
