/** Raising invoices, changing them before they are final, and taking back what is unpaid. */
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { Array, Effect, Function, Order, pipe, Predicate, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import type { Period } from "#domain/Cycle";
import { charged } from "#domain/Discount";
import type {
  BillableId,
  CorrectionId,
  DomainExtraId,
  DomainId,
  InvoiceId,
  InvoiceItemId,
  MeterId,
  OrderId,
  ServiceId,
  UpgradeId,
} from "#domain/Ids";
import type { LinePart } from "#domain/Invoices";
import type { GatewayName } from "#domain/Modules";
import { chargeDays, following } from "#domain/Pursuit";
import * as Rate from "#domain/Rate";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import type { Standing } from "#domain/Vocabulary";

import * as Corrections from "./Corrections.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Issuing from "./Issuing.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Mergers from "./Mergers.ts";
import { Account, accountMoney, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import * as Taxes from "./Taxes.ts";
import * as TaxIdStates from "./TaxIdStates.ts";
import { termsOf } from "./Terms.ts";

/** What a line is for. Its kind says what it names. */
type Subject =
  | { readonly kind: "service" | "setup" | "promo"; readonly serviceId: ServiceId; readonly moves?: true }
  | {
      readonly kind: "domain_register" | "domain_transfer" | "domain_renew" | "domain_late";
      readonly domainId: DomainId;
    }
  | { readonly kind: "domain_extra"; readonly domainExtraId: DomainExtraId }
  | { readonly kind: "upgrade"; readonly upgradeId: UpgradeId }
  | { readonly kind: "usage"; readonly meterId: MeterId }
  | { readonly kind: "late_fee" | "funds" }
  | { readonly kind: "manual"; readonly billableId?: BillableId }
  // What a line of another invoice was for, whatever that is.
  | Pick<Item, "billableId" | "domainId" | "kind" | "meterId" | "moves" | "serviceId" | "upgradeId">;

/** The words and the price of a line, and the time it pays for. */
export interface Content {
  readonly description: string;
  readonly amount: Amount.Amount;
  readonly taxable: boolean;
  readonly period?: Period | undefined;
  /** How the amount comes about if that is not the price of one cycle. */
  readonly parts?: ReadonlyArray<LinePart> | undefined;
}

export type Line = Subject & Content;

export interface Bill {
  readonly lines: ReadonlyArray<Line>;
  readonly due: CalendarDate.CalendarDate;
  /** The order that this is the first payment of. */
  readonly orderId?: OrderId | undefined;
  /** How the customer wants to pay. */
  readonly gateway?: GatewayName | undefined;
  readonly notes?: string | undefined;
  /** The number of the customer's own order. */
  readonly purchaseOrder?: string | undefined;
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

/** What a line says, for another invoice. */
export const contentOf = ({ amount, description, parts, periodEnd, periodStart, taxable }: Item): Content => ({
  amount,
  description,
  parts,
  taxable,
  period:
    Predicate.isNull(periodStart) || Predicate.isNull(periodEnd) ? undefined : { start: periodStart, end: periodEnd },
});

/** Whether new invoices of the account take what they can from its credit, which the customer decides, or else the operator. */
export const appliesCredit = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return customer.appliesCredit ?? settings.applyCredit;
});

/**
 * Pays an invoice from the customer's credit as far as it goes, if that is
 * wanted for all. What is meant for this invoice is used in any case.
 */
export const payFromCredit = Effect.fn("Invoices.payFromCredit")(function* (
  invoice: Ledger.Invoice,
  meant: Amount.Amount = Amount.zero,
) {
  const credit = (yield* appliesCredit) ? yield* Mergers.creditBeside(invoice) : meant;
  return yield* Ledger.useCredit(invoice, Ledger.creditFor(invoice, credit));
});

/** Pays the open invoices with the credit, the one that is due first before all others, if new ones are paid so too. */
export const payOpen = Effect.gen(function* () {
  if (!(yield* appliesCredit)) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const open = yield* writer.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    with: Ledger.withLines,
    orderBy: { dueOn: "asc", id: "asc" },
  });
  yield* Effect.forEach(open, (invoice) => payFromCredit(invoice), { discard: true });
});

