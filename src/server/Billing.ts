/** Invoices, payments and credit as customers and staff see them, and what staff do with them by hand. */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Order, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import {
  type CorrectionFilter,
  type CreditNoteInput,
  type DebitNoteInput,
  restOf,
  type StaffCorrectionEntry,
  type StaffCorrectionFilter,
  type TimeLeft,
} from "#domain/Corrections";
import type {
  CreditChange,
  CreditFilter,
  CreditOffer,
  CreditPurchase,
  CreditView,
  StaffCreditEntryView,
} from "#domain/Credit";
import { NotFound } from "#domain/Errors";
import { isPaying } from "#domain/Hold";
import type { ActivityId, CreditEntryId, CustomerId, InvoiceId, JointPaymentId, PayableId } from "#domain/Ids";
import type {
  InvoiceEdit,
  InvoiceFilter,
  InvoiceInput,
  InvoiceView,
  JointPaymentView,
  Owed,
  StaffInvoiceEntry,
  StaffInvoiceView,
  Withdrawal,
} from "#domain/Invoices";
import { pageOf, size } from "#domain/Page";
import { kindOf, type ReceivedPayment, type WaysToPay, type WayToPay } from "#domain/Payments";
import * as Tax from "#domain/Tax";
import type { CurrencyCode } from "#domain/Text";
import { resolve, type Translated } from "#domain/Translated";
import { shown } from "#localization/Sums";

import * as Ahead from "./Ahead.ts";
import * as Billables from "./Billables.ts";
import * as Corrections from "./Corrections.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, naming } from "./database/Search.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logs from "./Logs.ts";
import {
  Account,
  accountMoney,
  accountWording,
  among,
  asked,
  auditAccount,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Payables from "./Payables.ts";
import * as Payments from "./Payments.ts";
import { purchasesIn, ofPurchase } from "./Purchases.ts";
import { ofCustomer, ofInvoice, ofOrder } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Several from "./Several.ts";
import { movementFrom } from "./Transactions.ts";
import { wordingFor } from "./Wording.ts";

/** Runs an effect on the locked account of the customer whose invoice it is. */
export const withOwnerOf =
  (id: InvoiceId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customerId } = yield* asked(
        writer.query.invoices.findFirst({ where: { id }, columns: { customerId: true } }),
      );
      return yield* withAccount(customerId)(effect);
    });

/** Does something to each of several invoices, whose customers may be others, and answers what was refused. */
export const onEach = <A, E, R>(ids: ReadonlyArray<InvoiceId>, does: (id: InvoiceId) => Effect.Effect<A, E, R>) =>
  Several.each(ids, (id) => operation(withOwnerOf(id)(does(id))));

/** What the customer is asked for, which is nothing once an invoice is settled. */
const balanceOf = (invoice: Pick<Ledger.Invoice, "credit" | "paid" | "payable" | "status">): Amount.Amount =>
  invoice.status === "unpaid" ? Ledger.balanceOf(invoice) : Amount.zero;

/** Customers do not see what has no number yet, or never got one. */
const issued = { number: { isNotNull: true } } as const;

