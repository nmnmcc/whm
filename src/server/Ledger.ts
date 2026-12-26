/**
 * The books. A transaction is money that came from a customer or went to one,
 * and allocations say which invoices got it or gave it back. A credit entry
 * changes the credit of the customer: with an invoice, credit moves between
 * the two, and nothing is gained or lost; without one it is granted or taken
 * away, or is what no invoice got of a transaction. The database adds the entries up, and does not commit
 * an invoice whose status does not say what it holds. A paid invoice holds
 * what there is to pay for it, so money goes back with a credit note.
 *
 * Nothing else writes entries.
 */
import { eq } from "drizzle-orm";
import { Array, Context, Effect, Option, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type CalendarDate, max } from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import type { CreditCause, CreditReason } from "#domain/Credit";
import { Refused, type Rule } from "#domain/Errors";
import type { CorrectionId, InvoiceId, TransactionId } from "#domain/Ids";
import { inDecimals, type Money } from "#domain/Money";
import type { PaymentStarter } from "#domain/Payments";
import * as Tax from "#domain/Tax";
import type { CountryCode, CurrencyCode } from "#domain/Text";

import { actingAdmin, type Actor } from "./Actor.ts";
import * as Corrections from "./Corrections.ts";
import { type Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Issuing from "./Issuing.ts";
import type { Jobs } from "./Jobs.ts";
import { Account, accountMoney, asked, auditAccount, first, known, type Newsdesk, Office } from "./Operation.ts";
import { Registry } from "./plugins/Registry.ts";
import * as Tokens from "./security/Tokens.ts";

export type Invoice = typeof tables.invoices.$inferSelect & {
  readonly items: ReadonlyArray<typeof tables.invoiceItems.$inferSelect>;
  readonly corrections: ReadonlyArray<typeof tables.corrections.$inferSelect>;
};
export type Transaction = typeof tables.transactions.$inferSelect;

type Allocations = ReadonlyArray<typeof tables.allocations.$inferSelect>;
/** Money that moved, with what became of it. */
export type Booked = Transaction & {
  readonly allocations: Allocations;
  readonly refunds: ReadonlyArray<Transaction & { readonly allocations: Allocations }>;
};
export const withShares = {
  allocations: { orderBy: { invoiceId: "asc" } },
  refunds: { with: { allocations: true }, orderBy: { id: "asc" } },
} as const;

/** What is left of money that moved: of each part that an invoice got, and of what none got. */
export const leftOf = ({ allocations, amount, isStruck, refunds }: Booked) => {
  if (isStruck) return { parts: [], rest: Amount.zero, total: Amount.zero };
  const returned = Array.flatMap(refunds, Struct.get("allocations"));
  const parts = Array.map(allocations, ({ amount: got, invoiceId }) => ({
    invoiceId,
    amount: Amount.sum(
      got,
      pipe(
        returned,
        Array.filter((back) => back.invoiceId === invoiceId),
        Array.map(Struct.get("amount")),
        Amount.sumAll,
      ),
    ),
  }));
  const total = Amount.sum(amount, Amount.sumAll(Array.map(refunds, Struct.get("amount"))));
  return { parts, total, rest: Amount.subtract(total, Amount.sumAll(Array.map(parts, Struct.get("amount")))) };
};

type Delivering = (
  invoice: Invoice,
) => Effect.Effect<
  void,
  Failure | Refused,
  Writer | Database | Office | Actor | Account | Jobs | Newsdesk | Delivery | Registry
>;

/** What a payment changes besides the books. */
// oxlint-disable-next-line effecttsgo/leaking-requirements -- It takes part in the operation that books the payment.
export class Delivery extends Context.Service<
  Delivery,
  {
    /** Gives a customer what a paid invoice was for. One that is paid for the second time gives nothing twice. */
    readonly deliver: Delivering;
    /** Takes back what a paid invoice has given, as its payment turned out to be none. */
    readonly retract: Delivering;
  }
>()("wsctl/server/Delivery") {}

/**
 * Whether the customer is told of each invoice that is paid. Whoever enters money for several says in one mail what became
 * of it, or says nothing.
 */
export const TellsOfPaid = Context.Reference<boolean>("wsctl/server/Ledger/TellsOfPaid", { defaultValue: () => true });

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

/** Money as the log refers to it. */
const movement = ({ id, reference: name }: Pick<Transaction, "id" | "reference">) => ({
  transactionId: id,
  reference: name,
});

export const withLines = { items: { orderBy: { id: "asc" } }, corrections: { orderBy: { id: "asc" } } } as const;

const findInvoice = (id: InvoiceId) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { customer } = yield* Account;
    return yield* writer.query.invoices.findFirst({
      where: { id, customerId: customer.id },
      with: withLines,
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
const move = Effect.fn("Ledger.move")(function* (
  invoice: Invoice,
  amount: Amount.Amount,
  reason: CreditReason,
  /** The credit note for which it is given back. */
  correctionId: CorrectionId | null = null,
) {
  if (amount === 0) return invoice;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer
    .insert(tables.creditEntries)
    .values({ customerId: customer.id, invoiceId: invoice.id, correctionId, amount: Amount.negate(amount), reason });
  return yield* again(invoice);
});

/** Grants credit that comes from no invoice, or takes it away. It may be what is left of some money that moved. */
export const grant = Effect.fn("Ledger.grant")(function* (
  amount: Amount.Amount,
  reason: CreditReason,
  {
    cause = null,
    transactionId = null,
  }: { readonly cause?: CreditCause | null; readonly transactionId?: TransactionId | null } = {},
) {
  if (amount === 0) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.insert(tables.creditEntries).values({
    customerId: customer.id,
    transactionId,
    adminId: yield* actingAdmin,
    amount,
    reason,
    cause,
  });
});

const pay = (invoice: Invoice, day: CalendarDate) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    yield* writer
      .update(tables.invoices)
      .set({ status: "paid", paidOn: invoice.paidOn ?? day, hold: null })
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
  const number = yield* Issuing.issue(invoice, Corrections.policyOf(invoice));
  yield* auditAccount({ _tag: "InvoiceIssued", invoiceId: invoice.id, invoice: number });
  return yield* again(invoice);
});

/** The credit note that took something back last. */
const lastNoteOf = ({ corrections }: Invoice): CorrectionId | null =>
  Option.match(
    Array.findLast(corrections, ({ kind }) => kind === "credit_note"),
    { onNone: () => null, onSome: Struct.get("id") },
  );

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
  /** The day on which the money came that it holds now, if that is not today. */
  day?: CalendarDate,
) {
  const { today } = yield* Office;
  const isPaid = given.status === "unpaid" && balanceOf(given) <= 0;
  const invoice = isPaid ? yield* pay(yield* finalised(given), day ?? today) : given;
  const bought = isPaid ? fundsOf(invoice) : Amount.zero;
  const withoutFunds = yield* move(invoice, Amount.negate(bought), {
    _tag: "FundsAdded",
    invoice: nameOf(invoice),
  });
  const surplus = Amount.max(Amount.zero, Amount.subtract(heldBy(withoutFunds), priceOf(withoutFunds)));
  const settled = yield* move(
    withoutFunds,
    Amount.negate(surplus),
    { _tag: excess, invoice: nameOf(invoice) },
    excess === "Overpaid" ? null : lastNoteOf(invoice),
  );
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
    .set({ status: "unpaid", dueOn: due, remindersSent: 0, overdueNotices: 0, chargesTried: 0 })
    .where(eq(tables.invoices.id, invoice.id));
  return yield* again(invoice);
});

