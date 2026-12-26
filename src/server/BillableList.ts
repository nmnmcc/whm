/** What staff want to be paid for that is no service, as they look for it: what is still to be decided on, and what is ahead. */
import { and, count, desc, eq, exists, ilike, or, sql, type SQL } from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Order, pipe, Struct } from "effect";

import { type Amount, sumAll } from "#domain/Amount";
import {
  type BillableEntry,
  type BillableFilter,
  BillableOrder,
  type BillableShelf,
  type BillableSums,
  type BillableSumsFilter,
  type BillableView,
  costOf,
  daysAhead,
  type Payer,
} from "#domain/Billables";
import type { CalendarDate } from "#domain/CalendarDate";
import type { BillableId, CustomerId, InvoiceId } from "#domain/Ids";
import { size } from "#domain/Page";

import { costIn } from "./Billables.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { containing, matching, searchable } from "./database/Search.ts";
import { dayNumber, worth as worthOf } from "./InvoiceList.ts";
import { Account, asked, ofAccount } from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import { ofCustomer, ofInvoice } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";

const { admins, billables, currencies, customers, projects, ticketBillables, timeEntries } = tables;

const kind = sql`${billables.plan} ->> '_tag'`;

const shelves: Readonly<Record<BillableShelf, SQL>> = {
  open: sql`${billables.plan} is not null`,
  held: sql`${kind} = 'Held'`,
  planned: sql`${kind} <> 'Held'`,
  over: sql`${billables.plan} is null`,
};

/** The condition that a filter makes, but for the part of the list. */
const meant = Effect.fnUntraced(function* (filter: BillableSumsFilter) {
  const { read } = yield* Database;
  const { currency, customerId, invoicing, projectId, recorder, search, ticketId } = filter;
  const one = { one: sql`1` };
  return and(
    customerId === undefined ? undefined : eq(billables.customerId, customerId),
    currency === undefined ? undefined : eq(customers.currency, currency),
    invoicing === undefined ? undefined : sql`${kind} = ${invoicing}`,
    recorder === undefined
      ? undefined
      : recorder === "system"
        ? sql`${billables.adminId} is null`
        : eq(billables.adminId, recorder),
    ticketId === undefined
      ? undefined
      : exists(
          read
            .select(one)
            .from(ticketBillables)
            .where(and(eq(ticketBillables.billableId, billables.id), eq(ticketBillables.ticketId, ticketId))),
        ),
    projectId === undefined
      ? undefined
      : or(
          exists(
            read
              .select(one)
              .from(projects)
              .where(and(eq(projects.billableId, billables.id), eq(projects.id, projectId))),
          ),
          exists(
            read
              .select(one)
              .from(timeEntries)
              .where(and(eq(timeEntries.billableId, billables.id), eq(timeEntries.projectId, projectId))),
          ),
        ),
    search === undefined || search === ""
      ? undefined
      : or(matching(search, searchable.billable(billables)), ilike(customers.name, containing(search))),
  );
});

const counted = (shelf: SQL) => sql<number>`(count(*) filter (where ${shelf}))::int`;

const shelved = (state: BillableShelf | undefined) => (state === undefined ? undefined : shelves[state]);

/** The latest of those that match, for a view that is kept of them. */
export const newest = Effect.fn("BillableList.newest")(function* (filter: BillableSumsFilter, most: number) {
  const { read } = yield* Database;
  return yield* read
    .select({ id: billables.id })
    .from(billables)
    .innerJoin(customers, eq(customers.id, billables.customerId))
    .where(and(yield* meant(filter), shelved(filter.state)))
    .orderBy(desc(billables.id))
    .limit(most);
});

/** What is said of each of them, wherever it is shown. */
const ofEntry = {
  columns: { id: true, description: true, worth: true, plan: true, createdAt: true },
  with: { customer: ofCustomer, admin: { columns: { name: true } } },
} as const;

type Known = Pick<typeof billables.$inferSelect, keyof (typeof ofEntry)["columns"]> & {
  readonly customer: BillableEntry["customer"] & { readonly money: BillableEntry["cost"]["currency"] };
  readonly admin: { readonly name: string } | null;
};

const entryOf = (
  { admin, customer: { money: currency, ...customer }, plan, worth, ...billable }: Known,
  nextInvoiceOn: CalendarDate | null,
): BillableEntry => ({
  ...Struct.pick(billable, ["id", "description", "createdAt"]),
  customer,
  worth,
  cost: { amount: costOf(worth), currency },
  plan,
  nextOn: plan === null || plan._tag === "Held" ? null : plan._tag === "NextInvoice" ? nextInvoiceOn : plan.day,
  admin: admin?.name ?? null,
});

/** When each customer of what waits for the next invoice gets that. */
const nextInvoices = Effect.fnUntraced(function* (
  found: ReadonlyArray<Pick<Known, "plan"> & { readonly customer: { readonly id: CustomerId } }>,
) {
  const waiting = Array.flatMap(found, ({ customer, plan }) => (plan?._tag === "NextInvoice" ? [customer.id] : []));
  const days = yield* Effect.forEach(
    Array.dedupe(waiting),
    (id) => Effect.map(ofAccount(id)(Outlook.nextInvoiceOn), (day) => [id, day] as const),
    { concurrency: 3 },
  );
  return HashMap.fromIterable(days);
});