/** Invoices of the account as its customer sees them, the newest first. */
const select = Effect.fnUntraced(function* (
  { before, status }: InvoiceFilter,
  others: { readonly jointPayments?: { readonly id: JointPaymentId } } = {},
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.invoices.findMany({
    where: { id: after(before), customerId: customer.id, status: given(status), ...issued, ...others },
    columns: {
      id: true,
      number: true,
      status: true,
      hold: true,
      issuedOn: true,
      dueOn: true,
      isFinal: true,
      total: true,
      payable: true,
      paid: true,
      credit: true,
    },
    with: { customer: ofCustomer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

/** A line of a list, for staff. Customers get the same without themselves. */
export const entryOf = (
  invoice: Effect.Success<ReturnType<typeof select>>[number],
): Omit<StaffInvoiceEntry, keyof Ahead.Ahead> => {
  const { money: currency, ...customer } = invoice.customer;
  return {
    ...Struct.pick(invoice, ["id", "number", "status", "issuedOn", "dueOn"]),
    total: { amount: invoice.total, currency },
    balance: { amount: balanceOf(invoice), currency },
    isProforma: Predicate.isNotNull(invoice.number) && !invoice.isFinal,
    hold: invoice.hold?._tag ?? null,
    customer,
  };
};

/** The invoices of the account, the newest first. */
export const list = Effect.fn("Billing.list")(function* (filter: InvoiceFilter) {
  const found = yield* select(filter);
  return pageOf(Array.map(found, (invoice) => Struct.omit(entryOf(invoice), ["customer"])));
});

/** What the account owes: each unpaid invoice with how it is paid, and what comes if it is not. */
export const owed = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const office = yield* Office;
  const chargedFor = yield* Payments.charged;
  const found = yield* read.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid", ...issued },
    columns: {
      id: true,
      number: true,
      customerId: true,
      dueOn: true,
      hold: true,
      owed: true,
      gateway: true,
      chargesTried: true,
      payable: true,
      paid: true,
      credit: true,
    },
    with: { items: ofPurchase },
    orderBy: { dueOn: "asc", id: "asc" },
  });
  const open = Array.filter(found, ({ hold }) => !isPaying(hold));
  return {
    balance: yield* accountMoney(Amount.sumAll(Array.map(open, Ledger.balanceOf))),
    invoices: yield* Effect.forEach(
      found,
      Effect.fnUntraced(function* (invoice) {
        const day = Invoices.nextCharge(invoice, office);
        const method = chargedFor(invoice.gateway);
        return {
          ...Struct.pick(invoice, ["id", "number", "dueOn"]),
          hold: invoice.hold?._tag ?? null,
          balance: yield* accountMoney(Ledger.balanceOf(invoice)),
          about: purchasesIn(customer.id, invoice.items),
          charge: day === null || method === null ? null : { day, method },
          suspendsOn: yield* Ahead.suspensionOf(invoice),
        };
      }),
    ),
  } satisfies Owed;
}).pipe(Effect.withSpan("Billing.owed"));

const find = Effect.fnUntraced(function* (id: InvoiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.invoices.findFirst({
      where: { id, customerId: given(customerId), ...(customerId === undefined ? {} : issued) },
      with: {
        customer: { ...ofCustomer, columns: { ...ofCustomer.columns, credit: true, gateway: true } },
        orders: { ...ofOrder, orderBy: { id: "asc" } },
        replacedBy: ofInvoice,
        replaces: { ...ofInvoice, orderBy: { id: "asc" } },
        items: { orderBy: { id: "asc" } },
        corrections: { orderBy: { id: "asc" } },
        allocations: { orderBy: { transactionId: "asc" }, with: { transaction: { with: Ledger.withShares } } },
        jointPayments: { columns: { id: true }, orderBy: { id: "desc" }, limit: 1 },
      },
    }),
  );
});
type Found = Effect.Success<ReturnType<typeof find>>;

const waysFor = Effect.fnUntraced(function* (
  customer: Pick<Found["customer"], "credit" | "gateway" | "id">,
  invoices: ReadonlyArray<Parameters<typeof Ledger.creditFor>[0]>,
  currency: CurrencyCode,
) {
  const fixed = yield* Payments.fixedWayOf(invoices);
  const gateways = yield* Payments.takingIn(
    Array.filter(yield* Payments.available, (name) => fixed === null || name === fixed),
    currency,
  );
  const methods = yield* Payments.methodsOf(customer.id);
  const paying = yield* Payments.payingWays;
  // An invoice proposes the way to pay that its order asked for, or else the one that the customer prefers.
  const isChosen = (name: string) => Array.some(invoices, ({ gateway }) => (gateway ?? customer.gateway) === name);
  return {
    gateways: Array.sort(
      yield* Payments.seen(gateways),
      Order.mapInput(Order.Boolean, ({ gateway }: WayToPay) => !isChosen(gateway)),
    ),
    payMethods: Array.filter(
      methods,
      ({ gateway }) => Array.contains(gateways, gateway) && Array.contains(paying, gateway),
    ),
    credit: Amount.min(
      customer.credit,
      Amount.sumAll(Array.map(invoices, (invoice) => Ledger.creditFor(invoice, customer.credit))),
    ),
  } satisfies WaysToPay;
});