/** Has a paid invoice paid again, or the rest of it, until a day. */
export const reopen = Effect.fn("Ledger.reopen")(function* (invoice: Invoice, due: CalendarDate) {
  yield* auditAccount({ _tag: "InvoiceReopened", ...reference(invoice) });
  return yield* extend(invoice, due);
});

/** Money that moved by itself, and neither pays back another nor takes it out of the books or puts it back. */
export const byItself = {
  refundOf: { isNull: true },
  strikeOf: { isNull: true },
  restoreOf: { isNull: true },
} as const;

/** The entry of a gateway under some name, which is one at most, as the database sees to. */
export const called = (gateway: string, name: string) => ({
  gateway,
  reference: name,
  strikeOf: { isNull: true as const },
  restoreOf: { isNull: true as const },
  OR: [{ adminId: { isNull: true as const } }, { isStruck: false }],
});

/** Whether the books have an entry of a gateway already. */
export const isKnown = Effect.fn("Ledger.isKnown")(function* (gateway: string, name: string) {
  const writer = yield* Writer;
  const found = yield* writer.query.transactions.findFirst({
    columns: { id: true },
    where: called(gateway, name),
  });
  return found !== undefined;
});

/** What a processor took or gave back in another currency than the customer's, and the rate at which it did. */
export interface Taking {
  readonly takenAmount: Amount.Amount;
  readonly takenCurrency: CurrencyCode;
  readonly rate: number;
}

