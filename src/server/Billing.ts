/** Invoices, payments and credit as customers and staff see them, and what staff do with them by hand. */
import { Array, Effect, Order, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CreditChange, CreditFilter, CreditPurchase, CreditView, StaffCreditEntryView } from "#domain/Credit";
import type { CreditEntryId, CustomerId, InvoiceId } from "#domain/Ids";
import type {
  InvoiceEdit,
  InvoiceFilter,
  InvoiceInput,
  InvoiceView,
  StaffInvoiceEntry,
  StaffInvoiceFilter,
  StaffInvoiceView,
  Withdrawal,
} from "#domain/Invoices";
import { pageOf, size } from "#domain/Page";
import type { ReceivedPayment, TransactionEntry, TransactionFilter, WaysToPay } from "#domain/Payments";
import * as Tax from "#domain/Tax";
import { resolve, type Translated } from "#domain/Translated";

import { Database, Writer } from "./database/Database.ts";
import { after, containing, given, matching } from "./database/Search.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, accountMoney, asked, auditAccount, known, Office, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { ofCustomer, ofInvoice, ofOrder } from "./Reference.ts";
import * as Services from "./Services.ts";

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

/** What the customer is asked for, which is nothing once an invoice is settled. */
const balanceOf = (invoice: Pick<Ledger.Invoice, "credit" | "paid" | "status" | "total">): Amount.Amount =>
  invoice.status === "unpaid" ? Ledger.balanceOf(invoice) : Amount.zero;

/** Customers do not see what has no number yet, or never got one. */
const issued = { number: { isNotNull: true } } as const;

const searched = (text: string) => {
  const like = { ilike: containing(text) };
  return { OR: [{ number: like }, { customer: { name: like } }] };
};