/** The latest attempt to pay an invoice that failed. */
const failureOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findFirst({
    columns: { activity: true, createdAt: true },
    where: {
      RAW: ({ activity, names }) =>
        sql`${naming(names, [id])} and ${activity}->>'_tag' in ('ChargeFailed', 'PaymentFailed')`,
    },
    orderBy: { id: "desc" },
  });
  if (found === undefined) return null;
  const { activity, createdAt: at } = found;
  if (activity._tag === "ChargeFailed") return { at, ...Struct.pick(activity, ["gateway", "method"]) };
  return activity._tag === "PaymentFailed" ? { at, gateway: activity.gateway, method: "" } : null;
});

/** The lines that the invoice itself has. Those that a debit note added are on the note. */
const own = ({ correctionId }: Invoices.Item) => Predicate.isNull(correctionId);

const viewOf = Effect.fnUntraced(function* (invoice: Found) {
  const { settings } = yield* Office;
  const items = Array.filter(invoice.items, own);
  const wording = wordingFor({ language: invoice.language, region: invoice.buyer.country, timeZone: null }, settings);
  // The names of the taxes are in the language of the invoice, as they are in print.
  const translate = (name: Translated) => resolve(name, [invoice.language, settings.language]);
  return {
    ...Struct.omit(entryOf(invoice), ["customer"]),
    ...Struct.pick(invoice, [
      "paidOn",
      "seller",
      "buyer",
      "fields",
      "subtotal",
      "taxInclusive",
      "paid",
      "credit",
      "notes",
    ]),
    ...Struct.pick(invoice, ["replacedBy", "replaces"]),
    lines: Array.map(shown(invoice, items, wording), Struct.pick(["id", "description", "amount", "fields"])),
    taxes: Tax.charges(Corrections.policyOf(invoice), items, translate, invoice),
    corrections: Array.map(invoice.corrections, ({ electronic, ...correction }) => ({
      ...Struct.pick(correction, ["id", "kind", "number", "issuedOn", "reason", "total"]),
      einvoice: electronic?.format ?? null,
    })),
    payments: Array.map(invoice.allocations, ({ amount, transaction }) => movementFrom(transaction, amount)),
    ways: invoice.status === "unpaid" ? yield* waysFor(invoice.customer, [invoice], invoice.customer.money.code) : null,
    failure: invoice.status === "unpaid" && !isPaying(invoice.hold) ? yield* failureOf(invoice.id) : null,
    together: invoice.status === "unpaid" ? (invoice.jointPayments[0]?.id ?? null) : null,
    einvoice: invoice.electronic?.format ?? null,
  } satisfies InvoiceView;
});

/** What has happened to an invoice, the latest first, with each attempt to pay it. */
export const log = Effect.fn("Billing.log")(function* (id: InvoiceId, before?: ActivityId) {
  const { read } = yield* Database;
  yield* asked(read.query.invoices.findFirst({ where: { id }, columns: { id: true } }));
  const found = yield* read.query.activities.findMany({
    ...Logs.entry,
    where: { id: after(before), RAW: ({ names }) => naming(names, [id]) },
    limit: size + 1,
  });
  return pageOf(Array.map(found, Logs.entryOf));
});

/** An invoice of the account as its customer sees it. */
export const view = Effect.fn("Billing.view")(function* (id: InvoiceId) {
  const { customer } = yield* Account;
  return yield* viewOf(yield* find(id, customer.id));
});

/** Several invoices of the account that are paid at once. */
export const jointView = Effect.fn("Billing.jointView")(function* (id: JointPaymentId) {
  const { currency, customer } = yield* Account;
  const found = yield* select({}, { jointPayments: { id } });
  if (Array.isReadonlyArrayEmpty(found)) return yield* new NotFound();
  const open = yield* Payables.openOf(id).pipe(
    Effect.catchTag("Refused", () => Effect.succeed(Array.empty<Ledger.Invoice>())),
  );
  return {
    id,
    invoices: Array.map(found, (invoice) => Struct.omit(entryOf(invoice), ["customer"])),
    balance: yield* accountMoney(Payables.balanceOf(open)),
    ways: Array.isReadonlyArrayEmpty(open) ? null : yield* waysFor(customer, open, currency.code),
  } satisfies JointPaymentView;
});

