/**
 * The books. A transaction brings money to an invoice or takes it back. A
 * credit entry changes the credit of the customer: with an invoice, credit
 * moves between the two, and nothing is gained or lost; without one it is
 * granted or taken away. The database adds the entries up, and does not commit
 * an invoice whose status does not say what it holds.
 *
 * Nothing else writes entries.
 */
import { and, eq } from "drizzle-orm";
import { Array, Context, Effect, Option, pipe, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CreditReason } from "#domain/Credit";
import { Refused, type Rule } from "#domain/Errors";
import type { InvoiceId, TransactionId } from "#domain/Ids";

import { Actor, adminId } from "./Actor.ts";
import { type Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import type { Jobs } from "./Jobs.ts";
import { Account, accountMoney, asked, auditAccount, known, Office } from "./Operation.ts";

export type Invoice = typeof tables.invoices.$inferSelect & {
  readonly items: ReadonlyArray<typeof tables.invoiceItems.$inferSelect>;
};
export type Transaction = typeof tables.transactions.$inferSelect;

/** Gives a customer what a paid invoice was for. */
export class Delivery extends Context.Service<
  Delivery,
  {
    readonly deliver: (
      invoice: Invoice,
    ) => Effect.Effect<void, Failure | Refused, Writer | Database | Office | Actor | Account | Jobs | Delivery>;
  }
>()("wsctl/server/Delivery") {}

export const refuse = (rule: Rule) => Effect.fail(new Refused({ rule }));

/** What an invoice is called before and after it has a number. */
export const nameOf = (invoice: Pick<Invoice, "id" | "number">): string => invoice.number ?? `(${invoice.id})`;

/** What the invoice holds. */
export const heldBy = (invoice: Pick<Invoice, "credit" | "paid">) => Amount.sum(invoice.paid, invoice.credit);

/** What is still to be paid. */
export const balanceOf = (invoice: Pick<Invoice, "credit" | "paid" | "total">) =>
  Amount.subtract(invoice.total, heldBy(invoice));

/** The part of the total that buys credit. */
export const fundsOf = (invoice: Invoice): Amount.Amount =>
  pipe(
    invoice.items,
    Array.filter(({ kind }) => kind === "funds"),
    Array.map(Struct.get("amount")),
    Amount.sumAll,
  );

/** How much of some credit an unpaid invoice can take. Credit does not buy credit. */
export const creditFor = (invoice: Invoice, credit: Amount.Amount): Amount.Amount =>
  fundsOf(invoice) > 0 ? Amount.zero : Amount.min(credit, balanceOf(invoice));

/** An invoice as the log refers to it. */
export const reference = (invoice: Pick<Invoice, "id" | "number">) => ({
  invoiceId: invoice.id,
  invoice: nameOf(invoice),
});

const findInvoice = (id: InvoiceId) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { customer } = yield* Account;
    return yield* writer.query.invoices.findFirst({
      where: { id, customerId: customer.id },
      with: { items: { orderBy: { id: "asc" } } },
    });
  });

/** An invoice of the account with its lines. */
export const invoiceOf = (id: InvoiceId) => asked(findInvoice(id));

/** An invoice as it is after the operation has changed it. */
export const again = ({ id }: Pick<Invoice, "id">) => known(findInvoice(id));

/** The credit of the account now. */
export const creditNow = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { credit } = yield* known(
    writer.query.customers.findFirst({ columns: { credit: true }, where: { id: customer.id } }),
  );
  return credit;
});

/** Moves credit from the customer to an invoice, or back if the amount is negative. */
const move = Effect.fn("Ledger.move")(function* (invoice: Invoice, amount: Amount.Amount, reason: CreditReason) {
  if (amount === 0) return invoice;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer
    .insert(tables.creditEntries)
    .values({ customerId: customer.id, invoiceId: invoice.id, amount: Amount.negate(amount), reason });
  return yield* again(invoice);
});

/** Grants credit that comes from no invoice, or takes it away. */
export const grant = Effect.fn("Ledger.grant")(function* (amount: Amount.Amount, reason: CreditReason) {
  if (amount === 0) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.insert(tables.creditEntries).values({
    customerId: customer.id,
    adminId: Option.getOrNull(adminId(yield* Actor)),
    amount,
    reason,
  });
});

const setStatus = (invoice: Invoice, status: "paid" | "refunded") =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { now } = yield* Office;
    yield* writer
      .update(tables.invoices)
      .set(status === "paid" ? { status, paidAt: now } : { status })
      .where(eq(tables.invoices.id, invoice.id));
    return yield* again(invoice);
  });

/** What an invoice may keep of what it holds. Credit that it sold belongs to the customer. */
const priceOf = (invoice: Invoice): Amount.Amount =>
  invoice.status === "unpaid"
    ? invoice.total
    : invoice.status === "paid"
      ? Amount.subtract(invoice.total, fundsOf(invoice))
      : Amount.zero;

/**
 * Makes an invoice agree with what it holds, after either has changed. An
 * unpaid invoice that holds its total is paid, and what it was for is
 * delivered. What it holds beyond its price becomes credit of the customer:
 * it was overpaid, paid twice, paid after it was cancelled, became cheaper, or
 * sold credit.
 */
