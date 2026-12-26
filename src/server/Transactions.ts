/** Money that moved: the list of it, and what staff note of it by hand. */
import { and, eq, exists, gte, inArray, lte, or, sql } from "drizzle-orm";
import { Array, Effect, Option, Order, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import { BookedId, type TransactionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import {
  kindOf,
  type MoneyIn,
  type MoneyOut,
  type MoneyShare,
  type PaymentView,
  sharedOut,
  type TransactionEdit,
  type TransactionEntry,
  type TransactionFilter,
  type TransactionSums,
  type TransactionSumsFilter,
  type TransactionView,
} from "#domain/Payments";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, asked, auditAccount, Office, withAccount } from "./Operation.ts";
import { ofCustomer, ofInvoice } from "./Reference.ts";

const isNew = <A>(made: Option.Option<A>) =>
  Option.match(made, {
    onNone: () => Ledger.refuse("transactions_reference_taken"),
    onSome: Effect.succeed,
  });

/** Money that moved, or the part of it that an invoice got. */
export const movementFrom = (transaction: Ledger.Transaction, amount: Amount.Amount): PaymentView => ({
  ...Struct.pick(transaction, ["id", "gateway", "method", "reference", "paidOn"]),
  kind: kindOf(transaction),
  amount,
});

/** An invoice that waits for money, with what is left to pay of it. */
const awaiting = Effect.fnUntraced(function* ({ amount, id }: MoneyShare) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid" || Predicate.isNull(invoice.number)) {
    return yield* Ledger.refuse("invoice_not_unpaid");
  }
  return { id, amount, balance: Ledger.balanceOf(invoice) };
});

/** Tells the customer of money that staff have entered. */
const tell = Effect.fnUntraced(function* (_tag: "PaymentRecorded" | "PayoutRecorded", transactionId: TransactionId) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag, transactionId });
});

/** Books money that has arrived from the customer, for some invoices or none. */
export const receive = Effect.fn("Transactions.receive")(function* ({
  asCredit,
  invoices,
  notify,
  ...payment
}: MoneyIn) {
  const wanted = yield* Effect.forEach(invoices, awaiting);
  const [rest, parts] = sharedOut(payment.amount, wanted);
  if (rest < 0) return yield* Ledger.refuse("shares_exceed_money");
  yield* Ledger.checkReference(payment);
  const shares = Array.zipWith(wanted, parts, ({ id }, amount) => ({ id, amount }));
  const id = yield* isNew(
    yield* Effect.provideService(Ledger.distribute(shares, payment, asCredit), Ledger.TellsOfPaid, false),
  );
  if (notify) yield* tell("PaymentRecorded", id);
  return id;
});

/** Books money that was paid to the customer for no invoice. */
export const payOut = Effect.fn("Transactions.payOut")(function* ({ fromCredit, notify, ...payment }: MoneyOut) {
  yield* Ledger.checkReference(payment);
  const id = yield* isNew(yield* Ledger.payOut(payment, fromCredit));
  if (notify) yield* tell("PayoutRecorded", id);
  return id;
});

/** Whose money it is, for whoever knows only its ID. */
export const withOwnerOf =
  (id: TransactionId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      Writer.use((writer) =>
        asked(writer.query.transactions.findFirst({ where: { id }, columns: { customerId: true } })),
      ),
      ({ customerId }) => withAccount(customerId)(effect),
    );

/** The invoices that were paid on a day that was wrong were paid on the right one. */
const paidOnAnother = Effect.fnUntraced(function* ({ allocations, paidOn: wrong }: Ledger.Booked, right: CalendarDate) {
  const writer = yield* Writer;
  const { invoices } = tables;
  const ids = Array.map(allocations, Struct.get("invoiceId"));
  yield* writer
    .update(invoices)
    .set({ paidOn: right })
    .where(and(inArray(invoices.id, ids), eq(invoices.paidOn, wrong)));
});

/** What notes that an accountant has some money in the books of a month. */
const asHanded = (id: TransactionId) => eq(tables.booksHanded.entryId, BookedId.make(id));