/** Whether a line is for a time that would be billed again if nobody has to pay for it any more. */
const coversTime = ({ kind, periodStart }: Pick<Invoices.Item, "kind" | "periodStart">) =>
  Predicate.isNotNull(periodStart) &&
  Array.contains(["service", "domain_register", "domain_transfer", "domain_renew", "domain_extra", "usage"], kind);
const covering = Array.filter<Invoices.Item>(coversTime);

/**
 * What can be paid back of a payment: no more than the invoice has left of it, nor than it and the customer still hold.
 */
const refundableOf = (
  { customer, ...invoice }: Found,
  { invoiceId, transaction }: Pick<Found["allocations"][number], "invoiceId" | "transaction">,
) =>
  kindOf(transaction) !== "payment"
    ? Amount.zero
    : pipe(
        Ledger.leftOf(transaction).parts,
        Array.filter((part) => part.invoiceId === invoiceId),
        Array.map(Struct.get("amount")),
        Amount.sumAll,
        (left) => Amount.min(left, Amount.sum(Ledger.heldBy(invoice), customer.credit)),
      );

/** An invoice as staff see it. */
export const staffView = Effect.fn("Billing.staffView")(function* (id: InvoiceId) {
  const invoice = yield* find(id);
  return {
    ...(yield* viewOf(invoice)),
    customer: entryOf(invoice).customer,
    language: invoice.language,
    hold: invoice.hold,
    gateway: invoice.gateway,
    orders: invoice.orders,
    lines: Array.map(invoice.items, (item) => ({
      ...Struct.pick(item, ["id", "kind", "description", "fields", "amount", "taxable", "standing", "credited"]),
      ...Struct.pick(item, ["serviceId", "domainId", "correctionId"]),
      coversTime: coversTime(item),
    })),
    payments: Array.map(invoice.allocations, (allocation) => ({
      ...movementFrom(allocation.transaction, allocation.amount),
      ...Struct.pick(allocation.transaction, ["note", "isStruck", "fee"]),
      refundable: refundableOf(invoice, allocation),
    })),
  } satisfies StaffInvoiceView;
});

/** Writes the draft of an invoice for whatever staff want to be paid for. */
export const write = Effect.fn("Billing.write")(function* ({ due, lines, notes }: InvoiceInput) {
  const draft = yield* Invoices.raise({
    due,
    notes,
    lines: Array.map(lines, (line) => ({ kind: "manual" as const, ...line })),
    draft: true,
    owed: true,
  });
  return draft.id;
});

/**
 * Has something billed again whose line was withdrawn, beside the others that were. What was used is so by itself, as
 * soon as no line bills it.
 */
const rebill = Effect.fnUntraced(function* (line: Invoices.Item, withdrawn: ReadonlyArray<Invoices.Item>) {
  const { domainExtraId, domainId, serviceId } = line;
  if (Predicate.isNotNull(serviceId)) yield* Services.rebill(yield* Services.serviceFrom(serviceId), [line]);
  if (Predicate.isNotNull(domainId)) yield* Domains.rebill(yield* Domains.domainFrom(domainId), [line]);
  if (Predicate.isNotNull(domainExtraId)) yield* DomainExtras.dropped(domainExtraId, line, withdrawn);
});

/** Takes back the time that lines have paid for which were withdrawn. */
export const dueAgain = (lines: ReadonlyArray<Invoices.Item>) =>
  Effect.forEach(
    covering(lines),
    Effect.fnUntraced(function* (line) {
      const { domainId, serviceId } = line;
      if (Predicate.isNotNull(serviceId)) yield* Services.retract(serviceId, [line]);
      if (Predicate.isNotNull(domainId)) yield* Domains.retract(domainId, [line]);
    }),
    { discard: true },
  );

/** Has everything billed again whose lines were withdrawn. */
export const rebillAll = (lines: ReadonlyArray<Invoices.Item>) =>
  Effect.andThen(
    Effect.forEach(covering(lines), (line) => rebill(line, lines), { discard: true }),
    Billables.release(lines),
  );

