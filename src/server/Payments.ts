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
import type { CustomerId, InvoiceId, PayMethodId, TransactionId } from "#domain/Ids";
import { GatewayName, gateways } from "#domain/Modules";
import { inDecimals, type Money } from "#domain/Money";
import { Line } from "#domain/Text";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import type { Event, Kept, Notification, Payable } from "./modules/Gateway.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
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

const bookPayment = Effect.fnUntraced(function* (gateway: GatewayName, event: Extract<Event, { _tag: "Paid" }>) {
  const { read } = yield* Database;
  const { customerId } = yield* inquiry(
    asked(read.query.invoices.findFirst({ where: { id: event.invoiceId }, columns: { customerId: true } })),
  );
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        yield* Ledger.receive(yield* Ledger.invoiceOf(event.invoiceId), {
          gateway,
          reference: event.reference,
          amount: yield* inAccountCurrency(event.amount),
          fee: yield* feeOf(event),
        });
        if (Predicate.isNotNull(event.kept)) yield* keep(gateway, event.kept);
      }),
    ),
  );
});

const bookRefund = Effect.fnUntraced(function* (gateway: GatewayName, event: Extract<Event, { _tag: "Refunded" }>) {
  const { read } = yield* Database;
  const { id, invoice } = yield* inquiry(
    asked(
      read.query.transactions.findFirst({
        where: { gateway, reference: event.payment },
        with: { invoice: { columns: { customerId: true } } },
      }),
    ),
  );
  yield* operation(
    withAccount(invoice.customerId)(
      Effect.gen(function* () {
        const found = yield* Ledger.paymentOf(id);
        yield* Ledger.payBack(found.invoice, found.payment, yield* inAccountCurrency(event.amount), event.reference);
      }),
    ),
  );
});

const book = (gateway: GatewayName, events: ReadonlyArray<Event>) =>
  Effect.forEach(
    events,
    Effect.fnUntraced(function* (event) {
      return event._tag === "Paid" ? yield* bookPayment(gateway, event) : yield* bookRefund(gateway, event);
    }),
    { discard: true },
  ).pipe(Effect.provideService(Actor, { _tag: "Gateway", name: gateway }));

/** An unpaid invoice as a processor sees it. */
const payableOf = Effect.fnUntraced(function* (id: InvoiceId, gateway: GatewayName) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { messages } = yield* accountWording;
  const { read } = yield* Database;
  const invoice = yield* asked(read.query.invoices.findFirst({ where: { id, customerId: customer.id } }));
  if (invoice.status !== "unpaid") return yield* Ledger.refuse("invoice_not_unpaid");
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

/** Begins a payment: where the customer goes to pay, or how they pay by themselves. */
export const checkout = Effect.fn("Payments.checkout")(function* ({ customerId, id }: Subject, gateway: GatewayName) {
  const opened = yield* Modules.gateway(gateway);
  const payable = yield* inquiry(ofAccount(customerId)(payableOf(id, gateway)));
  return yield* opened.checkout(payable).pipe(Modules.logged(gateway, "checkout", payable.number));
});

/** Finishes a payment when the customer comes back from the processor. It may be paid already, or not yet. */
export const returned = Effect.fn("Payments.returned")(function* (
  { customerId, id }: Subject,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) {
  const opened = yield* Modules.gateway(gateway);
  if (opened.returned === undefined) return;
  const payable = yield* inquiry(ofAccount(customerId)(payableOf(id, gateway))).pipe(
    Effect.asSome,
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(payable)) return;
  const events = yield* opened
    .returned(payable.value, parameters)
    .pipe(Modules.logged(gateway, "return", payable.value.number));
  yield* book(gateway, events);
});

/** Takes a notification of a processor. An error makes the processor send it again later. */
export const notified = Effect.fn("Payments.notified")(function* (gateway: GatewayName, notification: Notification) {
  const opened = yield* Modules.gateway(gateway);
  if (opened.notified === undefined) return yield* Ledger.refuse("gateway_disabled");
  return yield* book(gateway, yield* opened.notified(notification));
});

const defaultMethod = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  return yield* read.query.payMethods.findFirst({ where: { customerId }, orderBy: { isDefault: "desc", id: "desc" } });
});

/** Tells the customer that a charge was declined. One that nobody answered is tried again instead. */
const declined = Effect.fnUntraced(function* ({ customerId, id }: Subject, gateway: GatewayName, error: ModuleError) {
  if (error.reason === "Unreachable") return yield* error;
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const reference = Ledger.reference(yield* Ledger.invoiceOf(id));
        yield* auditAccount({ _tag: "ChargeFailed", ...reference, gateway, reason: error.detail });
        yield* mailCustomer(customerId, { _tag: "PaymentFailed", invoiceId: id });
      }),
    ),
  );
  return [];
});

/**
 * Pays an invoice with the payment method that the customer left for that.
 * Nothing happens if there is none, or if its processor is not in use any
 * more: then the customer pays by hand.
 */