/**
 * Puts right what was written about money that moved. Of what a processor told or an accountant has, only the note is
 * the staff's own.
 */
export const edit = Effect.fn("Transactions.edit")(function* (id: TransactionId, input: TransactionEdit) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const found = yield* Ledger.movementOf(id);
  yield* Ledger.checkReference(input);
  const { fee, gateway, note, paidOn } = input;
  // What has a number keeps it if nobody gives it a name.
  const reference = input.reference === "" ? found.reference : input.reference;
  const isSame =
    fee === found.fee && gateway === found.gateway && paidOn === found.paidOn && reference === found.reference;
  if (!isSame && Predicate.isNull(found.adminId)) return yield* Ledger.refuse("payment_by_processor");
  if (!isSame && (yield* writer.$count(tables.booksHanded, asHanded(id))) > 0) {
    return yield* Ledger.refuse("payment_handed_over");
  }
  if (paidOn > today) return yield* Ledger.refuse("payment_in_future");
  yield* writer
    .update(tables.transactions)
    .set(isSame ? { note } : { ...input, reference })
    .where(eq(tables.transactions.id, id));
  yield* auditAccount({ _tag: "TransactionEdited", reference });
  return paidOn === found.paidOn ? undefined : yield* paidOnAnother(found, paidOn);
});

const ofInvoices = { allocations: { with: { invoice: ofInvoice }, orderBy: { invoiceId: "asc" } } } as const;

type Columns = Pick<
  typeof tables.transactions,
  "amount" | "customerId" | "gateway" | "id" | "paidOn" | "reference" | "strikeOf"
>;

/** What was struck out counts against what it was, so that both together are nothing. */
const cameIn = ({ amount, strikeOf }: Pick<Columns, "amount" | "strikeOf">) =>
  sql`(${amount} > 0) = (${strikeOf} is null)`;

/** The condition that a filter makes. */
const meant = Effect.fnUntraced(function* (filter: TransactionSumsFilter) {
  const { read } = yield* Database;
  const { customerId, direction, from, gateway, invoiceId, search, until } = filter;
  const { allocations, customers, invoices, transactions } = tables;
  const shares = read.select({ id: allocations.transactionId }).from(allocations);
  return (of: Columns) =>
    and(
      customerId === undefined ? undefined : eq(of.customerId, customerId),
      from === undefined ? undefined : gte(of.paidOn, from),
      until === undefined ? undefined : lte(of.paidOn, until),
      gateway === undefined ? undefined : eq(of.gateway, gateway),
      direction === undefined ? undefined : sql`(${cameIn(of)}) = ${direction === "in"}`,
      invoiceId === undefined
        ? undefined
        : exists(shares.where(and(eq(allocations.transactionId, of.id), eq(allocations.invoiceId, invoiceId)))),
      search === undefined || search === ""
        ? undefined
        : or(
            inArray(
              of.id,
              read
                .select({ id: transactions.id })
                .from(transactions)
                .where(matching(search, searchable.transaction(transactions))),
            ),
            inArray(
              of.customerId,
              read
                .select({ id: customers.id })
                .from(customers)
                .where(matching(search, searchable.customer(customers))),
            ),
            inArray(
              of.id,
              read
                .select({ id: allocations.transactionId })
                .from(allocations)
                .innerJoin(invoices, eq(invoices.id, allocations.invoiceId))
                .where(matching(search, searchable.invoice(invoices))),
            ),
          ),
    );
});

/** What the money comes to that a filter means, for each currency by itself. */
export const sums = Effect.fn("Transactions.sums")(function* (filter: TransactionSumsFilter) {
  const { read } = yield* Database;
  const { currencies, customers, transactions } = tables;
  const { amount, fee } = transactions;
  const where = yield* meant(filter);
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals },
      received: sql`coalesce(sum(${amount}) filter (where ${cameIn(transactions)}), 0)`.mapWith(amount),
      paidOut: sql`coalesce(-sum(${amount}) filter (where not (${cameIn(transactions)})), 0)`.mapWith(amount),
      fees: sql`sum(${fee})`.mapWith(fee),
    })
    .from(transactions)
    .innerJoin(customers, eq(customers.id, transactions.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(where(transactions))
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  return Array.map(found, ({ currency, fees, paidOut, received }): TransactionSums => ({
    received: { amount: received, currency },
    paidOut: { amount: paidOut, currency },
    fees: { amount: fees, currency },
  }));
});

