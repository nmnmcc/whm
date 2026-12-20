/** Raising invoices, changing them while they are unpaid, and withdrawing them. */
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Array, Effect, Function, Order, pipe, Predicate, Result, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Charge } from "#domain/Charge";
import type { Period } from "#domain/Cycle";
import { charged } from "#domain/Discount";
import type {
  ContactId,
  DomainId,
  InvoiceId,
  InvoiceItemId,
  OrderId,
  ServiceAddonId,
  ServiceId,
  UpgradeId,
} from "#domain/Ids";
import type { Party } from "#domain/Party";
import type { Prospect } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import type { Taxed } from "#domain/TaxRules";

import * as Currencies from "./Currencies.ts";
import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import { addressLines } from "./Places.ts";
import * as Taxes from "./Taxes.ts";

/** What a line is for. Its kind says what it names. */
type Subject =
  | { readonly kind: "service" | "setup" | "promo"; readonly serviceId: ServiceId }
  | { readonly kind: "addon"; readonly serviceAddonId: ServiceAddonId }
  | { readonly kind: "domain_register" | "domain_transfer" | "domain_renew"; readonly domainId: DomainId }
  | { readonly kind: "upgrade"; readonly upgradeId: UpgradeId }
  | { readonly kind: "late_fee" | "funds" | "manual" };

/** The words and the price of a line, and the time it pays for. */
export interface Content {
  readonly description: string;
  readonly amount: Amount.Amount;
  readonly taxable: boolean;
  readonly period?: Period | undefined;
}

export type Line = Subject & Content;

export interface Bill {
  readonly lines: ReadonlyArray<Line>;
  readonly due: CalendarDate.CalendarDate;
  /** The order that this is the first payment of. */
  readonly orderId?: OrderId | undefined;
  /** How the customer wants to pay. */
  readonly gateway?: string | undefined;
  readonly notes?: string | undefined;
  /** A draft has no number, and only staff see it. */
  readonly draft?: boolean | undefined;
  /** Whether the customer owes it even without paying it, as for a renewal. */
  readonly owed?: boolean | undefined;
  /** Whether the customer gets a mail about what is left to pay. */
  readonly announce?: boolean | undefined;
}

const addLines = Effect.fn("Invoices.addLines")(function* (invoiceId: InvoiceId, lines: ReadonlyArray<Line>) {
  if (!Array.isReadonlyArrayNonEmpty(lines)) return;
  const writer = yield* Writer;
  yield* writer.insert(tables.invoiceItems).values(
    Array.map(lines, ({ period, ...line }) => ({
      ...line,
      invoiceId,
      periodStart: period?.start ?? null,
      periodEnd: period?.end ?? null,
    })),
  );
});

/** Takes the next invoice number. The counter stays locked until the transaction ends, so that there are no gaps. */
const nextNumber = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const { last } = yield* known(
    first(
      writer
        .insert(tables.counters)
        .values({ name: "invoice", last: 1 })
        .onConflictDoUpdate({ target: tables.counters.name, set: { last: sql`${tables.counters.last} + 1` } })
        .returning({ last: tables.counters.last }),
    ),
  );
  return `${settings.invoicePrefix}${last}`;
});

/** Pays an invoice that was just issued from the customer's credit, and tells the customer what is left. */
const present = Effect.fn("Invoices.present")(function* (invoice: Ledger.Invoice, announce: boolean) {
  const { settings } = yield* Office;
  const credit = settings.applyCredit ? Ledger.creditFor(invoice, yield* Ledger.creditNow) : Amount.zero;
  const settled = yield* Ledger.useCredit(invoice, credit);
  if (settled.status === "unpaid" && announce) {
    yield* mailCustomer(settled.customerId, { _tag: "InvoiceCreated", invoiceId: settled.id });
  }
  return settled;
});

/** The operator as a document names them now. */
export const sellerOf = (settings: Settings): Party => ({
  name: settings.companyName,
  company: "",
  taxId: settings.companyTaxId,
  country: settings.companyCountry,
  address: Array.fromIterable(String.linesIterator(settings.companyAddress)),
});

/** Whoever buys, as a document names them now. */
export const buyerOf = ({ address, company, name, taxId }: Payer): Party => ({
  name,
  company,
  taxId,
  country: address?.country ?? null,
  address: Predicate.isNull(address) ? [] : addressLines(address),
});

type Payer = Pick<Prospect, "address" | "company" | "name" | "taxId">;

