/** Raising invoices, changing them while they are unpaid, and withdrawing them. */
import { and, desc, eq, getColumns, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { Array, Effect, Function, Option, Order, pipe, Predicate, Result, String, Struct } from "effect";

import type { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Period } from "#domain/Cycle";
import type {
  DomainExtraId,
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

import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import { addressLines } from "./Places.ts";
import type { Wording } from "./Wording.ts";

/** What a line is for. Its kind says what it names. */
type Subject =
  | { readonly kind: "service" | "setup" | "promo"; readonly serviceId: ServiceId }
  | { readonly kind: "addon"; readonly serviceAddonId: ServiceAddonId }
  | {
      readonly kind: "domain_register" | "domain_transfer" | "domain_renew" | "domain_late";
      readonly domainId: DomainId;
    }
  | { readonly kind: "domain_extra"; readonly domainExtraId: DomainExtraId }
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

/** What decides which taxes someone pays. */
interface Taxed {
  readonly address: Pick<Address, "area" | "country"> | null;
  readonly taxExempt: boolean;
}

/** The taxes someone pays: on each level those of the most specific rule for their place. */
export const taxPolicy = Effect.fn("Invoices.taxPolicy")(function* (
  { address, taxExempt }: Taxed,
  { translate }: Wording,
) {
  const { settings } = yield* Office;
  const { read } = yield* Database;
  const rules = tables.taxRules;
  const found =
    settings.taxes && !taxExempt
      ? yield* read
          .selectDistinctOn([rules.level], getColumns(rules))
          .from(rules)
          .where(
            and(
              or(isNull(rules.country), sql`${rules.country} = ${address?.country ?? null}`),
              or(isNull(rules.area), sql`lower(${rules.area}) = lower(${address?.area ?? null})`),
            ),
          )
          .orderBy(rules.level, sql`${rules.area} is null`, sql`${rules.country} is null`, desc(rules.id))
      : [];
  const level = (number: number) =>
    pipe(
      Array.findFirst(found, (rule) => rule.level === number),
      Option.match({
        onNone: () => ({ name: "", rate: Rate.zero }),
        onSome: ({ name, rate }) => ({ name: translate(name), rate }),
      }),
    );
  return {
    tax1: level(1),
    tax2: level(2),
    compound: settings.taxCompound,
    inclusive: settings.taxInclusive,
  } satisfies Tax.Policy;
});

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
export const buyerOf = ({
  address,
  company,
  name,
  taxId,
}: Pick<Prospect, "address" | "company" | "name" | "taxId">): Party => ({
  name,
  company,
  taxId,
  country: address?.country ?? null,
  address: Predicate.isNull(address) ? [] : addressLines(address),
});

const parties = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return { seller: sellerOf(settings), buyer: buyerOf(customer) };
});

/** Raises an invoice. One that costs nothing is paid at once. */
export const raise = Effect.fn("Invoices.raise")(function* (bill: Bill) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const wording = yield* accountWording;
  const policy = yield* taxPolicy(customer, wording);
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
  invoice: Pick<Ledger.Invoice, "tax1Name" | "tax1Rate" | "tax2Name" | "tax2Rate" | "taxCompound" | "taxInclusive">,
): Tax.Policy => ({
  tax1: { name: invoice.tax1Name, rate: invoice.tax1Rate },
  tax2: { name: invoice.tax2Name, rate: invoice.tax2Rate },
  compound: invoice.taxCompound,
  inclusive: invoice.taxInclusive,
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

/** An order of nothing but renewals is over together with the invoice for them. */
const dropOrder = Effect.fnUntraced(function* (id: OrderId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { orders } = tables;
  const order = yield* read.query.orders.findFirst({
    where: { id, status: "pending", NOT: { OR: [{ services: true }, { addons: true }, { domains: true }] } },
  });
  if (order === undefined) return;
  yield* writer.update(orders).set({ status: "cancelled" }).where(eq(orders.id, id));
  yield* auditAccount({ _tag: "OrderCancelled", orderId: id, order: order.number });
});

/** Withdraws an invoice. What was paid for it becomes credit. */
export const cancel = Effect.fn("Invoices.cancel")(function* (invoice: Ledger.Invoice) {
  const { orderId } = invoice;
  const cancelled = yield* withdraw(invoice, false);
  if (Predicate.isNotNull(orderId)) yield* dropOrder(orderId);
  return cancelled;
});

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

/** Adds the fee for paying late to an unpaid invoice, once. */
export const addLateFee = Effect.fn("Invoices.addLateFee")(function* (id: InvoiceId) {
  const { customer, currency } = yield* Account;
  const { settings } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (Predicate.isNull(settings.lateFee) || invoice.status !== "unpaid" || invoice.lateFeeAdded) return;
  const writer = yield* Writer;
  yield* writer.update(tables.invoices).set({ lateFeeAdded: true }).where(eq(tables.invoices.id, id));
  const amount = yield* Currencies.charge(settings.lateFee.fee, invoice.total, currency);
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
    | { readonly domainId: DomainId }
    | { readonly domainExtraId: DomainExtraId },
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