/** Pays an invoice that was just issued from the customer's credit, and tells the customer what is left. */
const present = Effect.fn("Invoices.present")(function* (
  invoice: Ledger.Invoice,
  isAnnounced: boolean,
  meant?: Amount.Amount,
) {
  const settled = yield* payFromCredit(invoice, meant);
  if (settled.status === "unpaid" && isAnnounced) {
    yield* mailCustomer(settled.customerId, { _tag: "InvoiceCreated", invoiceId: settled.id });
  }
  return settled;
});

/**
 * Issues a draft. Where the operator wants it so, it becomes a proforma that
 * is an invoice once it is paid. One that costs nothing is paid at once.
 */
const issue = Effect.fnUntraced(function* (draft: Ledger.Invoice) {
  const { settings } = yield* Office;
  const isProforma = Predicate.isNotNull(settings.proformaNumbers) && draft.total > 0;
  yield* (isProforma ? Issuing.propose : Issuing.issue)(draft, Corrections.policyOf(draft));
  return yield* Ledger.again(draft);
});

/** Raises an invoice, or a draft of one. */
export const raise = Effect.fn("Invoices.raise")(function* (bill: Bill) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { separateLines } = yield* termsOf(customer);
  const { taxes: policy } = yield* Taxes.ofAccount(customer);
  const { id } = yield* known(
    first(
      writer
        .insert(tables.invoices)
        .values({
          ...Tax.compute(policy, bill.lines),
          customerId: customer.id,
          owed: bill.owed === true,
          status: "draft",
          issuedOn: today,
          dueOn: CalendarDate.max(bill.due, today),
          tax1Name: policy.tax1.name,
          tax1Rate: policy.tax1.rate,
          tax2Name: policy.tax2.name,
          tax2Rate: policy.tax2.rate,
          taxCompound: policy.compound,
          taxInclusive: policy.inclusive,
          groupsLines: settings.groupLines && !separateLines,
          taxPerLine: policy.perLine,
          reverseCharge: policy.reverseCharge,
          awaitsTaxId: (yield* TaxIdStates.ofPayer)?.state === "awaited",
          gateway: bill.gateway ?? null,
          language: customer.language,
          ...(yield* Issuing.parties),
          notes: bill.notes ?? "",
          purchaseOrder: bill.purchaseOrder ?? "",
        })
        .returning({ id: tables.invoices.id }),
    ),
  );
  yield* addLines(id, bill.lines);
  if (bill.orderId !== undefined) {
    yield* writer.update(tables.orders).set({ invoiceId: id }).where(eq(tables.orders.id, bill.orderId));
  }
  const draft = yield* Ledger.again({ id });
  const total = yield* accountMoney(draft.total);
  if (bill.draft === true) {
    yield* auditAccount({ _tag: "DraftCreated", invoiceId: id, total });
    return yield* Issuing.fillIn(draft);
  }
  const invoice = yield* issue(draft);
  yield* auditAccount({ _tag: "InvoiceCreated", ...Ledger.reference(invoice), total });
  return yield* present(invoice, bill.announce === true);
});

/** Raises an invoice that becomes credit when it is paid. Customers who buy it pay at once, and need no mail about it. */
export const sellCredit = Effect.fn("Invoices.sellCredit")(function* (amount: Amount.Amount, announce: boolean) {
  if (amount <= 0) return yield* Ledger.refuse("amount_not_positive");
  const { today } = yield* Office;
  const { messages } = yield* accountWording;
  return yield* raise({
    lines: [{ kind: "funds", description: messages.invoice.funds, amount, taxable: false }],
    due: today,
    announce,
  });
});