export const charge = Effect.fn("Payments.charge")(
  function* ({ customerId, id }: Subject) {
    const method = yield* inquiry(defaultMethod(customerId));
    if (method === undefined || !Schema.is(GatewayName)(method.gateway)) return;
    const { gateway, token } = method;
    const opened = yield* Modules.gateway(gateway);
    if (opened.charge === undefined) return;
    const payable = yield* inquiry(ofAccount(customerId)(payableOf(id, gateway)));
    const events = yield* opened.charge(payable, Redacted.make(token)).pipe(
      Modules.logged(gateway, "charge", payable.number),
      Effect.catchTag("ModuleError", (error) => declined({ customerId, id }, gateway, error)),
    );
    yield* book(gateway, events);
  },
  (effect, { id }) => exclusively(`invoice:${id}`)(effect),
);

/** How money goes back to a customer. */
export const Way = Schema.TaggedUnion({
  /** It becomes credit. */
  Credit: {},
  /** The processor of the payment pays it back. */
  Gateway: {},
  /** Staff have paid it back by themselves, under this reference. */
  External: { reference: Line },
});
export type Way = typeof Way.Type;

/** What is left of a payment after its refunds. */
const refundable = Effect.fnUntraced(function* ({ id, amount }: Ledger.Transaction) {
  const { read } = yield* Database;
  const refunds = yield* read.query.transactions.findMany({ where: { refundOf: id }, columns: { amount: true } });
  return Amount.sum(amount, Amount.sumAll(Array.map(refunds, Struct.get("amount"))));
});

const refundThroughGateway = Effect.fnUntraced(function* (
  customerId: CustomerId,
  id: TransactionId,
  amount: Amount.Amount,
) {
  const { money, payment, rest } = yield* inquiry(
    ofAccount(customerId)(
      Effect.gen(function* () {
        const { read } = yield* Database;
        const found = yield* asked(
          read.query.transactions.findFirst({ where: { id, refundOf: { isNull: true }, invoice: { customerId } } }),
        );
        return { payment: found, rest: yield* refundable(found), money: yield* accountMoney(amount) };
      }),
    ),
  );
  if (amount <= 0) return yield* Ledger.refuse("amount_not_positive");
  if (amount > rest) return yield* Ledger.refuse("transactions_refund_limit");
  const { gateway, reference } = payment;
  if (!Schema.is(GatewayName)(gateway)) return yield* Ledger.refuse("module_unavailable");
  const opened = yield* Modules.gateway(gateway);
  if (opened.refund === undefined) return yield* Ledger.refuse("module_unavailable");
  // What is left tells a second refund of the same amount from a repeated call.
  const events = yield* opened
    .refund(reference, money, `${id}:${rest}`)
    .pipe(Modules.logged(gateway, "refund", reference));
  yield* book(gateway, events);
  return events.length > 0;
});

/** Pays back a payment or a part of it. Answers whether that is done; if not, the processor will tell. */
export const refund = Effect.fn("Payments.refund")(
  function* (customerId: CustomerId, id: TransactionId, amount: Amount.Amount, way: Way) {
    if (way._tag === "Gateway") return yield* refundThroughGateway(customerId, id, amount);
    yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          const { invoice, payment } = yield* Ledger.paymentOf(id);
          if (way._tag === "Credit") yield* Ledger.refundToCredit(invoice, payment, amount);
          else yield* Ledger.payBack(invoice, payment, amount, way.reference);
        }),
      ),
    );
    return true;
  },
  (effect, _, id) => exclusively(`payment:${id}`)(effect),
);

/** The processors that a customer can pay with. */
export const available = Effect.fn("Payments.available")(function* () {
  const found = yield* Effect.forEach(GatewayName.literals, (name) =>
    Effect.map(Modules.settingsOf(`gateway:${name}`), (settings) => ({
      name,
      label: gateways[name].label,
      isEnabled: Option.exists(settings, Struct.get("enabled")),
    })),
  );
  return Array.filter(found, Struct.get("isEnabled"));
});

/** Makes a kept payment method the one that is charged. */
export const prefer = Effect.fn("Payments.prefer")(function* (id: PayMethodId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payMethods } = tables;
  const own = eq(payMethods.customerId, customer.id);
  yield* writer.update(payMethods).set({ isDefault: false }).where(own);
  yield* asked(
    first(
      writer
        .update(payMethods)
        .set({ isDefault: true })
        .where(and(own, eq(payMethods.id, id)))
        .returning({ id: payMethods.id }),
    ),
  );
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
  if (!Schema.is(GatewayName)(gateway)) return;
  yield* Modules.gateway(gateway).pipe(
    Effect.flatMap((opened) => opened.forget?.(Redacted.make(token)) ?? Effect.void),
    Effect.catchTag(["ModuleError", "Refused"], (error) =>
      Effect.logWarning("A payment method was not forgotten", error),
    ),
  );
});