/** Who pays for an account, and owes the taxes of their place: its customer, or the contact to whom invoices are written. */
export const payerOf = Effect.fn("Invoices.payerOf")(function* ({
  address,
  company,
  name,
  payerId,
  taxId,
}: Payer & { readonly payerId: ContactId | null }): Effect.fn.Return<Payer, Failure, Database> {
  if (Predicate.isNull(payerId)) return { address, company, name, taxId };
  const { read } = yield* Database;
  return yield* known(
    read.query.contacts.findFirst({
      where: { id: payerId },
      columns: { address: true, company: true, name: true, taxId: true },
    }),
  );
});

/**
 * The taxes of an account follow whoever pays for it. The number of a contact
 * who pays counts as confirmed if it is the one that was confirmed for the account.
 */
export const taxesOf = Effect.fn("Invoices.taxesOf")(function* (
  customer: Payer & Pick<Taxed, "confirmedTaxId" | "taxExempt"> & { readonly payerId: ContactId | null },
) {
  const { address, taxId } = yield* payerOf(customer);
  return yield* Taxes.of({ ...customer, address, taxId });
});

const parties = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return { seller: sellerOf(settings), buyer: buyerOf(yield* payerOf(customer)) };
});

/** Raises an invoice. One that costs nothing is paid at once. */
export const raise = Effect.fn("Invoices.raise")(function* (bill: Bill) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { taxes: policy } = yield* taxesOf(customer);
  const draft = bill.draft === true;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.invoices)
        .values({
          ...Tax.compute(policy, bill.lines),
          customerId: customer.id,
          owed: bill.owed === true,
          number: draft ? null : yield* nextNumber,
          status: draft ? "draft" : "unpaid",
          issuedOn: today,
          dueOn: CalendarDate.max(bill.due, today),
          tax1Name: policy.tax1.name,
          tax1Rate: policy.tax1.rate,
          tax2Name: policy.tax2.name,
          tax2Rate: policy.tax2.rate,
          taxCompound: policy.compound,
          taxInclusive: policy.inclusive,
          taxPerLine: policy.perLine,
          reverseCharge: policy.reverseCharge,
          orderId: bill.orderId ?? null,
          gateway: bill.gateway ?? null,
          language: customer.language,
          ...(yield* parties),
          notes: bill.notes ?? "",
        })
        .returning({ id: tables.invoices.id }),
    ),
  );
  yield* addLines(id, bill.lines);
  const invoice = yield* Ledger.again({ id });
  const total = yield* accountMoney(invoice.total);
  yield* auditAccount(
    draft
      ? { _tag: "DraftCreated", invoiceId: id, total }
      : { _tag: "InvoiceCreated", ...Ledger.reference(invoice), total },
  );
  return draft ? invoice : yield* present(invoice, bill.announce === true);
});

/** Raises an invoice that becomes credit when it is paid. */
export const sellCredit = Effect.fn("Invoices.sellCredit")(function* (amount: Amount.Amount) {
  if (amount <= 0) return yield* Ledger.refuse("amount_not_positive");
  const { today } = yield* Office;
  const { messages } = yield* accountWording;
  return yield* raise({
    lines: [{ kind: "funds", description: messages.invoice.funds, amount, taxable: false }],
    due: today,
  });
});

/** Issues a draft. */
export const publish = Effect.fn("Invoices.publish")(function* (id: InvoiceId, announce: boolean) {
  const draft = yield* Ledger.invoiceOf(id);
  if (draft.status !== "draft") return yield* Ledger.refuse("invoice_not_draft");
  const writer = yield* Writer;
  const { today } = yield* Office;
  const number = yield* nextNumber;
  yield* writer
    .update(tables.invoices)
    .set({
      ...(yield* parties),
      number,
      status: "unpaid",
      issuedOn: today,
      dueOn: CalendarDate.max(draft.dueOn, today),
    })
    .where(eq(tables.invoices.id, id));
  yield* auditAccount({ _tag: "InvoiceIssued", invoiceId: id, invoice: number });
  return yield* present(yield* Ledger.again(draft), announce);
});

