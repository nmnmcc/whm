/**
 * Paying invoices through payment processors, and paying money back.
 *
 * A processor is asked outside of transactions. What it reports is booked as
 * events, each of which counts once, whether it comes with an answer, in a
 * notification or both.
 */
import { and, eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Redacted, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type NotFound, Refused } from "#domain/Errors";
import type { CorrectionId, CustomerId, InvoiceId, PayMethodId, TransactionId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { inDecimals, type Money } from "#domain/Money";
import type { Checkout, PayMethodView, Refund, Unpaid } from "#domain/Payments";

import { Actor } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import * as Holds from "./Holds.ts";
import { mailCustomer } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Modules from "./Modules.ts";
import type { Event, Kept, Notification, Payable } from "./modules/Gateway.ts";
import { isRefusal, type ModuleError } from "./modules/ModuleError.ts";
import {
  Account,
  accountMoney,
  accountWording,
  asked,
  auditAccount,
  first,
  inquiry,
  ofAccount,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import { invoicePage, returnPage } from "./Site.ts";

/** An invoice and whose it is. One that belongs to someone else is not found. */
export interface Subject {
  readonly customerId: CustomerId;
  readonly id: InvoiceId;
}

/** Amounts in the books have the decimals that the operator chose for the currency. */
const inAccountCurrency = Effect.fnUntraced(function* (money: Money) {
  const { currency } = yield* Account;
  const amount = money.currency.code === currency.code ? inDecimals(money, currency.decimals) : Option.none();
  return Option.isSome(amount) ? amount.value : yield* Ledger.refuse("payment_currency_wrong");
});

/**
 * What the processor kept for itself. That is only told to the staff, so a
 * payment is not refused for a fee in another currency or in fractions that
 * the books do not have.
 */
const feeOf = ({ fee, reference }: Extract<Event, { _tag: "Paid" }>) =>
  fee === null
    ? Effect.undefined
    : inAccountCurrency(fee).pipe(
        Effect.catchTag("Refused", () =>
          Effect.as(Effect.logWarning("The fee of a payment cannot be booked", { reference, fee }), undefined),
        ),
      );

/** Keeps a payment method for later. The first one of a customer is charged by default. */
const keep = Effect.fnUntraced(function* (gateway: GatewayName, { token, label, expires }: Kept) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payMethods } = tables;
  const isFirst = (yield* writer.$count(payMethods, eq(payMethods.customerId, customer.id))) === 0;
  const added = yield* (
    writer
      .insert(payMethods)
      .values({ customerId: customer.id, gateway, token: Redacted.value(token), label, expires, isDefault: isFirst })
      .onConflictDoUpdate({
        target: [payMethods.customerId, payMethods.gateway, payMethods.token],
        set: { label, expires },
      })
      // A row that was there before has been changed by this transaction.
      .returning({ isNew: sql<boolean>`xmax = 0` })
  );
  if (Array.some(added, Struct.get("isNew"))) yield* auditAccount({ _tag: "PayMethodKept", label });
});

/** An invoice for someone who may see those of every customer. */
const subjectOf = (id: InvoiceId) =>
  Database.use(({ read }) =>
    read.query.invoices.findFirst({ where: { id }, columns: { id: true, customerId: true } }),
  ).pipe(asked, inquiry);

const bookPayment = Effect.fnUntraced(function* (gateway: GatewayName, event: Extract<Event, { _tag: "Paid" }>) {
  yield* Ledger.receive(yield* Ledger.invoiceOf(event.invoiceId), {
    gateway,
    reference: event.reference,
    amount: yield* inAccountCurrency(event.amount),
    fee: yield* feeOf(event),
  });
  if (Predicate.isNotNull(event.kept)) yield* keep(gateway, event.kept);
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

/** Tells the customer about money that goes back, with the credit note that it took. */
const tell = Effect.fnUntraced(function* (
  _tag: "PaymentCredited" | "PaymentRefunded",
  { amount, ...returned }: Returned,
) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag, ...returned, amount: yield* accountMoney(amount) });
});