/** The money that moved, the latest first. */
export const list = Effect.fn("Transactions.list")(function* ({ before, ...filter }: TransactionFilter) {
  const { read } = yield* Database;
  const where = yield* meant(filter);
  const found = yield* read.query.transactions.findMany({
    where: { id: after(before), RAW: (transaction) => given(where(transaction)) },
    with: { customer: ofCustomer, ...ofInvoices },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ allocations, amount, customer: { money: currency, ...customer }, fee, ...transaction }) => ({
      ...Struct.pick(transaction, ["id", "gateway", "method", "reference", "paidOn", "note", "isStruck"]),
      kind: kindOf({ ...transaction, amount }),
      amount: { amount, currency },
      fee: { amount: fee, currency },
      invoices: Array.map(allocations, Struct.get("invoice")),
      customer,
    })) satisfies ReadonlyArray<TransactionEntry>,
  );
});

/** Some money that moved, and what became of it. */
export const view = Effect.fn("Transactions.view")(function* (id: TransactionId) {
  const { read } = yield* Database;
  const found = yield* asked(
    read.query.transactions.findFirst({
      where: { id },
      with: {
        customer: { ...ofCustomer, columns: { ...ofCustomer.columns, credit: true } },
        admin: { columns: { name: true } },
        credit: { columns: { amount: true } },
        allocations: {
          with: { invoice: { columns: { ...ofInvoice.columns, paid: true, credit: true } } },
          orderBy: { invoiceId: "asc" },
        },
        refunds: Ledger.withShares.refunds,
        refunded: true,
        strikes: true,
        struck: true,
        restores: true,
        restored: true,
        takenIn: true,
      },
    }),
  );
  const { admin, allocations, amount, credit, customer: payer, fee, refunds, restores, strikes } = found;
  const { rate, takenAmount, takenIn } = found;
  const { credit: balance, money: currency, ...customer } = payer;
  const kind = kindOf(found);
  const left = Ledger.leftOf(found);
  const credited = Amount.sumAll(Array.map(credit, Struct.get("amount")));
  return {
    ...Struct.pick(found, ["id", "gateway", "method", "reference", "paidOn", "note", "isStruck", "createdAt"]),
    kind,
    amount: { amount, currency },
    fee: { amount: fee, currency },
    customer,
    admin: admin?.name ?? null,
    isEditable: found.adminId !== null && (yield* read.$count(tables.booksHanded, asHanded(id))) === 0,
    credit: credited,
    refundable: kind === "payment" ? (credited === 0 ? left.rest : Amount.min(left.rest, balance)) : Amount.zero,
    invoices: Array.map(allocations, ({ amount: part, invoice }) => ({
      ...Struct.pick(invoice, ["id", "number", "status"]),
      amount: part,
      refundable:
        kind === "payment"
          ? pipe(
              left.parts,
              Array.filter(({ invoiceId }) => invoiceId === invoice.id),
              Array.map(Struct.get("amount")),
              Amount.sumAll,
              (rest) => Amount.min(rest, Amount.sumAll([invoice.paid, invoice.credit, balance])),
            )
          : Amount.zero,
    })),
    related: pipe(
      [found.refunded, found.struck, found.restored, ...refunds, ...strikes, ...restores],
      Array.filter(Predicate.isNotNull),
      Array.sortBy(Order.mapInput(Order.String, Struct.get("id"))),
      Array.map((other) => movementFrom(other, other.amount)),
    ),
    taken:
      takenAmount === null || takenIn === null || rate === null
        ? null
        : { amount: { amount: takenAmount, currency: Struct.pick(takenIn, ["code", "decimals"]) }, rate },
  } satisfies TransactionView;
});