/**
 * Writes a draft or a proforma anew. What a line was for that is
 * taken off would otherwise never be invoiced, so it is billed again. Staff
 * who want to give it away let the line cost nothing.
 */
export const edit = Effect.fn("Billing.edit")(function* (id: InvoiceId, input: InvoiceEdit) {
  const invoice = yield* Ledger.invoiceOf(id);
  yield* Invoices.edit({ id, ...input });
  yield* rebillAll(Array.filter(invoice.items, (item) => !Array.some(input.lines, (line) => line.id === item.id)));
});

/** Gives the customer what a line was for that was waived. */
const give = Effect.fnUntraced(function* ({ domainExtraId, domainId, serviceId }: Invoices.Item) {
  if (Predicate.isNotNull(serviceId)) yield* Services.paid(serviceId);
  if (Predicate.isNotNull(domainId)) yield* Domains.paid(domainId);
  if (Predicate.isNotNull(domainExtraId)) yield* DomainExtras.paid(domainExtraId);
});

/**
 * What was billed for a time would neither be paid nor ever be invoiced again
 * once it is taken back, so whoever does it decides about that time.
 */
const fateOf = Effect.fnUntraced(function* (lines: ReadonlyArray<Invoices.Item>, time: TimeLeft) {
  if (Array.isReadonlyArrayEmpty(covering(lines))) return "withdrawn";
  if (Predicate.isNull(time)) return yield* Ledger.refuse("invoice_covers_time");
  return time === "waived" ? "waived" : "withdrawn";
});

const decided = (lines: ReadonlyArray<Invoices.Item>, fate: "waived" | "withdrawn") =>
  Effect.andThen(
    fate === "waived" ? Effect.forEach(covering(lines), give, { discard: true }) : rebillAll(lines),
    // Nothing is left to be paid of what has no time to come.
    Services.relieve(Array.filter(lines, (line) => line.kind === "usage" || !coversTime(line))),
  );

/** Withdraws an invoice that is not paid. */
export const cancel = Effect.fn("Billing.cancel")(function* (id: InvoiceId, { reason, time }: Withdrawal) {
  const invoice = yield* Ledger.invoiceOf(id);
  const { messages } = yield* accountWording;
  const lines = Corrections.billedOf(invoice);
  const fate = yield* fateOf(lines, time);
  yield* Invoices.withdraw(invoice, fate, reason === "" ? messages.invoice.withdrawn : reason);
  yield* decided(lines, fate);
});

/**
 * Deletes a draft as if it had never been written, as it was never in the
 * books. An invoice that was issued stays: it is cancelled, or taken back with
 * a credit note.
 */
export const removeDraft = Effect.fn("Billing.removeDraft")(function* (id: InvoiceId) {
  const writer = yield* Writer;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "draft") return yield* Ledger.refuse("invoices_stay");
  yield* writer.delete(tables.invoices).where(eq(tables.invoices.id, id));
  return yield* auditAccount({ _tag: "DraftDeleted", total: yield* accountMoney(invoice.total) });
});

/** Takes back chosen lines of an invoice, or parts of them. What was paid for them becomes credit. */
export const credit = Effect.fn("Billing.credit")(function* (
  id: InvoiceId,
  { lines, notify, reason, time }: CreditNoteInput,
) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (!invoice.isFinal) return yield* Ledger.refuse("invoice_not_final");
  const billed = Corrections.billedOf(invoice);
  const taken = yield* Effect.forEach(lines, ({ amount, id: itemId }) =>
    Effect.map(among(billed, itemId), (item) => ({ item, amount })),
  );
  const whole = pipe(
    taken,
    Array.filter(({ amount, item }) => amount === restOf(item)),
    Array.map(Struct.get("item")),
  );
  const fate = yield* fateOf(whole, time);
  const correctionId = yield* Corrections.credit(invoice, taken, reason, fate);
  yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
  if (invoice.status === "paid" && fate === "withdrawn") yield* dueAgain(whole);
  yield* decided(whole, fate);
  if (notify) yield* Invoices.announce("CreditNoteIssued", correctionId);
  return correctionId;
});