const dayFor = (days: HashMap.HashMap<CustomerId, CalendarDate | null>, id: CustomerId) =>
  Option.getOrNull(HashMap.get(days, id));

/** Those that match, in the order that staff ask for: at first what nobody has decided on. */
export const list = Effect.fn("BillableList.list")(function* (filter: BillableFilter) {
  const { read } = yield* Database;
  const order = ordered(BillableOrder, filter, billables.id, {
    recorded: null,
    cost: worthOf(costIn(billables)),
    // Nobody knows here when the next invoice is, so what goes with it comes after all that has a day.
    invoicing: sql`case
      when ${billables.plan} is null then 1000000
      when ${kind} = 'Held' then -1000000
      when ${kind} = 'NextInvoice' then 999999
      else ${dayNumber(sql`(${billables.plan} ->> 'day')::date`)} end`,
  });
  const places = yield* read
    .select({ id: billables.id, place: order.place })
    .from(billables)
    .innerJoin(customers, eq(customers.id, billables.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(and(order.where, yield* meant(filter), shelved(filter.state)))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries: part, next } = order.partOf(places);
  const found = yield* read.query.billables.findMany({
    ...ofEntry,
    where: { id: { in: Array.map(part, Struct.get("id")) } },
  });
  const days = yield* nextInvoices(found);
  const known = HashMap.fromIterable(
    Array.map(found, (billable) => [billable.id, entryOf(billable, dayFor(days, billable.customer.id))]),
  );
  return { entries: Array.getSomes(Array.map(part, ({ id }) => HashMap.get(known, id))), next };
});

/** How many there are in each part of the list, and what those come to that are asked for. */
export const sums = Effect.fn("BillableList.sums")(function* (filter: BillableSumsFilter) {
  const { read } = yield* Database;
  const isMeant = yield* meant(filter);
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals },
      all: count(),
      open: counted(shelves.open),
      held: counted(shelves.held),
      planned: counted(shelves.planned),
      over: counted(shelves.over),
      asked: counted(shelved(filter.state) ?? sql`true`),
      cost: sql<Amount>`coalesce(sum(${costIn(billables)}) filter (where ${shelved(filter.state) ?? sql`true`}), 0)::float8`,
    })
    .from(billables)
    .innerJoin(customers, eq(customers.id, billables.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(isMeant)
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  const recorders = yield* read
    .selectDistinct({ id: admins.id, name: admins.name })
    .from(billables)
    .innerJoin(admins, eq(admins.id, billables.adminId))
    .orderBy(admins.name);
  const added = (part: BillableShelf | "all") => Number.sumAll(Array.map(found, Struct.get(part)));
  return {
    counts: {
      all: added("all"),
      open: added("open"),
      held: added("held"),
      planned: added("planned"),
      over: added("over"),
    },
    costs: Array.flatMap(found, ({ asked: isAny, cost, currency }) => (isAny > 0 ? [{ amount: cost, currency }] : [])),
    recorders,
  } satisfies BillableSums;
});

/** So many of the days on which something is invoiced are told in advance. */
const mostAhead = 3;

export const view = Effect.fn("BillableList.view")(function* (id: BillableId) {
  const { read } = yield* Database;
  const found = yield* asked(
    read.query.billables.findFirst({
      where: { id },
      columns: { ...ofEntry.columns, taxable: true, note: true },
      with: {
        ...ofEntry.with,
        lines: {
          columns: { invoiceId: true, amount: true },
          with: { invoice: { columns: { ...ofInvoice.columns, issuedOn: true } } },
        },
      },
    }),
  );
  const { lines, note, plan, taxable } = found;
  const entry = entryOf(found, dayFor(yield* nextInvoices([found]), found.customer.id));
  // One invoice has it more than once if the daily work did not run for long.
  const onInvoice = (invoiceId: InvoiceId) =>
    sumAll(Array.flatMap(lines, (line) => (line.invoiceId === invoiceId ? [line.amount] : [])));
  return {
    ...entry,
    taxable,
    note,
    ahead: plan !== null && "day" in plan ? daysAhead(plan, mostAhead) : Array.fromNullishOr(entry.nextOn),
    invoices: pipe(
      Array.map(lines, Struct.get("invoice")),
      Array.dedupeWith((one, other) => one.id === other.id),
      Array.sortBy(Order.flip(Order.mapInput(Order.String, Struct.get("id")))),
      Array.map(({ id: invoiceId, issuedOn, number, status }) => ({
        id: invoiceId,
        number,
        status,
        issuedOn,
        amount: { amount: onInvoice(invoiceId), currency: entry.cost.currency },
      })),
    ),
  } satisfies BillableView;
});

/** Who pays for what staff are about to bill to an account. */
export const payer = Effect.gen(function* () {
  const { currency, customer } = yield* Account;
  const { taxes } = yield* Taxes.ofAccount(customer);
  return {
    currency,
    ...Struct.pick(customer, ["email", "language"]),
    taxes,
    nextInvoiceOn: yield* Outlook.nextInvoiceOn,
  } satisfies Payer;
}).pipe(Effect.withSpan("BillableList.payer"));