/** Books a refund of the locked account. Answers whether it was new. */
const payBack = Effect.fnUntraced(function* (id: TransactionId, amount: Amount.Amount, refund: string, terms: Terms) {
  const payment = yield* Ledger.movementOf(id);
  const sources = yield* Ledger.sourcesOf(payment, amount, terms.invoiceId);
  const made = yield* Ledger.payBack(payment, sources, refund, yield* reasonFor(terms));
  if (Option.isNone(made)) return false;
  if (terms.notify) yield* Effect.forEach(made.value, (each) => tell("PaymentRefunded", each), { discard: true });
  return true;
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
  const { customerId, id } = yield* inquiry(
    asked(read.query.transactions.findFirst({ where: Ledger.called(gateway, event.payment) })),
  );
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        yield* payBack(id, yield* inAccountCurrency(event.amount), event.reference, terms);
      }),
    ),
  );
});

const bookEvent = Effect.fnUntraced(
  function* (gateway: GatewayName, event: Event, terms: Terms) {
    if (event._tag === "Refunded") return yield* bookRefund(gateway, event, terms);
    const { customerId, id } = yield* subjectOf(event.invoiceId);
    const named = { gateway, reference: event.reference };
    return yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          if (event._tag === "Paid") return yield* bookPayment(gateway, event);
          return event._tag === "Pending" ? yield* Holds.wait(id, named) : yield* Holds.fail(id, named, event.reason);
        }),
      ),
    );
  },
  (effect, name) => Effect.provideService(effect, Actor, { _tag: "Gateway", name }),
);

/** Tells the staff what cannot be booked, because the money has moved all the same. */
const unbooked = (gateway: GatewayName, event: Event) => (error: NotFound | Refused) =>
  Modules.log({
    module: gateway,
    action: "booking",
    request: event.reference,
    response: error._tag === "Refused" ? error.rule : "There is no such invoice or payment.",
    failed: true,
  });

/** Whether money has moved, and will not only do so later. */
const isDone = ({ _tag }: Event) => _tag === "Paid" || _tag === "Refunded";

/** Books what a processor has answered. Answers whether money has moved: if not, it will be told later. */
const book = (gateway: GatewayName, events: ReadonlyArray<Event>, terms: Terms = unasked) =>
  Effect.as(
    Effect.forEach(events, (event) => Effect.tapError(bookEvent(gateway, event, terms), unbooked(gateway, event)), {
      discard: true,
    }),
    Array.some(events, isDone),
  );

/** How often one customer may have processors do something. Whoever tries stolen cards needs many tries. */
const tries = { limit: 30, window: "1 hour" } as const;
const allow = (customerId: CustomerId) => Limits.allow(["pay", customerId], tries);

const unpaidOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const { customer } = yield* Account;
  const { read } = yield* Database;
  const invoice = yield* asked(read.query.invoices.findFirst({ where: { id, customerId: customer.id } }));
  return invoice.status === "unpaid" ? invoice : yield* Ledger.refuse("invoice_not_unpaid");
});

/** An unpaid invoice as a processor sees it. */
const payableOf = Effect.fnUntraced(function* (
  invoice: Effect.Success<ReturnType<typeof unpaidOf>>,
  gateway: GatewayName,
) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { messages } = yield* accountWording;
  const { id } = invoice;
  const number = Ledger.nameOf(invoice);
  return {
    invoiceId: id,
    number,
    amount: yield* accountMoney(Ledger.balanceOf(invoice)),
    description: messages.invoice.payment(number, settings.companyName),
    customer: {
      ...Struct.pick(customer, ["id", "name", "email", "language"]),
      country: customer.address?.country ?? null,
    },
    returnUrl: yield* returnPage(id, gateway),
    cancelUrl: yield* invoicePage(id),
  } satisfies Payable;
});

/** The invoice for which a payment begins. Nobody pays again while another payment for it is under way. */
const beginning = ({ customerId, id }: Subject, gateway: GatewayName) =>
  unpaidOf(id).pipe(
    Effect.tap(Holds.refusePaying),
    Effect.flatMap((invoice) => payableOf(invoice, gateway)),
    ofAccount(customerId),
    inquiry,
  );