export interface Payment {
  readonly gateway: string;
  /** What was charged or debited, if that is known. */
  readonly method?: string | undefined;
  /** The gateway's name for the payment. One that is known already is not booked again. It is empty if there is none. */
  readonly reference: string;
  readonly amount: Amount.Amount;
  readonly fee?: Amount.Amount | undefined;
  readonly note?: string | undefined;
  /** The day on which the money moved, if that is not today. */
  readonly paidOn?: CalendarDate | undefined;
  readonly taken?: Taking | undefined;
  /** Where the card is from that paid, if the processor tells it. */
  readonly cardCountry?: CountryCode | undefined;
  /** Who had a processor take it, as far as that is known. */
  readonly startedBy?: PaymentStarter | null | undefined;
}

/** Amounts in the books have the decimals that the operator chose for the currency. */
export const inAccountCurrency = Effect.fnUntraced(function* (money: Money) {
  const { currency } = yield* Account;
  const amount = money.currency.code === currency.code ? inDecimals(money, currency.decimals) : Option.none();
  return Option.isSome(amount) ? amount.value : yield* refuse("payment_currency_wrong");
});

/** An amount of another currency in the decimals that the operator chose for it. */
export const inDecimalsOf = Effect.fnUntraced(function* (money: Money) {
  const writer = yield* Writer;
  const currency = yield* writer.query.currencies.findFirst({ where: { code: money.currency.code } });
  const amount = currency === undefined ? Option.none() : inDecimals(money, currency.decimals);
  return Option.isSome(amount) ? amount.value : yield* refuse("payment_currency_wrong");
});

/**
 * What a part of a payment is worth in the currency that the processor took it
 * in: as much of what it took as the part is of the payment. Nothing if it took
 * the customer's currency, or if the part is too small to be any of it.
 */
export const takingOf = (
  payment: Pick<Transaction, "amount" | "takenAmount" | "takenCurrency" | "rate">,
  part: Amount.Amount,
): Taking | undefined => {
  const { rate, takenAmount, takenCurrency } = payment;
  if (takenAmount === null || takenCurrency === null || rate === null) return undefined;
  const share = Math.round((takenAmount * part) / payment.amount);
  return share === 0 ? undefined : { takenAmount: Amount.Amount.make(share), takenCurrency, rate };
};

/**
 * What money that a processor tells of a payment is worth in the books. In the
 * currency that it took the payment in, it is as much of the payment as it is
 * of what was taken, so that all of it is all of the payment.
 */
export const inCurrencyOf = Effect.fnUntraced(function* (
  payment: Pick<Transaction, "amount" | "takenAmount" | "takenCurrency">,
  money: Money,
) {
  const { takenAmount, takenCurrency } = payment;
  if (takenAmount === null || money.currency.code !== takenCurrency) return yield* inAccountCurrency(money);
  const taken = yield* inDecimalsOf(money);
  return Amount.Amount.make(Math.round((payment.amount * taken) / takenAmount));
});

/**
 * What a processor kept for itself. That is only told to the staff, so
 * nothing is refused for a fee in another currency or in fractions that the
 * books do not have.
 */
export const feeIn = <E, R>(
  fee: Money | null,
  about: string,
  inBooks: (money: Money) => Effect.Effect<Amount.Amount, E | Refused, R>,
) =>
  fee === null
    ? Effect.undefined
    : inBooks(fee).pipe(
        Effect.catchTag("Refused", () =>
          Effect.as(Effect.logWarning("The fee of a processor cannot be booked", { reference: about, fee }), undefined),
        ),
      );

/** What nobody has named gets a number, by which people can tell it from others all the same. */
const nameFor = (name: string) => (name === "" ? Tokens.text(10, "0123456789") : Effect.succeed(name));

/**
 * Refuses money without the number that a bank or a payment provider gave it, or it would be booked once more when the
 * provider tells of it. Ways that staff name themselves, such as cash, have none.
 */
export const checkReference = Effect.fnUntraced(function* ({
  gateway,
  reference: name,
}: Pick<Payment, "gateway" | "reference">) {
  const { gateway: providers } = yield* Registry;
  return name === "" && providers.has(gateway) ? yield* refuse("payment_without_reference") : undefined;
});