/** Issues a draft. Credit can be meant for it. */
export const publish = Effect.fn("Invoices.publish")(function* (
  id: InvoiceId,
  isAnnounced: boolean,
  meant?: Amount.Amount,
) {
  const draft = yield* Ledger.invoiceOf(id);
  if (draft.status !== "draft") return yield* Ledger.refuse("invoice_not_draft");
  const invoice = yield* issue(draft);
  yield* auditAccount({ _tag: "InvoiceIssued", ...Ledger.reference(invoice) });
  return yield* present(invoice, isAnnounced, meant);
});

/** Makes the totals of a draft or proforma those of its lines, which have changed, and settles it. */
export const recompute = Effect.fn("Invoices.recompute")(function* (changed: Pick<Ledger.Invoice, "id">) {
  const writer = yield* Writer;
  const invoice = yield* Ledger.again(changed);
  yield* writer
    .update(tables.invoices)
    .set(Tax.compute(Corrections.policyOf(invoice), invoice.items))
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

/** Changes a draft or a proforma, which may be paid then. What an invoice says is final. */
export const edit = Effect.fn("Invoices.edit")(function* ({ id, due, notes, lines }: Edit) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.isFinal) return yield* Ledger.refuse("invoices_final");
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

/** Gives the customer more time to pay. What the invoice says stays as it is. */
export const defer = Effect.fn("Invoices.defer")(function* (id: InvoiceId, due: CalendarDate.CalendarDate) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid") return yield* Ledger.refuse("invoice_not_unpaid");
  if (due < CalendarDate.max(invoice.dueAsIssued ?? today, today)) return yield* Ledger.refuse("due_too_early");
  yield* Ledger.extend(invoice, due);
  return yield* auditAccount({ _tag: "InvoiceDeferred", ...Ledger.reference(invoice), due });
});

/** Chooses how an invoice that is not paid yet is to be paid. */
export const chooseWay = Effect.fn("Invoices.chooseWay")(function* (id: InvoiceId, gateway: GatewayName | null) {
  const writer = yield* Writer;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid" && invoice.status !== "draft") return yield* Ledger.refuse("invoice_not_unpaid");
  yield* writer.update(tables.invoices).set({ gateway }).where(eq(tables.invoices.id, id));
  return yield* auditAccount({ _tag: "InvoiceWayChosen", ...Ledger.reference(invoice), gateway: gateway ?? "" });
});

export type Item = Ledger.Invoice["items"][number];

/** What becomes of the lines that are withdrawn. */
type Fate = Exclude<Standing, "billed">;

/** Sends the customer a correction, which is a document for the books. */
export const announce = (_tag: "CreditNoteIssued" | "DebitNoteIssued", correctionId: CorrectionId) =>
  Effect.flatMap(Account, ({ customer }) => mailCustomer(customer.id, { _tag, correctionId }));

/** Withdraws a draft or a proforma, which are in no books. */
const discard = Effect.fnUntraced(function* (invoice: Ledger.Invoice, fate: Fate) {
  const writer = yield* Writer;
  const { invoiceItems: items, invoices } = tables;
  yield* writer.update(items).set({ standing: fate }).where(eq(items.invoiceId, invoice.id));
  yield* writer.update(invoices).set({ status: "cancelled", hold: null }).where(eq(invoices.id, invoice.id));
  yield* auditAccount(
    invoice.status === "draft"
      ? { _tag: "DraftCancelled", invoiceId: invoice.id }
      : { _tag: "InvoiceCancelled", ...Ledger.reference(invoice) },
  );
});

/** An order of nothing but renewals is over together with the invoice for them. */
const dropOrders = Effect.fnUntraced(function* (invoiceId: InvoiceId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { orders } = tables;
  const dropped = yield* read.query.orders.findMany({
    where: { invoiceId, status: "pending", NOT: { OR: [{ services: true }, { domains: true }] } },
    columns: { id: true, number: true },
  });
  yield* Effect.forEach(
    dropped,
    ({ id, number }) =>
      Effect.andThen(
        writer.update(orders).set({ status: "cancelled" }).where(eq(orders.id, id)),
        auditAccount({ _tag: "OrderCancelled", orderId: id, order: number }),
      ),
    { discard: true },
  );
});

/**
 * Withdraws an unpaid invoice: one with a number of the books with a credit
 * note. What was paid for it becomes credit.
 */
export const withdraw = Effect.fn("Invoices.withdraw")(function* (invoice: Ledger.Invoice, fate: Fate, reason: string) {
  if (!isOpen(invoice)) return yield* Ledger.refuse("invoice_not_unpaid");
  if (invoice.isFinal) yield* announce("CreditNoteIssued", yield* Corrections.creditAll(invoice, reason, fate));
  else yield* discard(invoice, fate);
  yield* dropOrders(invoice.id);
  return yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceCancelled");
});

/** Withdraws an invoice for which nothing was ever paid. */
export const giveUp = Effect.fn("Invoices.giveUp")(function* (id: InvoiceId) {
  const { messages } = yield* accountWording;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid" || Predicate.isNotNull(invoice.hold) || Ledger.heldBy(invoice) !== 0) return;
  yield* withdraw(invoice, "withdrawn", messages.invoice.neverPaid);
});

/** Whether an invoice is for nothing but some lines. A fee for paying late falls with the debt it was raised on. */
export const isOnlyFor = (invoice: Pick<Ledger.Invoice, "items">, lines: ReadonlyArray<Pick<Item, "id">>): boolean =>
  Array.every(
    Corrections.billedOf(invoice),
    (item) => item.kind === "late_fee" || Array.some(lines, ({ id }) => id === item.id),
  );

/**
 * Takes lines off the unpaid invoices they are on, with a credit note where
 * there is an invoice already.
 */
export const unbill = Effect.fn("Invoices.unbill")(function* (lines: ReadonlyArray<Item>, reason: string) {
  const writer = yield* Writer;
  const ids = new Set(Array.map(lines, Struct.get("id")));
  const invoices = Array.sort(new Set(Array.map(lines, Struct.get("invoiceId"))), Order.String);
  yield* Effect.forEach(
    invoices,
    Effect.fnUntraced(function* (id) {
      const invoice = yield* Ledger.again({ id });
      if (isOnlyFor(invoice, lines)) return yield* withdraw(invoice, "withdrawn", reason);
      if (!invoice.isFinal) {
        yield* writer
          .delete(tables.invoiceItems)
          .where(and(eq(tables.invoiceItems.invoiceId, id), inArray(tables.invoiceItems.id, [...ids])));
        yield* auditAccount({ _tag: "InvoiceReduced", ...Ledger.reference(invoice) });
        return yield* recompute(invoice);
      }
      const taken = Array.map(
        Array.filter(Corrections.billedOf(invoice), (item) => ids.has(item.id)),
        (item) => ({ item, amount: restOf(item) }),
      );
      yield* announce("CreditNoteIssued", yield* Corrections.credit(invoice, taken, reason, "withdrawn"));
      return yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
    }),
    { discard: true },
  );
});

/**
 * The fee for paying an invoice late. A share is one of what the customer pays,
 * and at least the minimum. A fixed one is a price as in the list, and may
 * contain a tax that the customer does not pay.
 */
const lateFeeOf = Effect.fnUntraced(function* (
  { fee, minimum }: NonNullable<Settings["lateFee"]>,
  invoice: Ledger.Invoice,
) {
  const { currency } = yield* Account;
  const { settings } = yield* Office;
  const amount = yield* Currencies.charge(fee, invoice.payable, currency);
  if (fee._tag === "Share") {
    return minimum === null ? amount : Amount.max(amount, yield* Currencies.local(minimum, currency));
  }
  const { reliefFor } = yield* Taxes.now;
  const terms = { discount: Rate.zero, relief: reliefFor(Corrections.policyOf(invoice)) };
  return charged(amount, terms, { taxable: settings.taxLateFees });
});

/** Adds the fee for paying late to what is unpaid, once. */
export const addLateFee = Effect.fn("Invoices.addLateFee")(function* (id: InvoiceId) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  const isPursued = invoice.status === "unpaid" && Predicate.isNull(invoice.hold);
  if (Predicate.isNull(settings.lateFee) || !isPursued || invoice.lateFeeAdded) return;
  const writer = yield* Writer;
  yield* writer.update(tables.invoices).set({ lateFeeAdded: true }).where(eq(tables.invoices.id, id));
  const amount = yield* lateFeeOf(settings.lateFee, invoice);
  if (amount <= 0 || customer.lateFeeExempt) return;
  const { messages } = yield* accountWording;
  const line = {
    kind: "late_fee",
    description: messages.invoice.lateFee,
    amount,
    taxable: settings.taxLateFees,
  } as const;
  yield* auditAccount({ _tag: "LateFeeAdded", ...Ledger.reference(invoice), fee: yield* accountMoney(amount) });
  if (invoice.isFinal) {
    // The invoice is overdue already, so the fee is due at once.
    yield* announce("DebitNoteIssued", yield* Corrections.debit(invoice, [line], messages.invoice.paidLate, today));
  } else {
    yield* addLines(id, [line]);
    yield* recompute(invoice);
  }
});

