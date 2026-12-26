/** The credit of all customers: who has how much and from where, how it changes, and how staff give it and take it. */
import { and, eq, gt, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { ofInstant, startOfMonth } from "#domain/CalendarDate";
import {
  type CreditChange,
  type CreditFilter,
  type CreditHolding,
  type CreditHoldingFilter,
  type CreditHoldings,
  type CreditKind,
  type CreditMove,
  type CreditMoveFilter,
  CreditOrder,
  type CreditSums,
  type CreditUse,
  reasonsOf,
  type StaffCreditEntryView,
} from "#domain/Credit";
import type { CustomerId } from "#domain/Ids";
import { convert } from "#domain/Money";
import { pageOf, size } from "#domain/Page";

import * as Consequences from "./Consequences.ts";
import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, matching, searchable, within } from "./database/Search.ts";
import { worth } from "./InvoiceList.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, auditAccount, Office, withAccount } from "./Operation.ts";
import { ofCustomer } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";

const { creditEntries, currencies, customerGroups, customers } = tables;

/** Changes of a kind, or of any if none is asked for. */
export const ofKind = (reason: SQLWrapper, kind: CreditKind | undefined): SQL | undefined =>
  kind === undefined ? undefined : sql`${reason} ->> '_tag' = any(${sql.param([...reasonsOf(kind)])}::text[])`;

/** Whether a reason names something, such as an invoice or a payment, or says it in the words of staff. */
export const saying = (reason: SQLWrapper, search: string): SQL =>
  sql`exists (select from jsonb_each_text(${reason}) as said
    where said.key <> '_tag' and said.value ilike ${containing(search)})`;

/** With what an invoice was paid that has given credit. */
export const ofPayment = {
  allocations: {
    columns: {},
    where: { amount: { gt: Amount.zero }, transaction: { isStruck: false } },
    with: { transaction: { columns: { gateway: true, method: true } } },
    orderBy: { transactionId: "asc" },
    limit: 1,
  },
} as const;

const ofEntry = {
  columns: { id: true, amount: true, reason: true, invoiceId: true, createdAt: true },
  with: { admin: { columns: { name: true } } },
} as const;

/** How the credit of the account has changed, the latest first, and who has changed it. */
export const changesOf = Effect.fn("Credits.changesOf")(function* ({ before }: CreditFilter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.creditEntries.findMany({
    ...ofEntry,
    where: { customerId: customer.id, id: after(before) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    yield* Effect.forEach(found, ({ admin, amount, ...entry }) =>
      Effect.map(accountMoney(amount), (money): StaffCreditEntryView => ({
        ...entry,
        amount: money,
        admin: admin?.name ?? null,
      })),
    ),
  );
});

/** How the credit of all customers has changed, the latest first. */
export const changes = Effect.fn("Credits.changes")(function* ({
  before,
  currency,
  kind,
  search = "",
}: CreditMoveFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.creditEntries.findMany({
    ...ofEntry,
    where: {
      id: after(before),
      customer: { currency: given(currency) },
      RAW: ({ reason }) => given(ofKind(reason, kind)),
      ...(search === ""
        ? {}
        : {
            OR: [
              { customer: { RAW: (customer) => given(matching(search, searchable.customer(customer))) } },
              { RAW: ({ reason }) => saying(reason, search) },
            ],
          }),
    },
    with: { ...ofEntry.with, customer: ofCustomer, invoice: { columns: { id: true }, with: ofPayment } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ admin, amount, customer: { money, ...customer }, invoice, ...entry }): CreditMove => ({
      ...entry,
      amount: { amount, currency: money },
      customer,
      admin: admin?.name ?? null,
      paidBy: entry.reason._tag === "FundsAdded" ? (invoice?.allocations[0]?.transaction ?? null) : null,
    })),
  );
});

/** What gave each customer credit the last time, and when it last changed in any way. */
const lately = Effect.gen(function* () {
  const { read } = yield* Database;
  const own = eq(creditEntries.customerId, customers.id);
  return {
    source: read
      .select(Struct.pick(creditEntries, ["reason", "cause", "invoiceId"]))
      .from(creditEntries)
      .where(and(own, gt(creditEntries.amount, Amount.zero)))
      .orderBy(sql`${creditEntries.id} desc`)
      .limit(1)
      .as("source"),
    change: read
      .select({ changedAt: creditEntries.createdAt })
      .from(creditEntries)
      .where(own)
      .orderBy(sql`${creditEntries.id} desc`)
      .limit(1)
      .as("change"),
  };
});

/** What takes the credit of each of some customers next. */
const usesOf = Effect.fnUntraced(function* (
  owners: ReadonlyArray<{ readonly id: CustomerId; readonly appliesCredit: boolean | null }>,
) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const ids = Array.map(owners, Struct.get("id"));
  // Credit does not buy credit.
  const drafts = yield* read.query.invoices.findMany({
    columns: { id: true, customerId: true },
    where: { customerId: { in: ids }, status: "draft", NOT: { items: { kind: "funds" } } },
    orderBy: { id: "asc" },
  });
  const renewals = yield* Renewals.nextInvoices(ids);
  return ({ appliesCredit, id }: (typeof owners)[number]): CreditUse | null => {
    if (!(appliesCredit ?? settings.applyCredit)) return { _tag: "ByHand" };
    const draft = Array.findFirst(drafts, ({ customerId }) => customerId === id);
    return Option.isSome(draft)
      ? { _tag: "Draft", id: draft.value.id }
      : Option.getOrNull(Option.map(HashMap.get(renewals, id), (on): CreditUse => ({ _tag: "Renewal", on })));
  };
});