/** Adds something to an invoice that was issued, which has to be paid again as far as it is not covered. */
export const debit = Effect.fn("Billing.debit")(function* (
  id: InvoiceId,
  { due, lines, notify, reason }: DebitNoteInput,
) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (!invoice.isFinal) return yield* Ledger.refuse("invoice_not_final");
  if (invoice.status !== "unpaid" && invoice.status !== "paid") return yield* Ledger.refuse("invoice_not_unpaid");
  if (Ledger.fundsOf(invoice) > 0) return yield* Ledger.refuse("invoice_sells_credit");
  if (due < today) return yield* Ledger.refuse("due_too_early");
  const correctionId = yield* Corrections.debit(
    invoice,
    Array.map(lines, (line) => ({ kind: "manual" as const, ...line })),
    reason,
    due,
  );
  const changed = yield* Ledger.again(invoice);
  const open = changed.status === "paid" ? yield* Ledger.reopen(changed, due) : yield* Ledger.extend(changed, due);
  yield* Invoices.payFromCredit(open);
  if (notify) yield* Invoices.announce("DebitNoteIssued", correctionId);
  return correctionId;
});

/** Books money that has arrived without a processor telling so. */
export const notePayment = Effect.fn("Billing.notePayment")(function* (id: InvoiceId, payment: ReceivedPayment) {
  const invoice = yield* Ledger.invoiceOf(id);
  // Nobody pays for what they have not seen.
  if (Predicate.isNull(invoice.number)) return yield* Ledger.refuse("invoice_not_unpaid");
  yield* Ledger.checkReference(payment);
  const isNew = yield* Ledger.receive(invoice, payment);
  return isNew ? undefined : yield* Ledger.refuse("transactions_reference_taken");
});

/** Pays as much as the credit of the account can, beginning with what is due first. */
export const payFromCredit = Effect.fn("Billing.payFromCredit")(function* (id: PayableId) {
  const paid = yield* Effect.forEach(
    yield* Payables.openOf(id),
    Effect.fnUntraced(function* (invoice) {
      const amount = Ledger.creditFor(invoice, yield* Ledger.creditNow);
      if (amount > 0) yield* Ledger.useCredit(invoice, amount);
      return amount;
    }),
  );
  return Amount.sumAll(paid) === 0 ? yield* Ledger.refuse("amount_exceeds_credit") : undefined;
});

/** Sends an invoice again, or the receipt if it is paid. */
export const resend = Effect.fn("Billing.resend")(function* (id: InvoiceId) {
  const invoice = yield* Ledger.invoiceOf(id);
  const { customerId, status } = invoice;
  if (status !== "paid" && status !== "unpaid") return yield* Ledger.refuse("invoices_transition");
  yield* mailCustomer(customerId, { _tag: status === "paid" ? "InvoicePaid" : "InvoiceCreated", invoiceId: id });
  return yield* auditAccount({ _tag: "InvoiceResent", ...Ledger.reference(invoice) });
});

/** How much credit the customer can buy now. What they have ordered and not paid yet counts as if it were there. */
const offerNow = Effect.gen(function* () {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const localized = (amount: Amount.Amount | null) =>
    Predicate.isNull(amount) ? Effect.succeed(null) : Currencies.local(amount, currency);
  const ordered = yield* read.query.invoiceItems.findMany({
    where: { kind: "funds", invoice: { customerId: customer.id, status: "unpaid" } },
    columns: { amount: true, credited: true },
  });
  const limit = yield* localized(settings.creditLimit);
  const atOnce = yield* localized(settings.creditMaximum);
  const there = Amount.sumAll([customer.credit, ...Array.map(ordered, restOf)]);
  const room = Predicate.isNull(limit) ? null : Amount.max(Amount.zero, Amount.subtract(limit, there));
  const active = settings.creditNeedsOrder
    ? yield* read.query.orders.findFirst({
        where: { customerId: customer.id, status: "active" },
        columns: { id: true },
      })
    : undefined;
  return {
    minimum: yield* localized(settings.creditMinimum),
    maximum: Predicate.isNull(room) || Predicate.isNull(atOnce) ? (room ?? atOnce) : Amount.min(room, atOnce),
    lacksOrder: settings.creditNeedsOrder && active === undefined,
  } satisfies CreditOffer;
});