/** Begins a payment: where the customer goes to pay, or how they pay by themselves. */
export const checkout = Effect.fn("Payments.checkout")(function* (subject: Subject, gateway: GatewayName) {
  yield* allow(subject.customerId);
  const opened = yield* Modules.gateway(gateway);
  const payable = yield* beginning(subject, gateway);
  const begun = yield* opened.checkout(payable).pipe(Modules.logged(gateway, "checkout", payable.number));
  return (
    begun._tag === "Redirect" ? begun : { ...begun, ...Struct.pick(payable, ["number", "amount"]) }
  ) satisfies Checkout;
});

/**
 * Finishes a payment when someone comes back from the processor, whoever it
 * is: it counts only what the processor says. Answers why the invoice is
 * not paid, if it is not.
 */
export const returned = Effect.fn("Payments.returned")(function* (
  id: InvoiceId,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) {
  const { customerId } = yield* subjectOf(id);
  yield* allow(customerId);
  const opened = yield* Modules.formerGateway(gateway);
  const payable = yield* unpaidOf(id).pipe(
    Effect.flatMap((invoice) => payableOf(invoice, gateway)),
    ofAccount(customerId),
    inquiry,
    Effect.asSome,
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(payable)) return null;
  if (opened.returned === undefined) return "pending";
  const events = yield* opened
    .returned(payable.value, parameters)
    .pipe(Modules.logged(gateway, "return", payable.value.number));
  if (yield* book(gateway, events)) return null;
  const unpaid: Unpaid = Array.some(events, ({ _tag }) => _tag === "Failed") ? "failed" : "pending";
  return unpaid;
});

/** Whether an event could be booked later. A refund may be told before its payment. */
const canFollow = (event: Event, error: NotFound | Refused) => error._tag === "NotFound" && event._tag === "Refunded";

/**
 * Tells the staff that a notification was turned away, which happens if the
 * settings are wrong. Anyone can send one, so that is written once an hour.
 */
const turnedAway = (gateway: GatewayName) =>
  Effect.fnUntraced(function* ({ detail }: ModuleError) {
    if (!(yield* Limits.isFirst(["turned away", gateway], "1 hour"))) return;
    yield* Modules.log({ module: gateway, action: "notification", request: "", response: detail, failed: true });
  });

/**
 * Takes a notification of a processor. It fails if the processor shall send it
 * again. What can never be booked is written into the log for the staff, since
 * sending it again would not help.
 */
export const notified = Effect.fn("Payments.notified")(function* (
  gateway: GatewayName,
  notification: Notification,
  ip: string,
) {
  yield* Limits.allow(["notification", Limits.visitorOf(ip)], { limit: 600, window: "1 minute" });
  const opened = yield* Modules.formerGateway(gateway);
  if (opened.notified === undefined) return yield* Ledger.refuse("gateway_disabled");
  const events = yield* opened.notified(notification).pipe(Effect.tapErrorTag("ModuleError", turnedAway(gateway)));
  const [, waiting] = yield* Effect.partition(events, (event) =>
    Effect.catchIf(bookEvent(gateway, event, unasked), (error) => !canFollow(event, error), unbooked(gateway, event)),
  );
  return Array.isReadonlyArrayNonEmpty(waiting) ? yield* waiting[0] : undefined;
});

/** The payment methods of a customer, beginning with the one that is charged by itself. */
export const methodsOf = Effect.fn("Payments.methodsOf")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.payMethods.findMany({
    where: { customerId },
    columns: { id: true, gateway: true, label: true, expires: true },
    orderBy: { isDefault: "desc", id: "desc" },
  });
  // If the customer has removed the one they chose, the latest takes its place.
  return Array.map(found, (method, index): PayMethodView => ({ ...method, isDefault: index === 0 }));
});

/** The payment methods of the account. */
export const methods = Effect.flatMap(Account, ({ customer }) => methodsOf(customer.id));

type Method = typeof tables.payMethods.$inferSelect;

const methodOf = (customerId: CustomerId, id?: PayMethodId) =>
  Database.use(({ read }) =>
    read.query.payMethods.findFirst({
      where: { customerId, id: given(id) },
      orderBy: { isDefault: "desc", id: "desc" },
    }),
  );