/** The taxes as they were when the invoice was raised. */
export const policyOf = (
  invoice: Pick<
    Ledger.Invoice,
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

/** Makes the totals those of the lines, which have changed, and settles the invoice. */
const recompute = Effect.fn("Invoices.recompute")(function* (changed: Pick<Ledger.Invoice, "id">) {
  const writer = yield* Writer;
  const invoice = yield* Ledger.again(changed);
  yield* writer
    .update(tables.invoices)
    .set(Tax.compute(policyOf(invoice), invoice.items))
    .where(eq(tables.invoices.id, invoice.id));
  return yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
});

const isOpen = ({ status }: Pick<Ledger.Invoice, "status">) => status === "unpaid" || status === "draft";

export interface Edit {
  readonly id: InvoiceId;
  readonly due: CalendarDate.CalendarDate;
  readonly notes: string;
  /** The lines as they shall be. One with an ID is a line that the invoice has. */
  readonly lines: ReadonlyArray<Omit<Content, "period"> & { readonly id?: InvoiceItemId | undefined }>;
}

/** Changes an invoice that is not paid yet, which may be paid then. */
export const edit = Effect.fn("Invoices.edit")(function* ({ id, due, notes, lines }: Edit) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (!isOpen(invoice)) return yield* Ledger.refuse("invoice_not_unpaid");
  const writer = yield* Writer;
  const items = tables.invoiceItems;
  const kept = Array.filterMap(lines, ({ id: lineId, ...content }) =>
    lineId === undefined ? Result.failVoid : Result.succeed({ id: lineId, content }),
  );
  yield* writer
    .delete(items)
    .where(and(eq(items.invoiceId, id), notInArray(items.id, Array.map(kept, Struct.get("id")))));
  yield* Effect.forEach(
    kept,
    ({ id: lineId, content }) =>
      asked(
        first(
          writer
            .update(items)
            .set(content)
            .where(and(eq(items.invoiceId, id), eq(items.id, lineId)))
            .returning({ id: items.id }),
        ),
      ),
    { discard: true },
  );
  yield* addLines(
    id,
    Array.filterMap(lines, ({ id: lineId, ...content }) =>
      lineId === undefined ? Result.succeed({ kind: "manual" as const, ...content }) : Result.failVoid,
    ),
  );
  yield* writer.update(tables.invoices).set({ dueOn: due, notes }).where(eq(tables.invoices.id, id));
  yield* auditAccount(
    invoice.status === "draft"
      ? { _tag: "DraftEdited", invoiceId: id }
      : { _tag: "InvoiceEdited", ...Ledger.reference(invoice) },
  );
  return yield* recompute(invoice);
});

const withdraw = Effect.fn("Invoices.withdraw")(function* (invoice: Ledger.Invoice, waived: boolean) {
  if (!isOpen(invoice)) return yield* Ledger.refuse("invoice_not_unpaid");
  const writer = yield* Writer;
  yield* writer.update(tables.invoices).set({ status: "cancelled", waived }).where(eq(tables.invoices.id, invoice.id));
  yield* auditAccount(
    invoice.status === "draft"
      ? { _tag: "DraftCancelled", invoiceId: invoice.id }
      : { _tag: waived ? "InvoiceWaived" : "InvoiceCancelled", ...Ledger.reference(invoice) },
  );
  return yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceCancelled");
});

/** Withdraws an invoice. What was paid for it becomes credit. */
export const cancel = (invoice: Ledger.Invoice) => withdraw(invoice, false);

/** Withdraws an invoice, but the time that it was for counts as paid. */
export const waive = (invoice: Ledger.Invoice) => withdraw(invoice, true);

export type Item = Ledger.Invoice["items"][number];

/**
 * Takes lines off the unpaid invoices they are on. An invoice with nothing
 * else on it is cancelled whole, which keeps it readable. A fee for paying
 * late falls with the debt it was raised on.
 */
export const unbill = Effect.fn("Invoices.unbill")(function* (lines: ReadonlyArray<Item>) {
  const writer = yield* Writer;
  const ids = new Set(Array.map(lines, Struct.get("id")));
  const invoices = Array.sort(new Set(Array.map(lines, Struct.get("invoiceId"))), Order.String);
  yield* Effect.forEach(
    invoices,
    Effect.fnUntraced(function* (id) {
      const invoice = yield* Ledger.again({ id });
      if (Array.every(invoice.items, (item) => ids.has(item.id) || item.kind === "late_fee")) {
        return yield* cancel(invoice);
      }
      yield* writer
        .delete(tables.invoiceItems)
        .where(and(eq(tables.invoiceItems.invoiceId, id), inArray(tables.invoiceItems.id, [...ids])));
      yield* auditAccount({ _tag: "InvoiceReduced", ...Ledger.reference(invoice) });
      return yield* recompute(invoice);
    }),
    { discard: true },
  );
});

/**
 * The fee for paying an invoice late. A fixed one is a price as in the list,
 * and may contain a tax that the customer does not pay. A share is one of what
 * they pay.
 */
