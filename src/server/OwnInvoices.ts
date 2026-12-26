/** The invoices of an account as its customer goes through them, with how each is paid and what comes next. */
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Order, pipe, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { type Hold, isPaying } from "#domain/Hold";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import {
  type Owed,
  OwnInvoiceColumn,
  type OwnInvoiceEntry,
  type OwnInvoiceFilter,
  type OwnInvoiceSelection,
  type OwnInvoiceSummary,
  type OwnInvoiceView,
  type Scheduled,
} from "#domain/Invoices";
import { pageOf, size } from "#domain/Page";
import { hasEnded } from "#domain/Payments";
import { chargeDays } from "#domain/Pursuit";
import type { Cell } from "#domain/Reports";
import * as TaxId from "#domain/TaxId";
import type { HostName } from "#domain/Text";
import { paidWith as paidWithIn } from "#localization/Cells";
import { purchasesName } from "#localization/Purchases";

import * as Ahead from "./Ahead.ts";
import * as Billing from "./Billing.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, folded, given, matching, naming, searchable } from "./database/Search.ts";
import * as Holds from "./Holds.ts";
import * as InvoiceList from "./InvoiceList.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import * as Objections from "./Objections.ts";
import { Account, accountMoney, asked, Office } from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as PaymentLinks from "./PaymentLinks.ts";
import * as Payments from "./Payments.ts";
import { ofPurchase, purchasesIn } from "./Purchases.ts";
import { ofOrder } from "./Reference.ts";
import * as TaxIdStates from "./TaxIdStates.ts";

/** What is still for something of the account that is called like this. */
const isAbout = (customerId: CustomerId, site: HostName) => {
  const service = { domain: site, customerId };
  const domain = { name: site, customerId };
  return {
    items: {
      OR: [{ service }, { upgrade: { service } }, { meter: { service } }, { domain }, { domainExtra: { domain } }],
    },
  };
};

/** The payments that an invoice has got, by what they were made with. */
const ofPayments = {
  columns: {},
  where: { amount: { gt: Amount.zero }, transaction: { isStruck: false } },
  with: { transaction: { columns: { gateway: true, method: true } } },
  orderBy: { transactionId: "asc" },
} as const;

/** What the list reads of an invoice beside what every list does. */
const ofOwn = {
  columns: { ...Billing.ofEntry.columns, owed: true, gateway: true, chargesTried: true },
  with: {
    ...Billing.ofEntry.with,
    // An invoice that was cancelled has no other lines than those that were taken back.
    items: { ...ofPurchase, columns: { ...ofPurchase.columns, standing: true }, where: {} },
    allocations: ofPayments,
  },
} as const;

/** The invoices that are meant, the newest first. */
const select = Effect.fnUntraced(function* (
  { before, search = "", site, status, year }: OwnInvoiceFilter,
  limit?: number,
) {
  const { read } = yield* Database;
  const { customer, currency } = yield* Account;
  return yield* read.query.invoices.findMany({
    ...ofOwn,
    where: {
      id: after(before),
      customerId: customer.id,
      status: given(status),
      ...Billing.issued,
      RAW: ({ issuedOn }) => given(year === undefined ? undefined : sql`to_char(${issuedOn}, 'YYYY') = ${year}`),
      ...(site === undefined ? {} : isAbout(customer.id, site)),
      ...(search === ""
        ? {}
        : {
            OR: [
              { RAW: (invoice) => given(matching(search, searchable.invoice(invoice))) },
              { RAW: (invoice) => InvoiceList.comingTo(search, invoice, sql`${currency.decimals}`) ?? sql`false` },
              { items: { RAW: ({ description }) => given(matching(search, folded(description))) } },
            ],
          }),
    },
    orderBy: { id: "desc" },
    ...(limit === undefined ? {} : { limit }),
  });
});

const sameWay = (one: OwnInvoiceEntry["paidBy"][number], other: OwnInvoiceEntry["paidBy"][number]): boolean =>
  one.gateway === other.gateway && one.method === other.method;