/** The customers who have credit and match, in the order that staff ask for, and what all of it comes to. */
export const list = Effect.fn("Credits.list")(function* (filter: CreditHoldingFilter) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { currency, customerId, kind, search = "" } = filter;
  const { change, source } = yield* lately;
  const meant = and(
    gt(customers.credit, Amount.zero),
    customerId === undefined ? undefined : eq(customers.id, customerId),
    currency === undefined ? undefined : eq(customers.currency, currency),
    ofKind(source.reason, kind),
    search === "" ? undefined : or(matching(search, searchable.customer(customers)), saying(source.reason, search)),
  );
  const order = ordered(CreditOrder, filter, customers.id, {
    name: customers.name,
    changedOn: sql`extract(epoch from ${change.changedAt})`,
    credit: worth(sql`${customers.credit}`),
  });
  const money = { code: currencies.code, decimals: currencies.decimals };
  const found = yield* read
    .select({
      ...Struct.pick(customers, ["id", "name", "appliesCredit", "credit"]),
      group: { name: customerGroups.name, hue: customerGroups.hue },
      reason: source.reason,
      cause: source.cause,
      invoiceId: source.invoiceId,
      changedAt: change.changedAt,
      currency: money,
      place: order.place,
    })
    .from(customers)
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .innerJoinLateral(source, sql`true`)
    .innerJoinLateral(change, sql`true`)
    .where(and(order.where, meant))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const sums = yield* read
    .select({ amount: sql`sum(${customers.credit})`.mapWith(customers.credit), currency: money })
    .from(customers)
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .innerJoinLateral(source, sql`true`)
    .where(meant)
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  const { entries, next } = order.partOf(found);
  const useOf = yield* usesOf(entries);
  return {
    entries: Array.map(entries, (entry): CreditHolding => ({
      customer: Struct.pick(entry, ["id", "name", "group"]),
      credit: { amount: entry.credit, currency: entry.currency },
      source: entry.reason,
      cause: entry.cause,
      invoiceId: entry.invoiceId,
      changedOn: ofInstant(DateTime.setZone(entry.changedAt, settings.timeZone)),
      next: useOf(entry),
    })),
    next,
    sums,
  } satisfies CreditHoldings;
});

/** What the credit of all customers comes to, and what this month has brought and taken. */
export const sums = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const own = yield* Currencies.standard;
  const quoted = Struct.pick(currencies, ["code", "decimals", "rate"]);
  const held = yield* read
    .select({
      currency: quoted,
      customers: sql<number>`count(*)::int`,
      credit: sql`sum(${customers.credit})`.mapWith(customers.credit),
    })
    .from(customers)
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(gt(customers.credit, Amount.zero))
    .groupBy(currencies.code);
  const part = (which: SQL | undefined) =>
    sql`coalesce(sum(abs(${creditEntries.amount})) filter (where ${which}), 0)`.mapWith(creditEntries.amount);
  const moved = yield* read
    .select({
      currency: quoted,
      added: part(gt(creditEntries.amount, Amount.zero)),
      used: part(ofKind(creditEntries.reason, "used")),
    })
    .from(creditEntries)
    .innerJoin(customers, eq(customers.id, creditEntries.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(
      within(creditEntries.createdAt, { from: startOfMonth(today), zone: DateTime.zoneToString(settings.timeZone) }),
    )
    .groupBy(currencies.code);
  const together = (amounts: ReadonlyArray<Amount.Amount>) => ({
    amount: Amount.sumAll(amounts),
    currency: Struct.pick(own, ["code", "decimals"]),
  });
  return {
    credit: together(Array.map(held, ({ credit, currency }) => convert(credit, currency, own))),
    customers: Array.reduce(held, 0, (count, each) => count + each.customers),
    added: together(Array.map(moved, ({ added, currency }) => convert(added, currency, own))),
    used: together(Array.map(moved, ({ currency, used }) => convert(used, currency, own))),
  } satisfies CreditSums;
}).pipe(Effect.withSpan("Credits.sums"));

/** Gives credit to the account, takes it away, or has the customer pay for it. An invoice is told, if there is one. */
export const adjust = Effect.fn("Credits.adjust")(function* (change: CreditChange) {
  if (change._tag === "Invoiced") return (yield* Invoices.sellCredit(change.amount, true)).id;
  const { note, notify } = change;
  const isGiven = change._tag === "Given";
  const amount = isGiven ? change.amount : Amount.negate(change.amount);
  const money = yield* accountMoney(amount);
  yield* Ledger.grant(amount, { _tag: "Adjusted", note }, { cause: isGiven ? change.cause : null });
  yield* auditAccount({ _tag: "CreditAdjusted", amount: money, note });
  if (isGiven) yield* Invoices.payOpen;
  if (notify) {
    const { customer } = yield* Account;
    yield* mailCustomer(customer.id, { _tag: "CreditChanged", customerId: customer.id, amount: money, reason: note });
  }
  return null;
});

/** What such a change would bring with it. */
export const foresee = Effect.fn("Credits.foresee")((id: CustomerId, change: CreditChange) =>
  Consequences.foreseen([id], withAccount(id)(adjust(change))),
);