const select = Effect.fnUntraced(function* (
  { before, customerId, dueBefore, search, status }: StaffInvoiceFilter,
  others: Partial<typeof issued> = {},
) {
  const { read } = yield* Database;
  return yield* read.query.invoices.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      status: given(status),
      dueOn: given(dueBefore === undefined ? undefined : { lt: dueBefore }),
      ...(search === undefined || search === "" ? {} : searched(search)),
      ...others,
    },
    columns: {
      id: true,
      number: true,
      status: true,
      issuedOn: true,
      dueOn: true,
      total: true,
      paid: true,
      credit: true,
    },
    with: { customer: ofCustomer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

const entryOf = (invoice: Effect.Success<ReturnType<typeof select>>[number]): StaffInvoiceEntry => {
  const { money: currency, ...customer } = invoice.customer;
  return {
    ...Struct.pick(invoice, ["id", "number", "status", "issuedOn", "dueOn"]),
    total: { amount: invoice.total, currency },
    balance: { amount: balanceOf(invoice), currency },
    customer,
  };
};

/** The invoices that match, the newest first. */
export const staffList = Effect.fn("Billing.staffList")(function* (filter: StaffInvoiceFilter) {
  return pageOf(Array.map(yield* select(filter), entryOf));
});

/** The invoices of the account, the newest first. */
export const list = Effect.fn("Billing.list")(function* (filter: InvoiceFilter) {
  const { customer } = yield* Account;
  const found = yield* select({ ...filter, customerId: customer.id }, issued);
  return pageOf(Array.map(found, (invoice) => Struct.omit(entryOf(invoice), ["customer"])));
});

const find = Effect.fnUntraced(function* (id: InvoiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.invoices.findFirst({
      where: { id, customerId: given(customerId), ...(customerId === undefined ? {} : issued) },
      with: {
        customer: { ...ofCustomer, columns: { ...ofCustomer.columns, credit: true } },
        order: ofOrder,
        items: { orderBy: { id: "asc" } },
        transactions: { orderBy: { id: "asc" }, with: { refunds: { columns: { amount: true } } } },
      },
    }),
  );
});
type Found = Effect.Success<ReturnType<typeof find>>;

const waysFor = Effect.fnUntraced(function* (invoice: Found) {
  const gateways = yield* Payments.available;
  const methods = yield* Payments.methodsOf(invoice.customerId);
  return {
    gateways: Array.sort(
      gateways,
      Order.mapInput(Order.Boolean, (name: string) => name !== invoice.gateway),
    ),
    payMethods: Array.filter(methods, ({ gateway }) => Array.contains(gateways, gateway)),
    credit: Ledger.creditFor(invoice, invoice.customer.credit),
  } satisfies WaysToPay;
});

const viewOf = Effect.fnUntraced(function* (invoice: Found) {
  const { settings } = yield* Office;
  // The names of the taxes are in the language of the invoice, as they are in print.
  const translate = (name: Translated) => resolve(name, [invoice.language, settings.language]);
  return {
    ...Struct.omit(entryOf(invoice), ["customer"]),
    ...Struct.pick(invoice, ["paidAt", "seller", "buyer", "subtotal", "taxInclusive", "paid", "credit", "notes"]),
    lines: Array.map(invoice.items, Struct.pick(["id", "description", "amount"])),
    taxes: Tax.charges(Invoices.policyOf(invoice), invoice.items, translate),
    payments: Array.map(invoice.transactions, Struct.pick(["id", "gateway", "reference", "amount", "createdAt"])),
    ways: invoice.status === "unpaid" ? yield* waysFor(invoice) : null,
  } satisfies InvoiceView;
});

/** An invoice of the account as its customer sees it. */
export const view = Effect.fn("Billing.view")(function* (id: InvoiceId) {
  const { customer } = yield* Account;
  return yield* viewOf(yield* find(id, customer.id));
});

/** The lines for a time of something that is billed regularly. */
const covering = (invoice: Ledger.Invoice) =>
  Array.filter(
    invoice.items,
    ({ kind, periodStart }) =>
      Predicate.isNotNull(periodStart) &&
      Array.contains(["service", "addon", "domain_register", "domain_transfer", "domain_renew", "domain_extra"], kind),
  );

/** What can be paid back of a payment: no more than is left of it, nor than the invoice and the customer still have. */
const refundableOf = ({ customer, ...invoice }: Found, { amount, refundOf, refunds }: Found["transactions"][number]) =>
  Predicate.isNotNull(refundOf)
    ? Amount.zero
    : Amount.min(
        Amount.sum(amount, Amount.sumAll(Array.map(refunds, Struct.get("amount")))),
        Amount.sum(Ledger.heldBy(invoice), customer.credit),
      );

/** An invoice as staff see it. */
export const staffView = Effect.fn("Billing.staffView")(function* (id: InvoiceId) {
  const invoice = yield* find(id);
  return {
    ...(yield* viewOf(invoice)),
    customer: entryOf(invoice).customer,
    order: invoice.order,
    waived: invoice.waived,
    lines: Array.map(
      invoice.items,
      Struct.pick(["id", "kind", "description", "amount", "taxable", "serviceId", "domainId"]),
    ),
    payments: Array.map(invoice.transactions, (transaction) => ({
      ...Struct.omit(transaction, ["invoiceId", "refunds"]),
      refundable: refundableOf(invoice, transaction),
    })),
    coversTime: Array.isReadonlyArrayNonEmpty(covering(invoice)),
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

/** Has everything billed again whose lines were withdrawn. */
const rebill = Effect.fnUntraced(function* (lines: ReadonlyArray<Invoices.Item>) {
  const { read } = yield* Database;
  yield* Effect.forEach(
    lines,
    Effect.fnUntraced(function* (line) {
      const { domainExtraId, domainId, serviceAddonId, serviceId } = line;
      if (Predicate.isNotNull(serviceId)) yield* Services.rebill(yield* Services.serviceFrom(serviceId), [line]);
      if (Predicate.isNotNull(domainId)) yield* Domains.rebill(yield* Domains.domainFrom(domainId), [line]);
      if (Predicate.isNotNull(domainExtraId)) yield* DomainExtras.dropped(domainExtraId, line, lines);
      if (Predicate.isNull(serviceAddonId)) return;
      const addon = yield* known(read.query.serviceAddons.findFirst({ where: { id: serviceAddonId } }));
      yield* Services.rebillAddon(addon, [line]);
    }),
    { discard: true },
  );
});

/**
 * Writes an invoice anew that is not paid yet. What a line was for that is
 * taken off would otherwise never be invoiced, so it is billed again. Staff
 * who want to give it away let the line cost nothing.
 */
export const edit = Effect.fn("Billing.edit")(function* (id: InvoiceId, input: InvoiceEdit) {
  const invoice = yield* Ledger.invoiceOf(id);
  yield* Invoices.edit({ id, ...input });
  const removed = Array.filter(covering(invoice), (item) => !Array.some(input.lines, (line) => line.id === item.id));
  yield* rebill(removed);
});

/** Gives the customer what a line was for, whose invoice was waived. */
const give = Effect.fnUntraced(function* ({ domainExtraId, domainId, serviceAddonId, serviceId }: Invoices.Item) {
  if (Predicate.isNotNull(serviceId)) yield* Services.paid(serviceId);
  if (Predicate.isNotNull(serviceAddonId)) yield* Services.addonPaid(serviceAddonId);
  if (Predicate.isNotNull(domainId)) yield* Domains.paid(domainId);
  if (Predicate.isNotNull(domainExtraId)) yield* DomainExtras.paid(domainExtraId);
});

/**
 * Withdraws an invoice. What it was for would otherwise neither be paid nor
 * ever be invoiced again, so whoever does it decides about that time.
 */
export const cancel = Effect.fn("Billing.cancel")(function* (id: InvoiceId, { time }: Withdrawal) {
  const invoice = yield* Ledger.invoiceOf(id);
  const lines = covering(invoice);
  const isForTime = Array.isReadonlyArrayNonEmpty(lines);
  if (isForTime && Predicate.isNull(time)) return yield* Ledger.refuse("invoice_covers_time");
  if (isForTime && time === "waived") {
    yield* Invoices.waive(invoice);
    return yield* Effect.forEach(lines, give, { discard: true });
  }
  yield* Invoices.cancel(invoice);
  return yield* rebill(lines);
});

/** Books money that has arrived without a processor telling so. */
export const notePayment = Effect.fn("Billing.notePayment")(function* (id: InvoiceId, payment: ReceivedPayment) {
  const invoice = yield* Ledger.invoiceOf(id);
  // Nobody pays for what they have not seen.
  if (Predicate.isNull(invoice.number)) return yield* Ledger.refuse("invoice_not_unpaid");
  const isNew = yield* Ledger.receive(invoice, payment);
  return isNew ? undefined : yield* Ledger.refuse("transactions_reference_taken");
});

/** Pays as much of an invoice as the credit of the account can. */
export const payFromCredit = Effect.fn("Billing.payFromCredit")(function* (id: InvoiceId) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid") return yield* Ledger.refuse("invoice_not_unpaid");
  const amount = Ledger.creditFor(invoice, yield* Ledger.creditNow);
  if (amount === 0) return yield* Ledger.refuse("amount_exceeds_credit");
  return yield* Effect.asVoid(Ledger.useCredit(invoice, amount));
});

/** Sends an invoice again, or the receipt if it is paid. */
export const resend = Effect.fn("Billing.resend")(function* (id: InvoiceId) {
  const { customerId, status } = yield* Ledger.invoiceOf(id);
  if (status !== "paid" && status !== "unpaid") return yield* Ledger.refuse("invoices_transition");
  return yield* mailCustomer(customerId, {
    _tag: status === "paid" ? "InvoicePaid" : "InvoiceCreated",
    invoiceId: id,
  });
});

/** Lets the customer buy credit, with an invoice that is to be paid. */
export const buyCredit = Effect.fn("Billing.buyCredit")(function* ({ amount }: CreditPurchase) {
  const { customer } = yield* Account;
  yield* Limits.allow(["credit", customer.id], { limit: 10, window: "1 hour" });
  const { id } = yield* Invoices.sellCredit(amount);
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
    ...pageOf(Array.map(yield* selectCredit(before), Struct.omit(["admin"]))),
  } satisfies CreditView;
});

/** Gives credit to the account, or takes it away. */
export const adjustCredit = Effect.fn("Billing.adjustCredit")(function* ({ amount, note }: CreditChange) {
  yield* Ledger.grant(amount, { _tag: "Adjusted", note });
  yield* auditAccount({ _tag: "CreditAdjusted", amount: yield* accountMoney(amount), note });
});

/** The payments and refunds that match, the latest first. */
export const transactions = Effect.fn("Billing.transactions")(function* ({
  before,
  customerId,
  invoiceId,
  search,
}: TransactionFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.transactions.findMany({
    where: {
      id: after(before),
      invoiceId: given(invoiceId),
      invoice: { customerId: given(customerId) },
      RAW: ({ reference }) => given(matching(search, [reference])),
    },
    with: { invoice: { ...ofInvoice, with: { customer: ofCustomer } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const entries = Array.map(found, ({ amount, fee, invoice, ...transaction }): TransactionEntry => {
    const { money: currency, ...customer } = invoice.customer;
    return {
      ...Struct.omit(transaction, ["invoiceId"]),
      amount: { amount, currency },
      fee: { amount: fee, currency },
      invoice: Struct.pick(invoice, ["id", "number", "status"]),
      customer,
    };
  });
  return pageOf(entries);
});