/** With what an invoice was paid so far. */
const paidWith = ({
  allocations,
  credit,
}: {
  readonly allocations: ReadonlyArray<{ readonly transaction: OwnInvoiceEntry["paidBy"][number] }>;
  readonly credit: Amount.Amount;
}): Pick<OwnInvoiceEntry, "paidBy" | "usesCredit"> => ({
  paidBy: Array.dedupeWith(Array.map(allocations, Struct.get("transaction")), sameWay),
  usesCredit: credit > 0,
});

/** With what an invoice of the account was paid so far. */
export const paymentsOf = Effect.fn("OwnInvoices.paymentsOf")(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return paidWith(
    yield* asked(
      read.query.invoices.findFirst({
        where: { id, customerId: customer.id },
        columns: { credit: true },
        with: { allocations: ofPayments },
      }),
    ),
  );
});

/** What a customer is told of an invoice wherever it is listed. */
const entryOf = Effect.fnUntraced(function* (invoice: Effect.Success<ReturnType<typeof select>>[number]) {
  const { customer } = yield* Account;
  const chargedFor = yield* Payments.charged;
  const { gateway, items, status } = invoice;
  const day = status === "unpaid" ? Invoices.nextCharge(invoice, yield* Office) : null;
  const entry = Billing.entryOf(invoice);
  const [method, next = null] = chargedFor(gateway, entry.balance.amount, entry.id);
  const billed = Array.filter(items, ({ standing }) => standing === "billed");
  return {
    ...Struct.omit(entry, ["customer"]),
    about: purchasesIn(customer.id, Array.isReadonlyArrayNonEmpty(billed) ? billed : items),
    ...paidWith(invoice),
    charge: day === null || method === undefined ? null : { day, method, next },
    suspendsOn: status === "unpaid" ? yield* Ahead.suspensionOf(invoice) : null,
  } satisfies OwnInvoiceEntry;
});

const find = Effect.fnUntraced(function* (filter: OwnInvoiceFilter, limit?: number) {
  return yield* Effect.forEach(yield* select(filter, limit), entryOf);
});

/** The invoices of the account, the newest first. */
export const list = Effect.fn("OwnInvoices.list")(function* (filter: OwnInvoiceFilter) {
  return pageOf(yield* find(filter, size + 1));
});

/** The payment that is waited for. Nobody but the customer knows of a transfer, so it has no name yet. */
const awaitedOf = (hold: Hold | null): OwnInvoiceView["awaited"] => {
  if (hold?._tag === "Transfer") return { gateway: hold.gateway, reference: null, until: hold.until };
  return hold?._tag === "Payment" ? Struct.pick(hold, ["gateway", "reference", "until"]) : null;
};

/** What was tried to pay an invoice in vain, the latest first. */
export const failuresOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const found = yield* read.query.activities.findMany({
    columns: { id: true, activity: true, createdAt: true },
    where: {
      RAW: ({ activity, names }) =>
        sql`${naming(names, [id])} and ${activity}->>'_tag' in ('ChargeFailed', 'PaymentFailed')`,
    },
    orderBy: { id: "desc" },
    limit: size,
  });
  const kept = yield* read.query.payMethods.findMany({
    columns: { gateway: true, label: true, expires: true },
    where: { customerId: customer.id },
  });
  return Array.flatMap(found, ({ activity, createdAt: at, id: key }): OwnInvoiceView["failures"] => {
    if (activity._tag === "PaymentFailed") {
      return [{ id: key, at, ...Struct.pick(activity, ["gateway", "cause"]), method: "", amount: null }];
    }
    if (activity._tag !== "ChargeFailed") return [];
    const { amount, cause, gateway, method } = activity;
    // A card that had passed its last month needs nobody to say why.
    const isEnded = Array.some(
      kept,
      (one) =>
        one.gateway === gateway &&
        one.label === method &&
        hasEnded(one, CalendarDate.ofInstant(DateTime.setZone(at, settings.timeZone))),
    );
    return [{ id: key, at, gateway, method, amount, cause: isEnded ? "expired" : cause }];
  });
});