/** Enters money that moved into the books. What became of it is entered next. */
const enter = Effect.fn("Ledger.enter")(function* ({
  paidOn,
  reference: name,
  taken,
  ...entry
}: Payment & {
  readonly refundOf?: TransactionId;
  readonly reason?: string;
  readonly strikeOf?: TransactionId;
  readonly restoreOf?: TransactionId;
}) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  if (paidOn !== undefined && paidOn > today) return yield* refuse("payment_in_future");
  return yield* known(
    first(
      writer
        .insert(tables.transactions)
        .values({
          ...entry,
          ...taken,
          reference: yield* nameFor(name),
          customerId: customer.id,
          adminId: yield* actingAdmin,
          paidOn: paidOn ?? today,
        })
        .returning(),
    ),
  );
});

/** Gives a part of some money to an invoice, or takes it back if the amount is negative. */
const allocate = (
  { id: transactionId }: Transaction,
  { id: invoiceId }: Invoice,
  amount: Amount.Amount,
  correctionId: CorrectionId | null = null,
) =>
  Writer.use((writer) => writer.insert(tables.allocations).values({ transactionId, invoiceId, amount, correctionId }));

/** Whether it is the payment that the invoice waits for. Staff and customers who wait for one do not know its name. */
const isAwaited = ({ hold }: Invoice, payment: Pick<Payment, "gateway" | "reference">) =>
  hold?._tag === "Transfer" ||
  (hold?._tag === "Payment" &&
    (hold.reference === null || (hold.gateway === payment.gateway && hold.reference === payment.reference)));

/** Pays an invoice with a part of a payment, and settles it. */
const give = Effect.fn("Ledger.give")(function* (payment: Transaction, invoice: Invoice, amount: Amount.Amount) {
  const writer = yield* Writer;
  if (isAwaited(invoice, payment)) {
    yield* writer.update(tables.invoices).set({ hold: null }).where(eq(tables.invoices.id, invoice.id));
  }
  yield* allocate(payment, invoice, amount);
  yield* auditAccount({
    _tag: "PaymentReceived",
    ...reference(invoice),
    ...movement(payment),
    amount: yield* accountMoney(amount),
    gateway: payment.gateway,
  });
  yield* settle(yield* again(invoice), "Overpaid", payment.paidOn);
});

/** Books a payment for an invoice and settles it. Answers whether the payment was new. */
export const receive = Effect.fn("Ledger.receive")(function* (invoice: Invoice, payment: Payment) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return false;
  yield* give(yield* enter(payment), invoice, payment.amount);
  return true;
});

/** Has what no invoice got of some money become credit, or only notes it. */
const keepRest = Effect.fnUntraced(function* (entered: Transaction, rest: Amount.Amount, asCredit: boolean) {
  const { gateway, reference: name } = entered;
  yield* auditAccount({ _tag: "MoneyReceived", ...movement(entered), amount: yield* accountMoney(rest), gateway });
  if (asCredit) yield* grant(rest, { _tag: "Received", payment: name }, { transactionId: entered.id });
});

/** What an invoice gets of some money: so much, or else what is left to pay of it, as far as the money goes. */
export interface Share {
  readonly id: InvoiceId;
  readonly amount?: Amount.Amount;
}

/**
 * Books a payment for several invoices, or for none, one after the other. What
 * none of them gets becomes credit, or is only noted. Answers with nothing if
 * the payment was known already.
 */
export const distribute = Effect.fn("Ledger.distribute")(function* (
  shares: ReadonlyArray<Share>,
  payment: Payment,
  asCredit: boolean,
) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return Option.none();
  const entered = yield* enter(payment);
  let rest = payment.amount;
  for (const { amount, id } of shares) {
    const invoice = yield* invoiceOf(id);
    const most = invoice.status === "unpaid" ? Amount.min(rest, balanceOf(invoice)) : Amount.zero;
    const part = amount ?? most;
    if (part > most) return yield* refuse("amount_exceeds_balance");
    if (part === 0) continue;
    yield* give(entered, invoice, part);
    rest = Amount.subtract(rest, part);
  }
  if (rest > 0) yield* keepRest(entered, rest, asCredit);
  return Option.some(entered.id);
});