/** Charges a payment method for an invoice. Answers whether the payment is booked already. */
const chargeBy = Effect.fnUntraced(function* (subject: Subject, { gateway, token }: Method) {
  const opened = yield* Modules.gateway(gateway);
  if (opened.charge === undefined) return yield* Ledger.refuse("gateway_disabled");
  const payable = yield* beginning(subject, gateway);
  const events = yield* opened
    .charge(payable, Redacted.make(token))
    .pipe(Modules.logged(gateway, "charge", payable.number));
  return yield* book(gateway, events);
});

/** Nobody pays an invoice twice at the same time. */
const alone = <A, E, R>(effect: Effect.Effect<A, E, R>, { id }: Subject) => exclusively(`invoice:${id}`)(effect);

/** Writes into the log that a charge was declined, and does what follows from it. */
const declined = <E, R>(
  { customerId, id }: Subject,
  { gateway }: Method,
  { detail: reason }: ModuleError,
  then: Effect.Effect<void, E, R>,
) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        yield* auditAccount({
          _tag: "ChargeFailed",
          ...Ledger.reference(yield* Ledger.invoiceOf(id)),
          gateway,
          reason,
        });
        yield* then;
      }),
    ),
  );

/**
 * Pays an invoice with the payment method that the customer left for that.
 * Nothing happens if there is none: then the customer pays by hand. One that
 * was declined is told to the customer, and one that nobody answered is tried
 * again.
 */
export const charge = Effect.fn("Payments.charge")(function* (subject: Subject) {
  const { customerId, id: invoiceId } = subject;
  const method = yield* inquiry(methodOf(customerId));
  if (method === undefined) return;
  yield* chargeBy(subject, method).pipe(
    Effect.catchTag(
      "ModuleError",
      Effect.fnUntraced(function* (error) {
        if (error.reason === "Unreachable") return yield* error;
        return yield* declined(subject, method, error, mailCustomer(customerId, { _tag: "PaymentFailed", invoiceId }));
      }),
    ),
  );
}, alone);

/** Pays an invoice with a kept payment method while someone waits for the answer, which is whether it is booked. */
const chargeNow = Effect.fn("Payments.chargeNow")(function* (subject: Subject, id: PayMethodId) {
  const method = yield* inquiry(asked(methodOf(subject.customerId, id)));
  return yield* chargeBy(subject, method).pipe(
    Effect.tapErrorTag("ModuleError", (error) =>
      isRefusal(error) ? declined(subject, method, error, Effect.void) : Effect.void,
    ),
  );
}, alone);

/** Has a customer pay with a payment method that they chose. */
export const pay = Effect.fn("Payments.pay")(function* (subject: Subject, id: PayMethodId) {
  yield* allow(subject.customerId);
  return yield* chargeNow(subject, id).pipe(
    Effect.mapError((error) =>
      error._tag === "ModuleError" && isRefusal(error) ? new Refused({ rule: "payment_declined" }) : error,
    ),
  );
});

/** Has staff charge a payment method of the customer. */
export const collect = Effect.fn("Payments.collect")(function* (id: InvoiceId, methodId: PayMethodId) {
  return yield* chargeNow(yield* subjectOf(id), methodId);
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
            where: { id, refundOf: { isNull: true }, strikeOf: { isNull: true } },
            with: { ...Ledger.withShares, credit: { columns: { id: true } } },
          }),
        );
        const sources = yield* Ledger.sourcesOf(found, amount, terms.invoiceId);
        const ids = Array.filter(Array.map(sources, Struct.get("invoiceId")), Predicate.isNotNull);
        const invoices = yield* read.query.invoices.findMany({ where: { id: { in: ids } } });
        const noted = Array.isReadonlyArrayEmpty(found.credit) ? Ledger.leftOf(found).rest : Amount.zero;
        // What nobody holds any more has become credit, which the customer may have spent.
        const there = Amount.sumAll([noted, customer.credit, ...Array.map(invoices, Ledger.heldBy)]);
        if (amount > there) return yield* Ledger.refuse("amount_exceeds_credit");
        return { payment: found, left: Ledger.leftOf(found).total, money: yield* accountMoney(amount) };
      }),
    ),
  );
  const { gateway, reference } = payment;
  if (!Schema.is(GatewayName)(gateway)) return yield* Ledger.refuse("module_unavailable");
  const opened = yield* Modules.formerGateway(gateway);
  if (opened.refund === undefined) return yield* Ledger.refuse("module_unavailable");
  // What is left tells a second refund of the same amount from a repeated call.
  const events = yield* opened
    .refund(reference, money, `${id}:${left}`)
    .pipe(Modules.logged(gateway, "refund", reference));
  return yield* book(gateway, events, terms);
});