/** Lets the customer buy credit, with an invoice that is to be paid. */
export const buyCredit = Effect.fn("Billing.buyCredit")(function* ({ amount }: CreditPurchase) {
  const { customer } = yield* Account;
  yield* Limits.allow(["credit", customer.id], { limit: 10, window: "1 hour" });
  const { lacksOrder, maximum, minimum } = yield* offerNow;
  if (lacksOrder) return yield* Ledger.refuse("credit_needs_order");
  if (Predicate.isNotNull(minimum) && amount < minimum) return yield* Ledger.refuse("credit_below_minimum");
  if (Predicate.isNotNull(maximum) && amount > maximum) return yield* Ledger.refuse("credit_above_maximum");
  const { id } = yield* Invoices.sellCredit(amount, false);
  return id;
});

const selectCredit = Effect.fnUntraced(function* (before: CreditEntryId | undefined) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.creditEntries.findMany({
    where: { customerId: customer.id, id: after(before) },
    columns: { id: true, amount: true, reason: true, invoiceId: true, createdAt: true },
    with: { admin: { columns: { name: true } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return yield* Effect.forEach(found, ({ admin, amount, ...entry }) =>
    Effect.map(accountMoney(amount), (money): StaffCreditEntryView => ({
      ...entry,
      amount: money,
      admin: admin?.name ?? null,
    })),
  );
});

/** How the credit of the account has changed, the latest first, and who has changed it. */
export const staffCreditList = Effect.fn("Billing.staffCreditList")(function* ({ before }: CreditFilter) {
  return pageOf(yield* selectCredit(before));
});

/** The credit of the account, and how it has changed, the latest first. */
export const creditList = Effect.fn("Billing.creditList")(function* ({ before }: CreditFilter) {
  const { customer } = yield* Account;
  return {
    balance: yield* accountMoney(customer.credit),
    offer: yield* offerNow,
    ...pageOf(Array.map(yield* selectCredit(before), Struct.omit(["admin"]))),
  } satisfies CreditView;
});

/** Gives credit to the account, or takes it away. */
export const adjustCredit = Effect.fn("Billing.adjustCredit")(function* ({ amount, note }: CreditChange) {
  yield* Ledger.grant(amount, { _tag: "Adjusted", note });
  yield* auditAccount({ _tag: "CreditAdjusted", amount: yield* accountMoney(amount), note });
});

const selectCorrections = Effect.fnUntraced(function* ({ before, customerId, kind, search }: StaffCorrectionFilter) {
  const { read } = yield* Database;
  const like = search === undefined || search === "" ? undefined : { ilike: containing(search) };
  const found = yield* read.query.corrections.findMany({
    where: {
      id: after(before),
      kind: given(kind),
      invoice: { customerId: given(customerId) },
      ...(like === undefined
        ? {}
        : { OR: [{ number: like }, { invoice: { OR: [{ number: like }, { customer: { name: like } }] } }] }),
    },
    columns: { id: true, kind: true, number: true, issuedOn: true, reason: true, total: true },
    with: { invoice: { columns: { id: true, number: true }, with: { customer: ofCustomer } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return Array.map(found, ({ invoice, total, ...correction }): StaffCorrectionEntry => {
    const { money: currency, ...customer } = invoice.customer;
    return {
      ...correction,
      total: { amount: total, currency },
      invoice: { id: invoice.id, number: invoice.number ?? "" },
      customer,
    };
  });
});

/** The credit notes and debit notes that match, the latest first. */
export const staffCorrections = Effect.fn("Billing.staffCorrections")(function* (filter: StaffCorrectionFilter) {
  return pageOf(yield* selectCorrections(filter));
});

/** The credit notes and debit notes of the account, the latest first. */
export const corrections = Effect.fn("Billing.corrections")(function* (filter: CorrectionFilter) {
  const { customer } = yield* Account;
  return pageOf(Array.map(yield* selectCorrections({ ...filter, customerId: customer.id }), Struct.omit(["customer"])));
});