const lateFeeOf = Effect.fnUntraced(function* (fee: Charge, invoice: Ledger.Invoice) {
  const { currency } = yield* Account;
  const { settings } = yield* Office;
  const amount = yield* Currencies.charge(fee, invoice.total, currency);
  if (fee._tag === "Share") return amount;
  const { reliefFor } = yield* Taxes.now;
  const terms = { discount: Rate.zero, relief: reliefFor(policyOf(invoice)) };
  return charged(amount, terms, { taxable: settings.taxLateFees });
});

/** Adds the fee for paying late to an unpaid invoice, once. */
export const addLateFee = Effect.fn("Invoices.addLateFee")(function* (id: InvoiceId) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (Predicate.isNull(settings.lateFee) || invoice.status !== "unpaid" || invoice.lateFeeAdded) return;
  const writer = yield* Writer;
  yield* writer.update(tables.invoices).set({ lateFeeAdded: true }).where(eq(tables.invoices.id, id));
  const amount = yield* lateFeeOf(settings.lateFee.fee, invoice);
  if (amount <= 0 || customer.lateFeeExempt) return;
  const { messages } = yield* accountWording;
  yield* addLines(id, [
    { kind: "late_fee", description: messages.invoice.lateFee, amount, taxable: settings.taxLateFees },
  ]);
  yield* auditAccount({ _tag: "LateFeeAdded", ...Ledger.reference(invoice), fee: yield* accountMoney(amount) });
  yield* recompute(invoice);
});

/** The invoices whose time the customer has: those that are paid, and those that were waived. */
export const settled = { OR: [{ status: "paid" as const }, { waived: true }] };

type Paid = Pick<typeof tables.invoiceItems.$inferSelect, "periodEnd" | "periodStart">;

/**
 * The day up to which something is paid for, given the day known so far and
 * the paid lines for it. Invoices may be paid out of order: a later period
 * counts as soon as the gap before it is paid.
 */
export const paidThrough = (due: CalendarDate.CalendarDate, lines: ReadonlyArray<Paid>): CalendarDate.CalendarDate =>
  pipe(
    lines,
    Array.filterMap(({ periodStart, periodEnd }) =>
      periodStart === due && periodEnd !== null ? Result.succeed(periodEnd) : Result.failVoid,
    ),
    Array.reduce(due, CalendarDate.max),
    (end) => (end === due ? due : paidThrough(end, lines)),
  );

/** The days that something billed regularly is paid for and invoiced up to, both without the day itself. */
interface Days {
  readonly nextDue: CalendarDate.CalendarDate;
  readonly nextInvoice: CalendarDate.CalendarDate;
}

/** Moves the days over the periods that are paid. */
export const advance = ({ nextDue, nextInvoice }: Days, paid: ReadonlyArray<Paid>): Days => {
  const due = paidThrough(nextDue, paid);
  return { nextDue: due, nextInvoice: CalendarDate.max(nextInvoice, due) };
};

/**
 * Leaves out the periods that something is invoiced for already. Billing may
 * have resumed on an earlier day, because an invoice in between was
 * withdrawn. If staff have set back the day up to which something is paid,
 * what was paid from then on does not count any more.
 */
export const uninvoiced = Effect.fn("Invoices.uninvoiced")(function* (
  what:
    | { readonly serviceId: ServiceId }
    | { readonly serviceAddonId: ServiceAddonId }
    | { readonly domainId: DomainId },
  nextDue: CalendarDate.CalendarDate | null,
  periods: ReadonlyArray<Period>,
) {
  const { read } = yield* Database;
  const lines = yield* read.query.invoiceItems.findMany({
    where: {
      ...what,
      periodStart: { in: Array.map(periods, Struct.get("start")) },
      OR: [
        { invoice: { status: "unpaid" } },
        { invoice: settled, periodStart: nextDue === null ? { isNotNull: true } : { gt: nextDue } },
      ],
    },
    columns: { periodStart: true },
  });
  return Array.filter(periods, ({ start }) => !Array.some(lines, ({ periodStart }) => periodStart === start));
});

/** Where billing resumes after lines were taken off their invoices: on the first day that one of them paid for. */
export const resumeAt = (nextInvoice: CalendarDate.CalendarDate, lines: ReadonlyArray<Paid>) =>
  pipe(
    lines,
    Array.filterMap(({ periodStart }) => Result.fromNullishOr(periodStart, Function.constVoid)),
    Array.reduce(nextInvoice, CalendarDate.min),
  );
