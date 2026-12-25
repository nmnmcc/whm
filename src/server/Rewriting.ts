/**
 * Invoices that are written anew: a copy, one that takes the place of others,
 * and a draft that becomes two. What an issued invoice says never changes, so
 * one that is wrong is replaced, and a credit note takes the old one back.
 */
import { eq, inArray } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Order, pipe, Predicate, Result, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import { charged } from "#domain/Discount";
import type { InvoiceId } from "#domain/Ids";
import type { InvoiceMerger, InvoiceReplacement, InvoiceSplit } from "#domain/Invoices";
import * as Rate from "#domain/Rate";
import * as TaxId from "#domain/TaxId";

import * as Billing from "./Billing.ts";
import * as Corrections from "./Corrections.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Holds from "./Holds.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountWording, among, auditAccount, Office } from "./Operation.ts";
import * as Taxes from "./Taxes.ts";

/** Writes a draft with the lines of an invoice. It sells nothing twice: its lines are only words and amounts. */
export const copy = Effect.fn("Rewriting.copy")(function* (id: InvoiceId) {
  const { today } = yield* Office;
  const { items, notes, purchaseOrder } = yield* Ledger.invoiceOf(id);
  const draft = yield* Invoices.raise({
    lines: pipe(
      items,
      Array.filter(({ correctionId }) => Predicate.isNull(correctionId)),
      Array.map((item) => ({ kind: "manual" as const, ...Struct.pick(item, ["amount", "description", "taxable"]) })),
    ),
    due: today,
    notes,
    purchaseOrder,
    draft: true,
    owed: true,
  });
  return draft.id;
});

/** What a line is for, and the time it pays for, which another invoice takes over. */
const subjectOf = ({ periodEnd, periodStart, ...item }: Invoices.Item) => ({
  ...Struct.pick(item, [
    "billableId",
    "domainExtraId",
    "domainId",
    "kind",
    "meterId",
    "moves",
    "serviceId",
    "upgradeId",
  ]),
  period:
    Predicate.isNull(periodStart) || Predicate.isNull(periodEnd) ? undefined : { start: periodStart, end: periodEnd },
});

/**
 * Ends an invoice that others take the place of. The time that it paid for is
 * due again until the new one is paid. Answers what it held, which is credit now.
 */
const giveUp = Effect.fnUntraced(function* (invoice: Ledger.Invoice, reason: string) {
  if (invoice.status === "paid") {
    const correctionId = yield* Corrections.creditAll(invoice, reason, "withdrawn");
    yield* Invoices.announce("CreditNoteIssued", correctionId);
    yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
    yield* Billing.dueAgain(Corrections.billedOf(invoice));
  } else {
    yield* Invoices.withdraw(invoice, "withdrawn", reason);
  }
  return Ledger.heldBy(invoice);
});

/** Has everything that names the old invoices name the new one. */
const refer = Effect.fnUntraced(function* (old: ReadonlyArray<Ledger.Invoice>, id: InvoiceId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { commissions, invoices, orders, quotes } = tables;
  const ids = Array.map(old, Struct.get("id"));
  yield* writer.update(invoices).set({ replacedById: id }).where(inArray(invoices.id, ids));
  yield* writer.update(orders).set({ invoiceId: id }).where(inArray(orders.invoiceId, ids));
  yield* writer.update(quotes).set({ invoiceId: id }).where(inArray(quotes.invoiceId, ids));
  yield* writer.update(quotes).set({ depositInvoiceId: id }).where(inArray(quotes.depositInvoiceId, ids));
  // Each referral earns once for an invoice, also if it has earned for several of the old ones.
  const earned = read
    .selectDistinctOn([commissions.referralId], { id: commissions.id })
    .from(commissions)
    .where(inArray(commissions.invoiceId, ids))
    .orderBy(commissions.referralId, commissions.maturesOn, commissions.id);
  yield* writer.update(commissions).set({ invoiceId: id }).where(inArray(commissions.id, earned));
});

/** Issues an invoice in place of others, and pays it with what they held. */
const replaceAll = Effect.fnUntraced(function* (
  old: Array.NonEmptyReadonlyArray<Ledger.Invoice>,
  bill: Pick<Invoices.Bill, "due" | "lines" | "notes" | "purchaseOrder">,
  reason: string,
) {
  const writer = yield* Writer;
  const { messages } = yield* accountWording;
  const held = yield* Effect.forEach(old, (invoice) =>
    giveUp(invoice, reason === "" ? messages.invoice.replaced : reason),
  );
  const draft = yield* Invoices.raise({
    ...bill,
    draft: true,
    // Nobody is charged for something that they only ordered, so all of it has to be owed.
    owed: Array.every(old, ({ owed }) => owed),
    gateway: old[0].gateway ?? undefined,
  });
  yield* writer
    .update(tables.invoices)
    .set({ lateFeeAdded: Array.some(old, ({ lateFeeAdded }) => lateFeeAdded) })
    .where(eq(tables.invoices.id, draft.id));
  yield* refer(old, draft.id);
  const invoice = yield* Invoices.publish(draft.id, true, Amount.sumAll(held));
  yield* Effect.forEach(
    old,
    (each) => auditAccount({ _tag: "InvoiceReplaced", ...Ledger.reference(each), by: Ledger.nameOf(invoice) }),
    { discard: true },
  );
  return invoice.id;
});

/**
 * Settles the invoices with taxes that only waited for an authority to confirm the number of their buyer, once it has
 * answered. With the number confirmed they are issued again without the taxes, and what was paid beyond that is credit
 * from then on. One that is on hold goes on waiting until it is not. All others keep the taxes for good.
 */