/** The lines whose time the customer has: those that are paid, and those that were waived. */
export const settled = {
  OR: [{ standing: "billed" as const, invoice: { status: "paid" as const } }, { standing: "waived" as const }],
};

/** The lines that somebody has to pay. */
export const unpaid = { standing: "billed" as const, invoice: { status: "unpaid" as const } };

/** The day on which an invoice is charged next by itself, if something is kept to charge. */
export const nextCharge = (
  { chargesTried, dueOn, hold, owed }: Pick<Ledger.Invoice, "chargesTried" | "dueOn" | "hold" | "owed">,
  { settings, today }: Pick<Office["Service"], "settings" | "today">,
): CalendarDate.CalendarDate | null => {
  const day = following(chargeDays(dueOn, settings), chargesTried);
  if (day === null || !owed) return null;
  if (hold?._tag === "Postponed") return CalendarDate.addDays(hold.until, 1);
  return Predicate.isNotNull(hold) ? null : CalendarDate.max(today, day);
};

/** What can be renewed. */
export type Renewable = { readonly serviceId: ServiceId } | { readonly domainId: DomainId };

/** Whether an invoice for something waits for its payment. */
export const isOwed = Effect.fn("Invoices.isOwed")(function* (what: Renewable) {
  const { read } = yield* Database;
  const line = yield* read.query.invoiceItems.findFirst({ where: { ...what, ...unpaid }, columns: { id: true } });
  return Predicate.isNotUndefined(line);
});

/** Whether an invoice is for something that is paid or still can be. */
export const isBilled = Effect.fn("Invoices.isBilled")(function* (what: Renewable) {
  const { read } = yield* Database;
  const line = yield* read.query.invoiceItems.findFirst({
    where: { ...what, standing: "billed", invoice: { status: { in: ["draft", "unpaid", "paid"] } } },
    columns: { id: true },
  });
  return line !== undefined;
});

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
  what: Renewable,
  nextDue: CalendarDate.CalendarDate | null,
  periods: ReadonlyArray<Period>,
) {
  const { read } = yield* Database;
  const lines = yield* read.query.invoiceItems.findMany({
    where: {
      ...what,
      periodStart: { in: Array.map(periods, Struct.get("start")) },
      OR: [unpaid, { AND: [settled, nextDue === null ? {} : { periodStart: { gt: nextDue } }] }],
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