/** What an authority said of the number for which a buyer owes the taxes themselves. */
const taxIdCheckOf = Effect.fnUntraced(function* ({
  buyer,
  reverseCharge,
}: Pick<Ledger.Invoice, "buyer" | "reverseCharge">) {
  const { customer } = yield* Account;
  const number = TaxId.read(buyer.taxId);
  if (!reverseCharge || Option.isNone(number)) return null;
  const last = yield* TaxIdStates.lastAnswer(customer.id, number.value.text);
  return last === undefined ? null : Struct.pick(last, ["number", "isValid", "name", "checkedAt"]);
});

/** An invoice of the account with everything that its customer is told of it. */
export const view = Effect.fn("OwnInvoices.view")(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { orders, ...invoice } = yield* asked(
    read.query.invoices.findFirst({
      ...ofOwn,
      columns: { ...ofOwn.columns, buyer: true, reverseCharge: true },
      where: { id, customerId: customer.id, ...Billing.issued },
      with: { ...ofOwn.with, orders: { ...ofOrder, orderBy: { id: "asc" } } },
    }),
  );
  return {
    ...(yield* Billing.view(id)),
    ...(yield* entryOf(invoice)),
    orders,
    awaited: awaitedOf(invoice.hold),
    movable: yield* Ahead.chargeSpan(id),
    objecting: yield* Objections.view(invoice),
    taxIdCheck: yield* taxIdCheckOf(invoice),
    links: yield* PaymentLinks.openFor(id),
    failures: yield* failuresOf(id),
    steps: yield* Ahead.stepsOf(id),
  } satisfies OwnInvoiceView;
});

/** Moves the next charge of an invoice to another day, or back to the one on which it would be by itself. */
export const moveCharge = Effect.fn("OwnInvoices.moveCharge")(function* (id: InvoiceId, on: CalendarDate.CalendarDate) {
  const invoice = yield* Ledger.invoiceOf(id);
  const span = yield* Ahead.chargeSpan(id);
  if (span === null || on < span.from || on > span.until) return yield* Ledger.refuse("charge_not_movable");
  return yield* on === span.from ? Holds.release(id) : Holds.postpone(invoice, on);
});

const byDue = Order.combine(
  Order.mapInput(Order.String, ({ dueOn }: OwnInvoiceEntry) => dueOn),
  Order.mapInput(Order.String, ({ id }: OwnInvoiceEntry) => id),
);

/** What the account owes: each unpaid invoice with how it is paid, and what comes if it is not. */
export const owed = Effect.gen(function* () {
  const invoices = Array.sort(yield* find({ status: "unpaid" }), byDue);
  return {
    // Nobody pays again while another payment is under way.
    balance: yield* accountMoney(
      Amount.sumAll(
        Array.map(
          Array.filter(invoices, ({ hold }) => !isPaying(hold)),
          ({ balance }) => balance.amount,
        ),
      ),
    ),
    invoices,
  } satisfies Owed;
}).pipe(Effect.withSpan("OwnInvoices.owed"));

/** The names of the services and domains of the account for which there are invoices. */
const sites = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { domains, invoiceItems, invoices, services } = tables;
  const ofAccount = and(eq(invoices.customerId, customer.id), isNotNull(invoices.number));
  const ofServices = yield* read
    .selectDistinct({ name: services.domain })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .innerJoin(services, eq(services.id, invoiceItems.serviceId))
    .where(and(ofAccount, eq(services.customerId, customer.id)));
  const ofDomains = yield* read
    .selectDistinct({ name: domains.name })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .innerJoin(domains, eq(domains.id, invoiceItems.domainId))
    .where(and(ofAccount, eq(domains.customerId, customer.id)));
  return pipe(
    [...ofServices, ...ofDomains],
    Array.flatMap(({ name }) => (name === null ? [] : [name])),
    Array.dedupe,
    Array.sortBy(Order.String),
  );
});