export const relieve = Effect.fn("Rewriting.relieve")(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { messages } = yield* accountWording;
  const { relief, taxes } = yield* Taxes.ofAccount(customer);
  const waiting = yield* writer.query.invoices.findMany({
    where: { customerId: customer.id, awaitsTaxId: true },
    with: Ledger.withLines,
    orderBy: { id: "asc" },
  });
  const [relieved, kept] = Array.partition(waiting, (invoice) =>
    // They may have moved in the meantime, or entered another number.
    taxes.reverseCharge &&
    TaxId.read(invoice.buyer.taxId).pipe(Option.exists(({ text }) => text === customer.confirmedTaxId)) &&
    (invoice.status === "unpaid" || invoice.status === "paid") &&
    Amount.sum(invoice.tax1, invoice.tax2) > 0 &&
    Ledger.fundsOf(invoice) === 0
      ? Result.succeed(invoice)
      : Result.fail(invoice.id),
  );
  if (Array.isReadonlyArrayNonEmpty(kept)) {
    yield* writer.update(tables.invoices).set({ awaitsTaxId: false }).where(inArray(tables.invoices.id, kept));
  }
  yield* Effect.forEach(
    Array.filter(relieved, ({ hold }) => hold === null),
    (invoice) =>
      replaceAll(
        [invoice],
        {
          due: invoice.dueOn,
          lines: Array.map(Corrections.billedOf(invoice), (item) => ({
            ...subjectOf(item),
            ...Struct.pick(item, ["description", "taxable"]),
            amount: charged(restOf(item), { discount: Rate.zero, relief }, item),
          })),
          ...Struct.pick(invoice, ["notes", "purchaseOrder"]),
        },
        messages.invoice.taxIdConfirmed,
      ),
    { discard: true },
  );
});

/**
 * Issues an invoice again as it should have been, with the taxes and the
 * address of today. What was paid for the old one pays the new one.
 */
export const replace = Effect.fn("Rewriting.replace")(function* (
  id: InvoiceId,
  { due, lines, notes, reason }: InvoiceReplacement,
) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (!invoice.isFinal) return yield* Ledger.refuse("invoice_not_final");
  if (invoice.status !== "unpaid" && invoice.status !== "paid") return yield* Ledger.refuse("invoice_not_unpaid");
  if (invoice.status === "paid" && Ledger.fundsOf(invoice) > 0) return yield* Ledger.refuse("invoice_sells_credit");
  yield* Holds.refuseHeld(invoice);
  const billed = Corrections.billedOf(invoice);
  const written = yield* Effect.forEach(
    lines,
    Effect.fnUntraced(function* ({ id: lineId, ...content }) {
      if (lineId === undefined) return { kind: "manual" as const, ...content };
      return { ...subjectOf(yield* among(billed, lineId)), ...content };
    }),
  );
  const newId = yield* replaceAll(
    [invoice],
    { due, lines: written, notes, purchaseOrder: invoice.purchaseOrder },
    reason,
  );
  const kept = HashSet.fromIterable(Array.map(lines, Struct.get("id")));
  yield* Billing.rebillAll(Array.filter(billed, (item) => !HashSet.has(kept, item.id)));
  return newId;
});

/** Makes one invoice of several that are unpaid. It is due as early as the first of them was. */
export const merge = Effect.fn("Rewriting.merge")(function* ({ invoices: ids }: InvoiceMerger) {
  const old = yield* Effect.forEach(Array.sort(ids, Order.String), Ledger.invoiceOf);
  if (!Array.isReadonlyArrayNonEmpty(old) || !Array.every(old, ({ status }) => status === "unpaid")) {
    return yield* Ledger.refuse("invoice_not_unpaid");
  }
  yield* Effect.forEach(old, Holds.refuseHeld, { discard: true });
  const lines = pipe(
    old,
    Array.flatMap(Corrections.billedOf),
    Array.map((item) => ({
      ...subjectOf(item),
      ...Struct.pick(item, ["description", "taxable"]),
      amount: restOf(item),
    })),
  );
  const joined = (what: "notes" | "purchaseOrder", between: string) =>
    pipe(old, Array.map(Struct.get(what)), Array.filter(String.isNonEmpty), Array.dedupe, Array.join(between));
  const due = Array.reduce(old, old[0].dueOn, (day, { dueOn }) => CalendarDate.min(day, dueOn));
  const notes = joined("notes", "\n");
  return yield* replaceAll(old, { due, lines, notes, purchaseOrder: joined("purchaseOrder", ", ") }, "");
});

/** Moves chosen lines of a draft to a draft of their own. */
export const split = Effect.fn("Rewriting.split")(function* (id: InvoiceId, { lines }: InvoiceSplit) {
  const writer = yield* Writer;
  const draft = yield* Ledger.invoiceOf(id);
  if (draft.status !== "draft") return yield* Ledger.refuse("invoice_not_draft");
  yield* Effect.forEach(lines, (line) => among(draft.items, line), { discard: true });
  if (lines.length === draft.items.length) return yield* Ledger.refuse("draft_keeps_no_line");
  const other = yield* Invoices.raise({
    lines: [],
    due: draft.dueOn,
    notes: draft.notes,
    purchaseOrder: draft.purchaseOrder,
    gateway: draft.gateway ?? undefined,
    draft: true,
    owed: draft.owed,
  });
  yield* writer
    .update(tables.invoiceItems)
    .set({ invoiceId: other.id })
    .where(inArray(tables.invoiceItems.id, [...lines]));
  yield* Effect.forEach([draft, other], Invoices.recompute, { discard: true });
  return other.id;
});
