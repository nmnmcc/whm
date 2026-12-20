/**
 * The books. A transaction brings money to an invoice or takes it back. A
 * credit entry changes the credit of the customer: with an invoice, credit
 * moves between the two, and nothing is gained or lost; without one it is
 * granted or taken away. The database adds the entries up, and does not commit
 * an invoice whose status does not say what it holds. A paid invoice holds
 * what there is to pay for it, so money goes back with a credit note.
 *
 * Nothing else writes entries.
 */
import { and, eq } from "drizzle-orm";
import { Array, Context, Effect, Option, pipe, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type CalendarDate, max } from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import type { CreditReason } from "#domain/Credit";
import { Refused, type Rule } from "#domain/Errors";
import type { InvoiceId, TransactionId } from "#domain/Ids";

import { Actor, adminId } from "./Actor.ts";
import * as Corrections from "./Corrections.ts";
import { type Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Issuing from "./Issuing.ts";
import type { Jobs } from "./Jobs.ts";
import { Account, accountMoney, asked, auditAccount, known, Office } from "./Operation.ts";

export type Invoice = typeof tables.invoices.$inferSelect & {
  readonly items: ReadonlyArray<typeof tables.invoiceItems.$inferSelect>;
  readonly corrections: ReadonlyArray<typeof tables.corrections.$inferSelect>;
};
export type Transaction = typeof tables.transactions.$inferSelect;

type Delivering = (
  invoice: Invoice,
) => Effect.Effect<void, Failure | Refused, Writer | Database | Office | Actor | Account | Jobs | Delivery>;

/** What a payment changes besides the books. */
// oxlint-disable-next-line effecttsgo/leaking-requirements -- It takes part in the operation that books the payment.
export class Delivery extends Context.Service<
  Delivery,
  {
    /** Gives a customer what a paid invoice was for. One that is paid for the second time gives nothing twice. */
    readonly deliver: Delivering;
    /** Makes the time that an invoice was for due again, as its payment turned out to be none. */
    readonly retract: Delivering;
  }
>()("whm/server/Delivery") {}

export const refuse = (rule: Rule) => Effect.fail(new Refused({ rule }));

/** What an invoice is called before and after it has a number. */
export const nameOf = (invoice: Pick<Invoice, "id" | "number">): string => invoice.number ?? `(${invoice.id})`;

/** What the invoice holds. */
export const heldBy = (invoice: Pick<Invoice, "credit" | "paid">) => Amount.sum(invoice.paid, invoice.credit);

/** What is still to be paid. */
export const balanceOf = (invoice: Pick<Invoice, "credit" | "paid" | "payable">) =>
  Amount.subtract(invoice.payable, heldBy(invoice));

/** The part of what there is to pay that buys credit. */
export const fundsOf = (invoice: Invoice): Amount.Amount =>
  pipe(
    invoice.items,
    Array.filter(({ kind }) => kind === "funds"),
    Array.map(restOf),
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
      with: { items: { orderBy: { id: "asc" } }, corrections: { orderBy: { id: "asc" } } },
    });
  });

/** An invoice of the account with its lines and corrections. */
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

const pay = (invoice: Invoice) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { now } = yield* Office;
    yield* writer
      .update(tables.invoices)
      .set({ status: "paid", paidAt: invoice.paidAt ?? now, hold: null })
      .where(eq(tables.invoices.id, invoice.id));
    return yield* again(invoice);
  });

/** What an invoice may keep of what it holds. Credit that it sold belongs to the customer. */
const priceOf = (invoice: Invoice): Amount.Amount =>
  invoice.status === "unpaid"
    ? invoice.payable
    : invoice.status === "paid"
      ? Amount.subtract(invoice.payable, fundsOf(invoice))
      : Amount.zero;

/** Makes a proforma that is paid an invoice of the day of its payment. */
const finalised = Effect.fnUntraced(function* (invoice: Invoice) {
  if (invoice.isFinal) return invoice;
  const number = yield* Issuing.issue(invoice);
  yield* auditAccount({ _tag: "InvoiceIssued", invoiceId: invoice.id, invoice: number });
  return yield* again(invoice);
});

/**
 * Makes an invoice agree with what it holds, after either has changed. An
 * unpaid invoice that holds what there is to pay is paid, and what it was for
 * is delivered. What it holds beyond its price becomes credit of the
 * customer: it was overpaid, paid twice, paid after it was cancelled, became
 * cheaper, or sold credit.
 */