/** Turns a payment or a part of it into credit, which its invoices give. */
const turnIntoCredit = Effect.fnUntraced(function* (id: TransactionId, amount: Amount.Amount, terms: Terms) {
  const payment = yield* Ledger.movementOf(id);
  const sources = yield* Ledger.sourcesOf(payment, amount, terms.invoiceId);
  const reason = yield* reasonFor(terms);
  yield* Effect.forEach(
    sources,
    Effect.fnUntraced(function* ({ amount: part, invoiceId }) {
      // What no invoice got is credit already, or staff have said that it shall be none.
      if (invoiceId === null) return yield* Ledger.refuse("amount_exceeds_balance");
      const made = yield* Ledger.refundToCredit(yield* Ledger.invoiceOf(invoiceId), payment, part, reason);
      return terms.notify ? yield* tell("PaymentCredited", { invoiceId, amount: part, ...made }) : undefined;
    }),
    { discard: true },
  );
});

/** Pays back a payment or a part of it. Answers whether that is booked; if not, the processor will tell. */
export const refund = Effect.fn("Payments.refund")(
  function* (id: TransactionId, { amount, way, ...terms }: Refund) {
    const customerId = yield* ownerOf(id);
    if (way._tag === "Gateway") return yield* refundThroughGateway(customerId, id, amount, terms);
    yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          if (way._tag === "Credit") return yield* turnIntoCredit(id, amount, terms);
          const isNew = yield* payBack(id, amount, way.reference, terms);
          return isNew ? undefined : yield* Ledger.refuse("transactions_reference_taken");
        }),
      ),
    );
    return true;
  },
  (effect, id) => exclusively(`payment:${id}`)(effect),
);

/** Takes money out of the books that never moved. The invoices that it paid are owed again. */
export const strike = Effect.fn("Payments.strike")(
  function* (id: TransactionId) {
    const customerId = yield* ownerOf(id);
    yield* operation(withAccount(customerId)(Effect.flatMap(Ledger.movementOf(id), Ledger.strike)));
  },
  (effect, id) => exclusively(`payment:${id}`)(effect),
);

/** The processors that customers can pay with. */
export const available = remembering<ReadonlyArray<GatewayName>>()(
  "available",
  Effect.filter(GatewayName.literals, (name) =>
    Effect.map(Modules.settingsOf(`gateway:${name}`), Option.exists(Struct.get("enabled"))),
  ).pipe(Effect.withSpan("Payments.available")),
);

/** Makes a kept payment method the one that is charged. */
export const prefer = Effect.fn("Payments.prefer")(function* (id: PayMethodId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payMethods } = tables;
  const own = eq(payMethods.customerId, customer.id);
  yield* writer.update(payMethods).set({ isDefault: false }).where(own);
  const { label } = yield* asked(
    first(
      writer
        .update(payMethods)
        .set({ isDefault: true })
        .where(and(own, eq(payMethods.id, id)))
        .returning({ label: payMethods.label }),
    ),
  );
  yield* auditAccount({ _tag: "PayMethodPreferred", label });
});

/** Forgets a payment method here and, if that can be reached, at its processor. */
export const forget = Effect.fn("Payments.forget")(function* (customerId: CustomerId, id: PayMethodId) {
  const { payMethods } = tables;
  const { gateway, token } = yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const removed = yield* asked(
          first(
            writer
              .delete(payMethods)
              .where(and(eq(payMethods.customerId, customerId), eq(payMethods.id, id)))
              .returning(),
          ),
        );
        yield* auditAccount({ _tag: "PayMethodRemoved", label: removed.label });
        return removed;
      }),
    ),
  );
  yield* Modules.formerGateway(gateway).pipe(
    Effect.flatMap((opened) => opened.forget?.(Redacted.make(token)) ?? Effect.void),
    Effect.catchTag(["ModuleError", "Refused"], (error) =>
      Effect.logWarning("A payment method was not forgotten", error),
    ),
  );
});