export const settle = Effect.fn("Ledger.settle")(function* (
  given: Invoice,
  excess: "InvoiceCancelled" | "InvoiceReduced" | "Overpaid",
) {
  const isPaid = given.status === "unpaid" && heldBy(given) >= given.total;
  const invoice = isPaid ? yield* setStatus(given, "paid") : given;
  const bought = isPaid ? fundsOf(invoice) : Amount.zero;
  const withoutFunds = yield* move(invoice, Amount.negate(bought), {
    _tag: "FundsAdded",
    invoice: nameOf(invoice),
  });
  const surplus = Amount.max(Amount.zero, Amount.subtract(heldBy(withoutFunds), priceOf(withoutFunds)));
  const settled = yield* move(withoutFunds, Amount.negate(surplus), {
    _tag: excess,
    invoice: nameOf(invoice),
  });
  if (!isPaid) return settled;
  const { deliver } = yield* Delivery;
  yield* deliver(settled);
  return yield* again(settled);
});

/** Whether the books have an entry of a gateway already. */
const isKnown = (gateway: string, named: string) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const count = yield* writer.$count(
      tables.transactions,
      and(eq(tables.transactions.gateway, gateway), eq(tables.transactions.reference, named)),
    );
    return count > 0;
  });

export interface Payment {
  readonly gateway: string;
  /** The gateway's name for the payment. One that is known already is not booked again. */
  readonly reference: string;
  readonly amount: Amount.Amount;
  readonly fee?: Amount.Amount | undefined;
  readonly note?: string | undefined;
}

/** Books a payment and settles its invoice. Answers whether the payment was new. */
export const receive = Effect.fn("Ledger.receive")(function* (invoice: Invoice, payment: Payment) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return false;
  const writer = yield* Writer;
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference: payment.reference,
    amount: payment.amount,
    fee: payment.fee ?? Amount.zero,
    note: payment.note ?? "",
  });
  yield* auditAccount({
    _tag: "PaymentReceived",
    ...reference(invoice),
    amount: yield* accountMoney(payment.amount),
    gateway: payment.gateway,
    reference: payment.reference,
  });
  yield* settle(yield* again(invoice), "Overpaid");
  return true;
});

/** Pays an unpaid invoice, or a part of it, from the customer's credit. */
export const useCredit = Effect.fn("Ledger.useCredit")(function* (invoice: Invoice, amount: Amount.Amount) {
  return yield* settle(yield* move(invoice, amount, { _tag: "Applied", invoice: nameOf(invoice) }), "Overpaid");
});

/**
 * Marks a paid invoice of which nothing is left. One that sold nothing but
 * credit holds nothing from the start; it is refunded when its payment is.
 */
const markRefunded = (invoice: Invoice) =>
  invoice.status !== "paid" || heldBy(invoice) > 0 || invoice.total === 0 || (fundsOf(invoice) > 0 && invoice.paid > 0)
    ? Effect.succeed(invoice)
    : setStatus(invoice, "refunded");

/** Turns money that an invoice holds into credit. */
export const refundToCredit = Effect.fn("Ledger.refundToCredit")(function* (
  invoice: Invoice,
  payment: Transaction,
  amount: Amount.Amount,
) {
  if (amount <= 0) return yield* refuse("amount_not_positive");
  if (amount > heldBy(invoice)) return yield* refuse("amount_exceeds_balance");
  yield* markRefunded(
    yield* move(invoice, Amount.negate(amount), { _tag: "PaymentCredited", payment: payment.reference }),
  );
  return yield* auditAccount({
    _tag: "PaymentCredited",
    ...reference(invoice),
    amount: yield* accountMoney(amount),
    reference: payment.reference,
  });
});

/** Turns what an invoice holds for an order into credit, as the order is withdrawn. */
export const giveBack = Effect.fn("Ledger.giveBack")(function* (
  invoice: Invoice,
  amount: Amount.Amount,
  order: string,
) {
  if (amount <= 0) return;
  yield* markRefunded(yield* move(invoice, Amount.negate(amount), { _tag: "OrderWithdrawn", order }));
  yield* auditAccount({ _tag: "OrderCredited", ...reference(invoice), order, amount: yield* accountMoney(amount) });
});

/**
 * Books money that was, or is about to be, paid back through a gateway. The
 * same refund counts once, so that one made here and the notification that
 * follows do not add up.
 *
 * The invoice may hold less than is paid back because the rest became credit.
 * That is taken from the customer. If the customer has spent it and the money
 * is gone, the difference is written off.
 *
 * Answers whether the refund was new.
 */
export const payBack = Effect.fn("Ledger.payBack")(function* (
  invoice: Invoice,
  payment: Transaction,
  amount: Amount.Amount,
  refund: string,
) {
  if (yield* isKnown(payment.gateway, refund)) return false;
  const writer = yield* Writer;
  const short = Amount.max(Amount.zero, Amount.subtract(amount, heldBy(invoice)));
  const missing = Amount.max(Amount.zero, Amount.subtract(short, yield* creditNow));
  yield* grant(missing, { _tag: "WrittenOff", refund });
  const covered = yield* move(invoice, short, { _tag: "RefundTaken", refund });
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference: refund,
    amount: Amount.negate(amount),
    refundOf: payment.id,
  });
  yield* markRefunded(yield* again(covered));
  yield* auditAccount({
    _tag: "PaymentRefunded",
    ...reference(invoice),
    amount: yield* accountMoney(amount),
    reference: payment.reference,
  });
  return true;
});

/** A payment of the account, not a refund, and its invoice. */
export const paymentOf = Effect.fn("Ledger.paymentOf")(function* (id: TransactionId) {
  const writer = yield* Writer;
  const payment = yield* asked(writer.query.transactions.findFirst({ where: { id, refundOf: { isNull: true } } }));
  return { payment, invoice: yield* invoiceOf(payment.invoiceId) };
});
