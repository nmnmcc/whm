/** The credit of an account as its customer sees it: how it came about, what of it is used by itself, and how to add to it. */
import { desc, eq, inArray, type SQLWrapper, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Order, pipe, Predicate, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import {
  CreditColumn,
  type CreditKind,
  type CreditOffer,
  type CreditPurchase,
  type CreditReason,
  type CreditSelection,
  type CreditSummary,
  kindOf,
  type OwnCreditEntry,
  type OwnCreditFilter,
  reasonsOf,
} from "#domain/Credit";
import { pageOf, size } from "#domain/Page";
import type { Cell } from "#domain/Reports";
import { creditContents } from "#localization/Cells";

import * as Billing from "./Billing.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, folded, given, matching } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Modules from "./Modules.ts";
import { Account, accountMoney, auditAccount, Office } from "./Operation.ts";
import * as OwnFiles from "./OwnFiles.ts";
import { ofPurchase, purchasesIn } from "./Purchases.ts";

const newestYear = Order.flip(Order.String);

/** The year of a moment, on the clocks of the operator. */
const yearOf = Effect.map(
  Office,
  ({ settings }) =>
    (moment: SQLWrapper) =>
      sql<string>`to_char(${moment} at time zone ${DateTime.zoneToString(settings.timeZone)}, 'YYYY')`,
);

/** What the changes are about. */
const find = Effect.fnUntraced(function* ({ before, kind, search = "", year }: OwnCreditFilter, limit?: number) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const inYear = yield* yearOf;
  const { creditEntries } = tables;
  const like = containing(search);
  const found = yield* read.query.creditEntries.findMany({
    columns: { id: true, amount: true, reason: true, createdAt: true },
    where: {
      id: after(before),
      customerId: customer.id,
      RAW: ({ createdAt, reason }) =>
        sql`${kind === undefined ? sql`true` : sql`${reason} ->> '_tag' = any(${sql.param([...reasonsOf(kind)])}::text[])`}
          and ${year === undefined ? sql`true` : sql`${inYear(createdAt)} = ${year}`}`,
      ...(search === ""
        ? {}
        : {
            OR: [
              { invoice: { number: { ilike: like } } },
              { invoice: { items: { RAW: ({ description }) => given(matching(search, folded(description))) } } },
              // What the reason names, such as a payment, or says in the words of staff.
              {
                RAW: ({ reason }) =>
                  sql`exists (select from jsonb_each_text(${reason}) as said where said.key <> '_tag' and said.value ilike ${like})`,
              },
            ],
          }),
    },
    with: {
      invoice: {
        columns: { id: true, number: true },
        with: {
          items: { ...ofPurchase, where: {} },
          allocations: {
            columns: {},
            where: { amount: { gt: Amount.zero }, transaction: { isStruck: false } },
            with: { transaction: { columns: { gateway: true, method: true } } },
            orderBy: { transactionId: "asc" },
            limit: 1,
          },
        },
      },
    },
    orderBy: { id: "desc" },
    ...(limit === undefined ? {} : { limit }),
  });
  const running = read
    .select({
      id: creditEntries.id,
      balance: sql`sum(${creditEntries.amount}) over (order by ${creditEntries.id})`
        .mapWith(creditEntries.amount)
        .as("balance"),
    })
    .from(creditEntries)
    .where(eq(creditEntries.customerId, customer.id))
    .as("running");
  const balances = yield* read
    .select()
    .from(running)
    .where(inArray(running.id, Array.map(found, Struct.get("id"))))
    .orderBy(desc(running.id));
  return yield* Effect.forEach(
    Array.zip(found, balances),
    Effect.fnUntraced(function* ([{ amount, invoice, ...entry }, { balance }]) {
      return {
        ...entry,
        amount: yield* accountMoney(amount),
        balance: yield* accountMoney(balance),
        invoice:
          invoice === null
            ? null
            : { id: invoice.id, number: invoice.number ?? "", about: purchasesIn(customer.id, invoice.items) },
        paidBy: entry.reason._tag === "FundsAdded" ? (invoice?.allocations[0]?.transaction ?? null) : null,
      } satisfies OwnCreditEntry;
    }),
  );
});

/** How the credit of the account has changed, the latest first. */
export const list = Effect.fn("OwnCredit.list")(function* (filter: OwnCreditFilter) {
  return pageOf(yield* find(filter, size + 1));
});

const localized = Effect.fnUntraced(function* (amount: Amount.Amount) {
  const { currency } = yield* Account;
  return yield* Currencies.local(amount, currency);
});
const perhaps = (amount: Amount.Amount | null) => (Predicate.isNull(amount) ? Effect.succeed(null) : localized(amount));