/** What stands above the list, and by what it can be narrowed down. */
export const summary = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { invoices, transactions } = tables;
  const year = sql<string>`to_char(${invoices.issuedOn}, 'YYYY')`;
  const [moved] = yield* read
    .select({ amount: sql`coalesce(sum(${transactions.amount}), 0)`.mapWith(transactions.amount) })
    .from(transactions)
    .where(and(eq(transactions.customerId, customer.id), gte(transactions.paidOn, CalendarDate.startOfYear(today))));
  const years = yield* read
    .selectDistinct({ year })
    .from(invoices)
    .where(and(eq(invoices.customerId, customer.id), isNotNull(invoices.number)))
    .orderBy(desc(year));
  const chargedFor = yield* Payments.charged;
  return {
    credit: yield* accountMoney(customer.credit),
    method: chargedFor(null, Amount.zero, null)[0] ?? null,
    paidThisYear: yield* accountMoney(moved?.amount ?? Amount.zero),
    years: Array.map(years, Struct.get("year")),
    sites: yield* sites,
  } satisfies OwnInvoiceSummary;
}).pipe(Effect.withSpan("OwnInvoices.summary"));

/** The list as a file for a spreadsheet, all of it at once. */
export const file = Effect.fn("OwnInvoices.file")(function* (session: CustomerSession, selection: OwnInvoiceSelection) {
  const entries = yield* find(selection);
  const modules = yield* Modules.namedOpenly;
  return yield* OwnFiles.table(session, "invoices", OwnInvoiceColumn.literals, (words) =>
    Array.map(entries, (entry): Readonly<Record<OwnInvoiceColumn, Cell>> => ({
      number: { _tag: "Text", value: entry.number ?? "" },
      issuedOn: { _tag: "Day", value: entry.issuedOn },
      dueOn: { _tag: "Day", value: entry.dueOn },
      contents: { _tag: "Text", value: purchasesName(words, entry.about) },
      gateway: { _tag: "Text", value: paidWithIn(words, { modules, translate: words.translate }, entry) },
      status: { _tag: "InvoiceStatus", value: entry.status },
      amount: { _tag: "Money", value: entry.total },
      outstanding: { _tag: "Money", value: entry.balance },
    })),
  );
});

/** How much of what comes is told. The outlook of the renewals has the rest. */
const mostScheduled = 8;

const byDay = Order.mapInput(Order.String, ({ day }: Scheduled) => day);

/** What comes next by itself: charges for what is unpaid, and the invoices for what renews itself. */
export const scheduled = Effect.fn("OwnInvoices.scheduled")(function* (session: CustomerSession) {
  const { settings, today } = yield* Office;
  const { currency } = yield* Account;
  const { invoices } = yield* owed;
  const unpaid = Array.flatMap(
    invoices,
    ({ balance: amount, charge, dueOn, hold, id, number, status }): ReadonlyArray<Scheduled> => {
      const about = { _tag: "Invoice", id, number, status } as const;
      if (charge !== null) return [{ ...charge, step: "charge", about, amount }];
      return hold === null && dueOn >= today
        ? [{ day: dueOn, step: "due", about, method: null, next: null, amount }]
        : [];
    },
  );
  const coming = Array.flatMap(
    yield* Outlook.invoiced(session),
    ({ amount, day, invoicedOn, methods: [method = null, next = null], what }): ReadonlyArray<Scheduled> => {
      const about = { _tag: "Renewal", what } as const;
      const each = { about, amount: { amount, currency: Struct.pick(currency, ["code", "decimals"]) } };
      const charged = Option.getOrElse(Array.head(chargeDays(day, settings)), () => day);
      return [
        { ...each, day: invoicedOn, step: "invoice", method: null, next: null },
        method === null
          ? { ...each, day, step: "due", method, next }
          : { ...each, day: CalendarDate.max(invoicedOn, charged), step: "charge", method, next },
      ];
    },
  );
  return Array.take(Array.sort([...unpaid, ...coming], byDay), mostScheduled);
});
