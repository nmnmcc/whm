/**
 * Credit notes and debit notes. They are the only way to change what there is
 * to pay for an invoice that was issued, and each is a document of its own.
 * What the invoice holds then may be more or less than that, which is for the
 * ledger to settle.
 */
import { and, eq, inArray } from "drizzle-orm";
import { Array, Effect, pipe, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import * as Corrections from "#domain/Corrections";
import { Refused } from "#domain/Errors";
import * as Tax from "#domain/Tax";
import type { CorrectionKind, Standing } from "#domain/Vocabulary";

import { actingAdmin } from "./Actor.ts";
import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Electronic from "./Electronic.ts";
import { payerOf } from "./Issuing.ts";
import type { Invoice } from "./Ledger.ts";
import * as Numbers from "./Numbers.ts";
import { Account, accountMoney, auditAccount, first, known, Office } from "./Operation.ts";

type Item = Invoice["items"][number];

/** What a note does to what there is to pay: a credit note takes from it, and a debit note adds to it. */
export const changeOf = (kind: CorrectionKind, total: Amount.Amount): Amount.Amount =>
  kind === "credit_note" ? Amount.negate(total) : total;

/** The taxes as they were when the invoice was raised. */
export const policyOf = (
  invoice: Pick<
    Invoice,
    "reverseCharge" | "tax1Name" | "tax1Rate" | "tax2Name" | "tax2Rate" | "taxCompound" | "taxInclusive" | "taxPerLine"
  >,
): Tax.Policy => ({
  tax1: { name: invoice.tax1Name, rate: invoice.tax1Rate },
  tax2: { name: invoice.tax2Name, rate: invoice.tax2Rate },
  compound: invoice.taxCompound,
  inclusive: invoice.taxInclusive,
  perLine: invoice.taxPerLine,
  reverseCharge: invoice.reverseCharge,
});

/** The lines that are still billed. */
export const billedOf = ({ items }: Pick<Invoice, "items">): ReadonlyArray<Item> =>
  Array.filter(items, ({ standing }) => standing === "billed");

/** Issues a correction, described as its invoice is. What it is due by is said by a debit note alone. */
const write = Effect.fnUntraced(function* (
  invoice: Invoice,
  kind: CorrectionKind,
  totals: Tax.Totals,
  reason: string,
  lines: ReadonlyArray<Electronic.Line>,
  dueOn: CalendarDate | null,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { customer } = yield* Account;
  const number = yield* Numbers.take(kind);
  const electronic = yield* Electronic.ofCorrection(invoice, policyOf(invoice), yield* payerOf(customer), {
    kind,
    number,
    issuedOn: today,
    dueOn,
    note: reason,
    lines,
    totals,
  });
  const { id } = yield* known(
    first(
      writer
        .insert(tables.corrections)
        .values({
          ...totals,
          invoiceId: invoice.id,
          adminId: yield* actingAdmin,
          kind,
          number,
          issuedOn: today,
          reason,
          electronic,
        })
        .returning({ id: tables.corrections.id }),
    ),
  );
  yield* Electronic.orderDelivery(electronic, invoice.id, id);
  yield* auditAccount({
    _tag: kind === "credit_note" ? "CreditNoteIssued" : "DebitNoteIssued",
    invoiceId: invoice.id,
    invoice: invoice.number ?? "",
    note: number,
    total: yield* accountMoney(totals.total),
  });
  return id;
});

interface Taken {
  readonly item: Item;
  readonly amount: Amount.Amount;
}

/** What becomes of lines that are taken back whole. */
type Fate = Exclude<Standing, "billed">;

const takeBack = Effect.fnUntraced(function* (
  invoice: Invoice,
  taken: ReadonlyArray<Taken>,
  totals: Tax.Totals,
  reason: string,
  fate: Fate,
) {
  const writer = yield* Writer;
  const { invoiceItems: items, invoices } = tables;
  const lines = Array.map(taken, ({ amount, item }) => ({ ...item, amount, period: Electronic.periodOf(item) }));
  const id = yield* write(invoice, "credit_note", totals, reason, lines, null);
  yield* writer
    .insert(tables.creditedItems)
    .values(Array.map(taken, ({ amount, item }) => ({ correctionId: id, itemId: item.id, amount })));
  yield* writer
    .update(items)
    .set({ standing: fate })
    .where(
      and(
        inArray(
          items.id,
          Array.map(taken, ({ item }) => item.id),
        ),
        eq(items.credited, items.amount),
      ),
    );
  if (totals.total === invoice.payable) {
    yield* writer
      .update(invoices)
      .set({ status: invoice.status === "paid" ? "refunded" : "cancelled", hold: null })
      .where(eq(invoices.id, invoice.id));
  }
  return id;
});

const leftOf = (invoice: Invoice) => Corrections.corrected(invoice, invoice.corrections);

/** Takes back all that is left of an invoice, which ends it. */
export const creditAll = Effect.fn("Corrections.creditAll")((invoice: Invoice, reason: string, fate: Fate) =>
  takeBack(
    invoice,
    Array.map(billedOf(invoice), (item) => ({ item, amount: Corrections.restOf(item) })),
    leftOf(invoice),
    reason,
    fate,
  ),
);

/** What a credit note over some lines of an invoice comes to, whole or in part. */
export const worthOf = (invoice: Invoice, taken: ReadonlyArray<Taken>): Tax.Totals => {
  const left = leftOf(invoice);
  const takenOf = (item: Item) =>
    Amount.sumAll(
      Array.map(
        Array.filter(taken, (each) => each.item.id === item.id),
        Struct.get("amount"),
      ),
    );
  return Corrections.creditOf(
    policyOf(invoice),
    left,
    Array.map(taken, ({ amount, item }) => ({ amount, taxable: item.taxable })),
    Array.map(billedOf(invoice), (item) => ({
      amount: Amount.subtract(Corrections.restOf(item), takenOf(item)),
      taxable: item.taxable,
    })),
  );
};

/** Takes back some lines of an invoice, whole or in part. */
export const credit = Effect.fn("Corrections.credit")(function* (
  invoice: Invoice,
  taken: ReadonlyArray<Taken>,
  reason: string,
  fate: Fate,
) {
  const left = leftOf(invoice);
  const totals = worthOf(invoice, taken);
  const isAll = pipe(
    billedOf(invoice),
    // What was free has nothing that could be taken back.
    Array.filter((item) => Corrections.restOf(item) !== 0),
    Array.every((item) =>
      Array.some(taken, (each) => each.item.id === item.id && each.amount === Corrections.restOf(item)),
    ),
  );
  if (isAll || totals.total === left.total) return yield* creditAll(invoice, reason, fate);
  if (totals.total < 0 || totals.total > left.total) {
    return yield* new Refused({ rule: "correction_exceeds_invoice" });
  }
  return yield* takeBack(invoice, taken, totals, reason, fate);
});

/** Takes back an amount with its taxes, which is spread over all that is left of the invoice. */
export const creditAmount = Effect.fn("Corrections.creditAmount")(function* (
  invoice: Invoice,
  amount: Amount.Amount,
  reason: string,
) {
  const left = leftOf(invoice);
  if (amount === left.total) return yield* creditAll(invoice, reason, "withdrawn");
  const billed = billedOf(invoice);
  const { lines, totals } = Corrections.creditFor(
    amount,
    left,
    invoice.taxInclusive,
    Array.map(billed, Corrections.restOf),
  );
  return yield* takeBack(
    invoice,
    pipe(
      Array.zipWith(billed, lines, (item, part) => ({ item, amount: part })),
      Array.filter((taken) => taken.amount !== 0),
    ),
    totals,
    reason,
    "withdrawn",
  );
});

/** Adds lines to an invoice, with the taxes of the invoice. */
export const debit = Effect.fn("Corrections.debit")(function* (
  invoice: Invoice,
  lines: ReadonlyArray<Tax.Line & { readonly description: string; readonly kind: "late_fee" | "manual" }>,
  reason: string,
  dueOn: CalendarDate,
) {
  const writer = yield* Writer;
  const added = Array.map(lines, (line) => ({ ...line, fields: [], period: null }));
  const id = yield* write(invoice, "debit_note", Tax.compute(policyOf(invoice), lines), reason, added, dueOn);
  yield* writer
    .insert(tables.invoiceItems)
    .values(Array.map(lines, (line) => ({ ...line, invoiceId: invoice.id, correctionId: id })));
  return id;
});
