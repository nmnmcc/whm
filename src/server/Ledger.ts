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
import * as Currency from "#domain/Currency";
import { Refused, type Rule } from "#domain/Errors";
import type { InvoiceId, TransactionId } from "#domain/Ids";

import { Actor, adminId } from "./Actor.ts";
import { type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import type { Jobs } from "./Jobs.ts";
import { Account, auditAccount, found, Office } from "./Operation.ts";
import { texts } from "./texts.ts";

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
    ) => Effect.Effect<void, Failure | Refused, Writer | Office | Actor | Account | Jobs | Delivery>;
  }
>()("whm/server/Delivery") {}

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

/** The texts in the language of the account. */
export const accountTexts = Effect.map(Account, ({ customer }) => texts[customer.language]);

/** An amount as the log writes it. */
export const inWords = (amount: Amount.Amount) =>
  Effect.map(Account, ({ currency }) => `${Currency.format(currency, amount)} ${currency.code}`);

/** An invoice of the account with its lines. */
export const invoiceOf = Effect.fn("Ledger.invoiceOf")(function* (id: InvoiceId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  return yield* found(
    writer.query.invoices.findFirst({
      where: { id, customerId: customer.id },
      with: { items: { orderBy: { id: "asc" } } },
    }),
  );
});

/** An invoice that the operation itself has just written. */
const again = (invoice: Invoice) => Effect.catchTag(invoiceOf(invoice.id), "NotFound", Effect.die);

/** The credit of the account now. */
export const creditNow = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const rows = yield* writer
    .select({ credit: tables.customers.credit })
    .from(tables.customers)
    .where(eq(tables.customers.id, customer.id));
  return Option.match(Array.head(rows), { onNone: () => Amount.zero, onSome: Struct.get("credit") });
});

/** Moves credit from the customer to an invoice, or back if the amount is negative. */
const move = Effect.fn("Ledger.move")(function* (invoice: Invoice, amount: Amount.Amount, description: string) {
  if (amount === 0) return invoice;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer
    .insert(tables.creditEntries)
    .values({ customerId: customer.id, invoiceId: invoice.id, amount: Amount.negate(amount), description });
  return yield* again(invoice);
});

/** Grants credit that comes from no invoice, or takes it away. */
export const grant = Effect.fn("Ledger.grant")(function* (amount: Amount.Amount, description: string) {
  if (amount === 0) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.insert(tables.creditEntries).values({
    customerId: customer.id,
    adminId: Option.getOrNull(adminId(yield* Actor)),
    amount,
    description,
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
export const settle = Effect.fn("Ledger.settle")(function* (given: Invoice, excess: (invoice: string) => string) {
  const words = yield* accountTexts;
  const isPaid = given.status === "unpaid" && heldBy(given) >= given.total;
  const invoice = isPaid ? yield* setStatus(given, "paid") : given;
  const bought = isPaid ? fundsOf(invoice) : Amount.zero;
  const withoutFunds = yield* move(invoice, Amount.negate(bought), words.fundsAdded(nameOf(invoice)));
  const surplus = Amount.max(Amount.zero, Amount.subtract(heldBy(withoutFunds), priceOf(withoutFunds)));
  const settled = yield* move(withoutFunds, Amount.negate(surplus), excess(nameOf(invoice)));
  if (!isPaid) return settled;
  const { deliver } = yield* Delivery;
  yield* deliver(settled);
  return yield* again(settled);
});

/** Whether the books have an entry of a gateway already. */
const isKnown = (gateway: string, reference: string) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const count = yield* writer.$count(
      tables.transactions,
      and(eq(tables.transactions.gateway, gateway), eq(tables.transactions.reference, reference)),
    );
    return count > 0;
  });

export interface Payment {
  readonly gateway: string;
  /** The gateway's name for the payment. One that is known already is not booked again. */
  readonly reference: string;
  readonly amount: Amount.Amount;
  readonly fee?: Amount.Amount | undefined;
  readonly description?: string | undefined;
}

/** Books a payment and settles its invoice. Answers whether the payment was new. */
export const receive = Effect.fn("Ledger.receive")(function* (invoice: Invoice, payment: Payment) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return false;
  const writer = yield* Writer;
  const words = yield* accountTexts;
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference: payment.reference,
    amount: payment.amount,
    fee: payment.fee ?? Amount.zero,
    description: payment.description ?? "",
  });
  yield* auditAccount(
    `Received ${yield* inWords(payment.amount)} via ${payment.gateway} (${payment.reference}) for invoice ${nameOf(invoice)}`,
  );
  yield* settle(yield* again(invoice), words.overpaid);
  return true;
});

/** Pays an unpaid invoice, or a part of it, from the customer's credit. */
export const useCredit = Effect.fn("Ledger.useCredit")(function* (invoice: Invoice, amount: Amount.Amount) {
  const words = yield* accountTexts;
  return yield* settle(yield* move(invoice, amount, words.creditApplied(nameOf(invoice))), words.overpaid);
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
  const words = yield* accountTexts;
  yield* markRefunded(yield* move(invoice, Amount.negate(amount), words.refundedToCredit(payment.reference)));
  return yield* auditAccount(`Refunded ${yield* inWords(amount)} of payment ${payment.reference} to credit`);
});

/**
 * Books money that was, or is about to be, paid back through a gateway. The
 * same refund counts once, so that one made here and the notification that
 * follows do not add up.
 *
 * The invoice may hold less than is paid back because the rest became credit.
 * That is taken from the customer. If the customer has spent it and the money
 * is gone, the difference is written off.
 */
export const payBack = Effect.fn("Ledger.payBack")(function* (
  invoice: Invoice,
  payment: Transaction,
  amount: Amount.Amount,
  reference: string,
) {
  if (yield* isKnown(payment.gateway, reference)) return;
  const writer = yield* Writer;
  const words = yield* accountTexts;
  const short = Amount.max(Amount.zero, Amount.subtract(amount, heldBy(invoice)));
  const missing = Amount.max(Amount.zero, Amount.subtract(short, yield* creditNow));
  yield* grant(missing, words.writtenOff(reference));
  const covered = yield* move(invoice, short, words.takenBack(reference));
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference,
    amount: Amount.negate(amount),
    refundOf: payment.id,
    description: words.refundOf(payment.reference),
  });
  yield* markRefunded(yield* again(covered));
  yield* auditAccount(`Refunded ${yield* inWords(amount)} of payment ${payment.reference}`);
});

/** A payment of the account, not a refund, and its invoice. */
export const paymentOf = Effect.fn("Ledger.paymentOf")(function* (id: TransactionId) {
  const writer = yield* Writer;
  const payment = yield* found(writer.query.transactions.findFirst({ where: { id, refundOf: { isNull: true } } }));
  return { payment, invoice: yield* invoiceOf(payment.invoiceId) };
});