/** Books money that was paid to the customer. It is taken from the credit, or only noted. */
export const payOut = Effect.fn("Ledger.payOut")(function* (payment: Payment, fromCredit: boolean) {
  if (payment.amount <= 0) return yield* refuse("amount_not_positive");
  if (yield* isKnown(payment.gateway, payment.reference)) return Option.none();
  const entered = yield* enter({ ...payment, amount: Amount.negate(payment.amount) });
  const amount = yield* accountMoney(payment.amount);
  yield* auditAccount({ _tag: "MoneyPaidOut", ...movement(entered), amount, gateway: entered.gateway });
  if (fromCredit) {
    yield* grant(
      Amount.negate(payment.amount),
      { _tag: "PaidOut", payment: entered.reference },
      { transactionId: entered.id },
    );
  }
  return Option.some(entered.id);
});

/** The mail that says that an invoice is paid. The last payment for it has the mail in its history. */
export const receiptOf = Effect.fn("Ledger.receiptOf")(function* (invoiceId: InvoiceId) {
  const writer = yield* Writer;
  const last = yield* writer.query.allocations.findFirst({
    where: { invoiceId, amount: { gt: Amount.zero } },
    columns: { transactionId: true },
    orderBy: { transactionId: "desc" },
  });
  return { _tag: "InvoicePaid", invoiceId, ...last } as const;
});

/** Pays an unpaid invoice, or a part of it, from the customer's credit. */
export const useCredit = Effect.fn("Ledger.useCredit")(function* (invoice: Invoice, amount: Amount.Amount) {
  return yield* settle(yield* move(invoice, amount, { _tag: "Applied", invoice: nameOf(invoice) }), "Overpaid");
});

/** A part of a payment that goes back: which invoice gives it, or none. */
export interface Source {
  readonly invoiceId: InvoiceId | null;
  readonly amount: Amount.Amount;
}

/**
 * Which parts of a payment an amount of it goes back from: those of the
 * invoice that was chosen, or else first what no invoice got, and then the
 * newest invoice.
 */
export const sourcesOf = Effect.fnUntraced(function* (
  payment: Booked,
  amount: Amount.Amount,
  chosen: InvoiceId | undefined,
) {
  const { parts, rest } = leftOf(payment);
  const all: ReadonlyArray<Source> =
    chosen === undefined
      ? [{ invoiceId: null, amount: rest }, ...Array.reverse(parts)]
      : Array.filter(parts, ({ invoiceId }) => invoiceId === chosen);
  const [left, sources] = Array.mapAccum(all, amount, (wanted, source) => {
    const taken = Amount.min(wanted, source.amount);
    return [Amount.subtract(wanted, taken), { ...source, amount: taken }];
  });
  if (left > 0) return yield* refuse("transactions_refund_limit");
  return Array.filter(sources, (source) => source.amount > 0);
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
  if (amount > heldBy(invoice)) return yield* refuse("amount_exceeds_balance");
  const correctionId = invoice.status === "paid" ? yield* Corrections.creditAmount(invoice, amount, reason) : null;
  const asCredit = { _tag: "PaymentCredited", payment: payment.reference } as const;
  yield* move(invoice, Amount.negate(amount), asCredit, correctionId);
  yield* auditAccount({
    _tag: "PaymentCredited",
    ...reference(invoice),
    ...movement(payment),
    amount: yield* accountMoney(amount),
  });
  return { correctionId };
});

/**
 * Turns into credit what a paid invoice holds beyond its price, once a credit
 * note has taken back what it was paid for of an order that is withdrawn.
 * Answers how much that is.
 */
export const giveBack = Effect.fn("Ledger.giveBack")(function* (invoice: Invoice, order: string) {
  const surplus = Amount.max(Amount.zero, Amount.subtract(heldBy(invoice), priceOf(invoice)));
  if (surplus === 0) return surplus;
  yield* move(invoice, Amount.negate(surplus), { _tag: "OrderWithdrawn", order }, lastNoteOf(invoice));
  yield* auditAccount({ _tag: "OrderCredited", ...reference(invoice), order, amount: yield* accountMoney(surplus) });
  return surplus;
});

/**
 * Takes a refund from an invoice. What was overpaid became credit and goes
 * back first. The rest is taken back from a paid invoice with a credit note,
 * with which this answers, and from an unpaid one without, as it is owed
 * again. If the invoice sold credit, that is taken from the customer. If the
 * customer has spent it and the money is gone, the difference is written off.
 */