export const settle = Effect.fn("Ledger.settle")(function* (
  given: Invoice,
  excess: "InvoiceCancelled" | "InvoiceReduced" | "Overpaid",
) {
  const isPaid = given.status === "unpaid" && balanceOf(given) <= 0;
  const invoice = isPaid ? yield* pay(yield* finalised(given)) : given;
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

/** Lets an invoice be paid until another day. All that was done about it being unpaid begins anew. */
export const extend = Effect.fn("Ledger.extend")(function* (invoice: Invoice, due: CalendarDate) {
  const writer = yield* Writer;
  yield* writer
    .update(tables.invoices)
    .set({ status: "unpaid", dueOn: due, remindersSent: 0, chargesTried: 0 })
    .where(eq(tables.invoices.id, invoice.id));
  return yield* again(invoice);
});

/** Has a paid invoice paid again, or the rest of it, until a day. */
export const reopen = Effect.fn("Ledger.reopen")(function* (invoice: Invoice, due: CalendarDate) {
  yield* auditAccount({ _tag: "InvoiceReopened", ...reference(invoice) });
  return yield* extend(invoice, due);
});

/** Whether the books have an entry of a gateway already. */
export const isKnown = (gateway: string, named: string) =>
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

/** Whether it is the payment that the invoice waits for. Staff who wait for one do not know its name. */
const isAwaited = ({ hold }: Invoice, payment: Payment) =>
  hold?._tag === "Payment" &&
  (hold.reference === null || (hold.gateway === payment.gateway && hold.reference === payment.reference));

/** Books a payment and settles its invoice. Answers whether the payment was new. */
export const receive = Effect.fn("Ledger.receive")(function* (invoice: Invoice, payment: Payment) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return false;
  const writer = yield* Writer;
  if (isAwaited(invoice, payment)) {
    yield* writer.update(tables.invoices).set({ hold: null }).where(eq(tables.invoices.id, invoice.id));
  }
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
 * Turns money that an invoice holds into credit. What was paid for is taken
 * back with a credit note, with which this answers.
 */
export const refundToCredit = Effect.fn("Ledger.refundToCredit")(function* (
  invoice: Invoice,
  payment: Transaction,
  amount: Amount.Amount,
  reason: string,
) {
  if (amount <= 0) return yield* refuse("amount_not_positive");
  if (amount > heldBy(invoice)) return yield* refuse("amount_exceeds_balance");
  const correctionId = invoice.status === "paid" ? yield* Corrections.creditAmount(invoice, amount, reason) : null;
  yield* move(invoice, Amount.negate(amount), { _tag: "PaymentCredited", payment: payment.reference });
  yield* auditAccount({
    _tag: "PaymentCredited",
    ...reference(invoice),
    amount: yield* accountMoney(amount),
    reference: payment.reference,
  });
  return { correctionId };
});

/**
 * Books money that was, or is about to be, paid back through a gateway. The
 * same refund counts once, so that one made here and the notification that
 * follows do not add up.
 *
 * What was overpaid became credit and goes back first. The rest is taken back
 * from a paid invoice with a credit note, and from an unpaid one without, as
 * it is owed again. If the invoice sold credit, that is taken from the
 * customer. If the customer has spent it and the money is gone, the
 * difference is written off.
 *
 * Answers with the credit note, if it needed one, and with nothing if the
 * refund was known already.
 */
export const payBack = Effect.fn("Ledger.payBack")(function* (
  invoice: Invoice,
  payment: Transaction,
  amount: Amount.Amount,
  refund: string,
  reason: string,
) {
  if (yield* isKnown(payment.gateway, refund)) return Option.none();
  const writer = yield* Writer;
  const isPaid = invoice.status === "paid";
  const credit = yield* creditNow;
  const overpaid = Amount.max(Amount.zero, Amount.subtract(Amount.negate(invoice.credit), fundsOf(invoice)));
  const returned = Amount.min(amount, Amount.min(overpaid, credit));
  const rest = Amount.min(Amount.subtract(amount, returned), invoice.payable);
  const correctionId = isPaid && rest > 0 ? yield* Corrections.creditAmount(invoice, rest, reason) : null;
  const corrected = yield* again(invoice);
  const after = Amount.subtract(heldBy(invoice), amount);
  const short = Amount.subtract(Amount.max(isPaid ? priceOf(corrected) : Amount.zero, after), after);
  const missing = Amount.max(Amount.zero, Amount.subtract(short, credit));
  yield* grant(missing, { _tag: "WrittenOff", refund });
  yield* move(corrected, short, { _tag: "RefundTaken", refund });
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference: refund,
    amount: Amount.negate(amount),
    refundOf: payment.id,
  });
  yield* auditAccount({
    _tag: "PaymentRefunded",
    ...reference(invoice),
    amount: yield* accountMoney(amount),
    reference: payment.reference,
  });
  return Option.some({ correctionId });
});

/**
 * Takes a payment out of the books that never was one, such as a transfer
 * that staff noted at the wrong invoice. The customer owes the invoice again.
 */
export const strike = Effect.fn("Ledger.strike")(function* (invoice: Invoice, payment: Transaction) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const refunds = yield* writer.query.transactions.findMany({ where: { refundOf: payment.id } });
  const rest = Amount.sumAll(Array.map([payment, ...refunds], Struct.get("amount")));
  if (rest <= 0) return yield* refuse("amount_exceeds_balance");
  // All credit that the invoice gave comes back, and goes out again as far as it is still covered.
  const whole = yield* move(invoice, Amount.max(Amount.zero, Amount.negate(invoice.credit)), {
    _tag: "PaymentStruck",
    payment: payment.reference,
  });
  yield* writer.insert(tables.transactions).values({
    invoiceId: invoice.id,
    gateway: payment.gateway,
    reference: `−${payment.reference}`,
    amount: Amount.negate(rest),
    refundOf: payment.id,
  });
  yield* auditAccount({
    _tag: "PaymentStruck",
    ...reference(invoice),
    amount: yield* accountMoney(rest),
    reference: payment.reference,
  });
  const struck = yield* again(whole);
  if (struck.status !== "paid" || balanceOf(struck) <= 0) return yield* settle(struck, "Overpaid");
  yield* writer
    .update(tables.invoices)
    .set({ status: "unpaid", paidAt: null })
    .where(eq(tables.invoices.id, struck.id));
  const { retract } = yield* Delivery;
  yield* retract(struck);
  return yield* reopen(struck, max(struck.dueOn, today));
});

/** A payment of the account, not a refund, and its invoice. */
export const paymentOf = Effect.fn("Ledger.paymentOf")(function* (id: TransactionId) {
  const writer = yield* Writer;
  const payment = yield* asked(writer.query.transactions.findFirst({ where: { id, refundOf: { isNull: true } } }));
  return { payment, invoice: yield* invoiceOf(payment.invoiceId) };
});