/** What of an amount the customer may buy now. What they have ordered and not paid yet counts as if it were there. */
const allowed = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const ordered = yield* read.query.invoiceItems.findMany({
    where: { kind: "funds", invoice: { customerId: customer.id, status: "unpaid" } },
    columns: { amount: true, credited: true },
  });
  const limit = yield* perhaps(settings.creditLimit);
  const atOnce = yield* perhaps(settings.creditMaximum);
  const there = Amount.sumAll([customer.credit, ...Array.map(ordered, restOf)]);
  const room = Predicate.isNull(limit) ? null : Amount.max(Amount.zero, Amount.subtract(limit, there));
  const active = settings.creditNeedsOrder
    ? yield* read.query.orders.findFirst({
        where: { customerId: customer.id, status: "active" },
        columns: { id: true },
      })
    : undefined;
  return {
    limit,
    minimum: yield* perhaps(settings.creditMinimum),
    maximum: Predicate.isNull(room) || Predicate.isNull(atOnce) ? (room ?? atOnce) : Amount.min(room, atOnce),
    lacksOrder: settings.creditNeedsOrder && active === undefined,
  };
});

/** What there is now, what this year has brought, and how the customer can add to it. */
export const summary = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { creditEntries } = tables;
  const entries = read
    .select({
      year: (yield* yearOf)(creditEntries.createdAt).as("year"),
      reason: sql<CreditReason["_tag"]>`${creditEntries.reason} ->> '_tag'`.as("reason"),
      amount: creditEntries.amount,
    })
    .from(creditEntries)
    .where(eq(creditEntries.customerId, customer.id))
    .as("entries");
  const sums = yield* read
    .select({
      year: entries.year,
      reason: entries.reason,
      total: sql`sum(${entries.amount})`.mapWith(creditEntries.amount),
    })
    .from(entries)
    .groupBy(entries.year, entries.reason);
  const now = CalendarDate.yearOf(today);
  const of = (kind: CreditKind) =>
    pipe(
      sums,
      Array.filter((sum) => sum.year === now && Array.contains(reasonsOf(kind), sum.reason)),
      Array.map(Struct.get("total")),
      Amount.sumAll,
    );
  const { limit, ...offer } = yield* allowed;
  const steps = yield* Effect.forEach(settings.creditSteps, localized);
  return {
    balance: yield* accountMoney(customer.credit),
    bought: yield* accountMoney(of("bought")),
    used: yield* accountMoney(Amount.negate(of("used"))),
    commission: yield* accountMoney(of("commission")),
    limit: limit === null ? null : yield* accountMoney(limit),
    isAutomatic: yield* Invoices.appliesCredit,
    years: pipe(sums, Array.map(Struct.get("year")), Array.dedupe, Array.sortBy(newestYear)),
    offer: {
      ...offer,
      steps: Array.filter(
        steps,
        (step) => step >= (offer.minimum ?? Amount.zero) && (offer.maximum === null || step <= offer.maximum),
      ),
      ways: yield* Billing.waysFor(customer, null, [], yield* accountMoney(offer.minimum ?? Amount.Amount.make(1))),
    } satisfies CreditOffer,
  } satisfies CreditSummary;
}).pipe(Effect.withSpan("OwnCredit.summary"));

/** The changes as a file for a spreadsheet, all of them at once. */
export const file = Effect.fn("OwnCredit.file")(function* (session: CustomerSession, selection: CreditSelection) {
  const entries = yield* find(selection);
  const modules = yield* Modules.namedOpenly;
  const { settings } = yield* Office;
  return yield* OwnFiles.table(session, "credit", CreditColumn.literals, (words) =>
    Array.map(entries, (entry): Readonly<Record<CreditColumn, Cell>> => ({
      day: {
        _tag: "Day",
        value: CalendarDate.ofInstant(DateTime.setZone(entry.createdAt, settings.timeZone)),
      },
      kind: { _tag: "Text", value: words.messages.vocabulary.creditKind[kindOf(entry.reason)] },
      contents: { _tag: "Text", value: creditContents(words, { modules, translate: words.translate }, entry) },
      invoice: { _tag: "Text", value: entry.invoice?.number ?? "" },
      amount: { _tag: "Money", value: entry.amount },
      credit: { _tag: "Money", value: entry.balance },
    })),
  );
});

/** Lets the customer buy credit, with an invoice that is to be paid. */
export const buy = Effect.fn("OwnCredit.buy")(function* ({ amount }: CreditPurchase) {
  const { customer } = yield* Account;
  yield* Limits.allow(["credit", customer.id], { limit: 10, window: "1 hour" });
  const { lacksOrder, maximum, minimum } = yield* allowed;
  if (lacksOrder) return yield* Ledger.refuse("credit_needs_order");
  if (Predicate.isNotNull(minimum) && amount < minimum) return yield* Ledger.refuse("credit_below_minimum");
  if (Predicate.isNotNull(maximum) && amount > maximum) return yield* Ledger.refuse("credit_above_maximum");
  const { id } = yield* Invoices.sellCredit(amount, false);
  return id;
});

/** Has new invoices take what they can from the credit, or leave it until the customer decides. */
export const useByItself = Effect.fn("OwnCredit.useByItself")(function* (isAutomatic: boolean) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if ((yield* Invoices.appliesCredit) === isAutomatic) return;
  yield* writer
    .update(tables.customers)
    .set({ appliesCredit: isAutomatic })
    .where(eq(tables.customers.id, customer.id));
  yield* auditAccount({ _tag: "CreditUseChosen", isAutomatic });
});