const takeFrom = Effect.fnUntraced(function* (
  invoice: Invoice,
  payment: Transaction,
  refund: Transaction,
  amount: Amount.Amount,
  reason: string,
) {
  const isPaid = invoice.status === "paid";
  const credit = yield* creditNow;
  const overpaid = Amount.max(Amount.zero, Amount.subtract(Amount.negate(invoice.credit), fundsOf(invoice)));
  const returned = Amount.min(amount, Amount.min(overpaid, credit));
  const rest = Amount.min(Amount.subtract(amount, returned), invoice.payable);
  const correctionId = isPaid && rest > 0 ? yield* Corrections.creditAmount(invoice, rest, reason) : null;
  const corrected = yield* again(invoice);
  const after = Amount.subtract(heldBy(invoice), amount);
  const short = Amount.subtract(Amount.max(isPaid ? priceOf(corrected) : Amount.zero, after), after);
  yield* writeOff(short, refund);
  yield* move(corrected, short, { _tag: "RefundTaken", refund: refund.reference });
  yield* allocate(refund, corrected, Amount.negate(amount), correctionId);
  yield* auditAccount({
    _tag: "PaymentRefunded",
    ...reference(invoice),
    ...movement(payment),
    byId: refund.id,
    amount: yield* accountMoney(amount),
  });
  return correctionId;
});

/** Grants what the customer has not left of credit that a refund takes back. */
const writeOff = Effect.fnUntraced(function* (amount: Amount.Amount, { reference: refund }: Transaction) {
  const missing = Amount.max(Amount.zero, Amount.subtract(amount, yield* creditNow));
  yield* grant(missing, { _tag: "WrittenOff", refund });
});

/** Whether what no invoice got of some money has become credit, or was taken from it. */
export const isCredited = ({ id }: Transaction) =>
  Writer.use((writer) =>
    Effect.map(writer.$count(tables.creditEntries, eq(tables.creditEntries.transactionId, id)), (count) => count > 0),
  );

/**
 * Books money that was, or is about to be, paid back through a gateway. The
 * same refund counts once, so that one made here and the notification that
 * follows do not add up. Answers with the parts of the invoices and their
 * credit notes, and with nothing if the refund was known already.
 */
export const payBack = Effect.fn("Ledger.payBack")(function* (
  payment: Booked,
  sources: ReadonlyArray<Source>,
  name: string,
  reason: string,
) {
  if (yield* isKnown(payment.gateway, name)) return Option.none();
  const returned = Amount.negate(Amount.sumAll(Array.map(sources, Struct.get("amount"))));
  const refund = yield* enter({
    ...Struct.pick(payment, ["gateway", "method"]),
    reference: name,
    amount: returned,
    refundOf: payment.id,
    reason,
    taken: takingOf(payment, returned),
  });
  const made = yield* Effect.forEach(sources, ({ amount, invoiceId }) =>
    Effect.gen(function* () {
      if (invoiceId !== null) {
        const correctionId = yield* takeFrom(yield* invoiceOf(invoiceId), payment, refund, amount, reason);
        return [{ invoiceId, amount, correctionId }];
      }
      if (yield* isCredited(payment)) {
        yield* writeOff(amount, refund);
        yield* grant(
          Amount.negate(amount),
          { _tag: "RefundTaken", refund: refund.reference },
          { transactionId: refund.id },
        );
      }
      yield* auditAccount({
        _tag: "MoneyReturned",
        ...movement(payment),
        byId: refund.id,
        amount: yield* accountMoney(amount),
      });
      return [];
    }),
  );
  return Option.some(Array.flatten(made));
});

/**
 * What has to be paid of an invoice for what it delivers. What debit notes add
 * delivers nothing, so what was delivered stays if only that is unpaid.
 */
const deliveredFor = (invoice: Invoice): Amount.Amount => {
  const policy = Corrections.policyOf(invoice);
  const added = Array.map(invoice.corrections, ({ id }) =>
    Tax.compute(
      policy,
      pipe(
        Corrections.billedOf(invoice),
        Array.filter(({ correctionId }) => correctionId === id),
        Array.map((item) => ({ amount: restOf(item), taxable: item.taxable })),
      ),
    ),
  );
  return Amount.subtract(invoice.payable, Amount.sumAll(Array.map(added, Struct.get("total"))));
};

/**
 * Takes from an invoice what it got of a payment that never was one. If it
 * was paid, the customer owes it again.
 */
const retake = Effect.fnUntraced(function* (
  invoice: Invoice,
  payment: Transaction,
  strike: Transaction,
  amount: Amount.Amount,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  // All credit that the invoice gave comes back, and goes out again as far as it is still covered.
  const whole = yield* move(invoice, Amount.max(Amount.zero, Amount.negate(invoice.credit)), {
    _tag: "PaymentStruck",
    payment: payment.reference,
  });
  yield* allocate(strike, whole, Amount.negate(amount));
  yield* auditAccount({
    _tag: "PaymentStruck",
    ...reference(invoice),
    ...movement(payment),
    byId: strike.id,
    amount: yield* accountMoney(amount),
  });
  const struck = yield* again(whole);
  const isDelivered = Predicate.isNotNull(struck.paidOn);
  if (!isDelivered || balanceOf(struck) <= 0) return yield* settle(struck, "Overpaid");
  if (heldBy(struck) < deliveredFor(struck)) {
    yield* writer
      .update(tables.invoices)
      .set({ status: "unpaid", paidOn: null })
      .where(eq(tables.invoices.id, struck.id));
    const { retract } = yield* Delivery;
    yield* retract(struck);
  }
  const due = max(struck.dueOn, today);
  return yield* struck.status === "paid" ? reopen(struck, due) : extend(struck, due);
});

/** Takes back what no invoice got of money that never moved. */
const retakeRest = Effect.fnUntraced(function* (payment: Transaction, strike: Transaction, rest: Amount.Amount) {
  if (yield* isCredited(payment)) {
    yield* grant(
      Amount.negate(rest),
      { _tag: "PaymentStruck", payment: payment.reference },
      { transactionId: strike.id },
    );
  }
  yield* auditAccount({
    _tag: "MoneyStruck",
    ...movement(payment),
    byId: strike.id,
    amount: yield* accountMoney(rest),
  });
});

/**
 * Takes money out of the books that never moved, such as a transfer that staff
 * noted at the wrong invoice, or that the payer took back. What the processor
 * kept for taking it back is the `fee`. Answers the entry that does it.
 */
export const strike = Effect.fn("Ledger.strike")(function* (payment: Booked, fee: Amount.Amount = Amount.zero) {
  const { parts, rest, total } = leftOf(payment);
  if (total === 0) return yield* refuse("amount_exceeds_balance");
  const struck = yield* enter({
    ...Struct.pick(payment, ["gateway", "method", "reference"]),
    amount: Amount.negate(total),
    taken: takingOf(payment, Amount.negate(total)),
    fee,
    // What staff noted by mistake never moved. What a processor told of did, and has gone today.
    paidOn: payment.adminId === null ? undefined : payment.paidOn,
    strikeOf: payment.id,
  });
  for (const { amount, invoiceId } of parts) {
    if (amount > 0) yield* retake(yield* invoiceOf(invoiceId), payment, struck, amount);
  }
  if (rest !== 0) yield* retakeRest(payment, struck, rest);
  return struck;
});

/**
 * Puts a payment back into the books that was taken out of them, as its money
 * has come back today. Each invoice gets again what it gave, whatever has
 * become of it since, and what was credit is credit again.
 */
export const restore = Effect.fn("Ledger.restore")(function* (payment: Transaction) {
  const writer = yield* Writer;
  const struck = yield* known(
    writer.query.transactions.findFirst({
      where: { strikeOf: payment.id, isStruck: false },
      with: { allocations: { orderBy: { invoiceId: "asc" } }, credit: { columns: { id: true } } },
    }),
  );
  const amount = Amount.negate(struck.amount);
  const back = yield* enter({
    ...Struct.pick(payment, ["gateway", "method", "reference"]),
    amount,
    taken: takingOf(payment, amount),
    restoreOf: payment.id,
  });
  for (const { amount: part, invoiceId } of struck.allocations) {
    yield* give(back, yield* invoiceOf(invoiceId), Amount.negate(part));
  }
  const rest = Amount.sum(amount, Amount.sumAll(Array.map(struck.allocations, Struct.get("amount"))));
  if (rest > 0) yield* keepRest(back, rest, Array.isReadonlyArrayNonEmpty(struck.credit));
});

/** Money of the account that moved by itself. */
export const movementOf = Effect.fn("Ledger.movementOf")(function* (id: TransactionId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  return yield* asked(
    writer.query.transactions.findFirst({
      where: { id, customerId: customer.id, ...byItself },
      with: withShares,
    }),
  );
});
