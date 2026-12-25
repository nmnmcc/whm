/** What staff want to be paid for that is no service, and the lines that it becomes on invoices. */
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { Array, Effect, Option, Order, pipe, Predicate, Struct } from "effect";

import {
  type BillableEdit,
  type BillableEntry,
  type BillableFilter,
  type BillableInput,
  type BillableState,
  type BillableView,
  costOf,
  following,
  type Plan,
  planned,
  type ProductOffer,
  Worth,
} from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import type { BillableId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { Taxation } from "#domain/TaxRules";
import type { CurrencyCode } from "#domain/Text";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import type * as Invoices from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountWording, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import { ofInvoice, ofPayer, type Payer, payerFrom } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";

export type Billable = typeof tables.billables.$inferSelect;

/** The condition that a day of a plan has come. */
export const isDue = ({ plan }: Pick<typeof tables.billables, "plan">, today: CalendarDate.CalendarDate) =>
  sql`${plan}->>'day' <= ${today}`;

/** One of the account. */
const billableOf = Effect.fnUntraced(function* (id: BillableId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(read.query.billables.findFirst({ where: { id, customerId: customer.id } }));
});

/** What something is on an invoice. */
const lineOf = Effect.fnUntraced(function* ({ description, id, taxable, worth }: Billable) {
  const { currency } = yield* Account;
  const { format, messages } = yield* accountWording;
  const line: Invoices.Line = {
    kind: "manual",
    billableId: id,
    description: Worth.match(worth, {
      Fixed: () => description,
      Hours: ({ hours, rate }) =>
        messages.invoice.worked(description, format.decimal(hours), format.money({ amount: rate, currency })),
    }),
    amount: costOf(worth),
    taxable,
  };
  return line;
});

/** The lines for something that is invoiced once for each of `plans`, which are what is left of its plan each time. */
const bill = Effect.fnUntraced(function* (billable: Billable, plans: ReadonlyArray<Plan | null>) {
  if (!Array.isReadonlyArrayNonEmpty(plans)) return [];
  const { billables } = tables;
  yield* Writer.use((writer) =>
    writer
      .update(billables)
      .set({ plan: Array.lastNonEmpty(plans) })
      .where(eq(billables.id, billable.id)),
  );
  const line = yield* lineOf(billable);
  return Array.map(plans, () => line);
});

/**
 * Those of the account whose day has come. One that recurs has several lines if the daily work has not run for long.
 */
export const dueToday = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const found = yield* read.query.billables.findMany({
    where: { customerId: customer.id, RAW: (billables) => isDue(billables, today) },
    orderBy: { id: "asc" },
  });
  const lines = yield* Effect.forEach(found, (billable) =>
    bill(
      billable,
      Array.unfold(billable.plan, (plan) => {
        if (Predicate.isNull(plan) || !("day" in plan) || CalendarDate.isAfter(plan.day, today)) return Option.none();
        const rest = following(plan);
        return Option.some([rest, rest] as const);
      }),
    ),
  );
  return Array.flatten(lines);
}).pipe(Effect.withSpan("Billables.dueToday"));

/** Those that wait for another invoice of the account to go with, as far as this is one that they can go with. */
export const forNextInvoice = Effect.fn("Billables.forNextInvoice")(function* (isMeant: (id: BillableId) => boolean) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.billables.findMany({
    where: { customerId: customer.id, RAW: ({ plan }) => sql`${plan}->>'_tag' = 'NextInvoice'` },
    orderBy: { id: "asc" },
  });
  const meant = Array.filter(found, ({ id }) => isMeant(id));
  return Array.flatten(yield* Effect.forEach(meant, (billable) => bill(billable, [null])));
});

/** Whether the next invoices of the account have any, if they are issued on a day. */
export const isNext = Effect.fn("Billables.isNext")(function* (day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.billables.findFirst({
    where: {
      customerId: customer.id,
      RAW: (billables) => sql`(${isDue(billables, day)} or ${billables.plan}->>'_tag' = 'NextInvoice')`,
    },
    columns: { id: true },
  });
  return found !== undefined;
});

/** One of the account, at once and once, whatever its plan says. */
export const now = Effect.fn("Billables.now")(function* (id: BillableId) {
  const billable = yield* billableOf(id);
  return yield* bill(billable, Predicate.isNull(billable.plan) ? [] : [following(billable.plan)]);
});

/** Has staff decide again about what was taken off an invoice, unless it is invoiced again by itself. */
export const release = Effect.fn("Billables.release")(function* (lines: ReadonlyArray<Invoices.Item>) {
  const writer = yield* Writer;
  const { billables } = tables;
  const ids = Array.getSomes(Array.map(lines, ({ billableId }) => Option.fromNullOr(billableId)));
  yield* writer
    .update(billables)
    .set({ plan: { _tag: "Held" } })
    .where(and(inArray(billables.id, ids), isNull(billables.plan)));
});

const saved = (name: string) => auditAccount({ _tag: "RecordSaved", record: "billable", name });

export const add = Effect.fn("Billables.add")(function* ({ plan, ...input }: BillableInput) {
  const { customer } = yield* Account;
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.billables)
        .values({ ...input, plan: planned(plan, null), customerId: customer.id })
        .returning({ id: tables.billables.id }),
    ),
  );
  yield* saved(input.description);
  return id;
});

/** Changes something for the invoices that follow. Those that it was on stay as they are. */
export const edit = Effect.fn("Billables.edit")(function* (id: BillableId, { plan, ...input }: BillableEdit) {
  const writer = yield* Writer;
  const { billables } = tables;
  const before = yield* billableOf(id);
  yield* writer
    .update(billables)
    .set({ ...input, plan: Predicate.isNull(plan) ? null : planned(plan, before.plan) })
    .where(eq(billables.id, id));
  yield* saved(input.description);
});

/** Has something wait for the next invoice of the account. What is invoiced again and again would forget its days. */
export const queue = Effect.fn("Billables.queue")(function* (id: BillableId) {
  const writer = yield* Writer;
  const { billables } = tables;
  const { description, plan } = yield* billableOf(id);
  if (plan === null) return yield* refuse("nothing_to_invoice");
  if (plan._tag === "Every") return yield* refuse("billable_recurs");
  yield* writer
    .update(billables)
    .set({ plan: { _tag: "NextInvoice" } })
    .where(eq(billables.id, id));
  return yield* saved(description);
});

/** Deletes something that was never on an invoice. */
export const remove = Effect.fn("Billables.remove")(function* (id: BillableId) {
  const writer = yield* Writer;
  const { description } = yield* billableOf(id);
  yield* writer.delete(tables.billables).where(eq(tables.billables.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "billable", name: description });
});

/** Whose it is, for whoever knows only its ID. */
export const withOwnerOf =
  (id: BillableId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      Database.use(({ read }) =>
        asked(read.query.billables.findFirst({ where: { id }, columns: { customerId: true } })),
      ),
      ({ customerId }) => withAccount(customerId)(effect),
    );

const entryOf = (
  {
    customer: payer,
    ...billable
  }: Pick<Billable, "description" | "id" | "plan" | "worth"> & { readonly customer: Payer },
  taxation: Taxation,
): BillableEntry => {
  const { customer, money } = payerFrom(payer, taxation);
  return { ...Struct.pick(billable, ["id", "description", "plan"]), cost: money(costOf(billable.worth)), customer };
};

const ofState: Readonly<Record<BillableState, (plan: typeof tables.billables.plan) => SQL>> = {
  planned: (plan) => sql`${plan}->>'_tag' <> 'Held'`,
  held: (plan) => sql`${plan}->>'_tag' = 'Held'`,
  over: (plan) => sql`${plan} is null`,
};

/** Those that match, the newest first. */
export const list = Effect.fn("Billables.list")(function* ({
  before,
  customerId,
  projectId,
  search,
  state,
  ticketId,
}: BillableFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.billables.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      ...(ticketId === undefined ? {} : { ticket: { id: ticketId } }),
      ...(projectId === undefined ? {} : { OR: [{ project: { id: projectId } }, { time: { projectId } }] }),
      RAW: (billable) =>
        given(
          and(
            matching(search, searchable.billable(billable)),
            state === undefined ? undefined : ofState[state](billable.plan),
          ),
        ),
    },
    with: { customer: ofPayer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const taxation = yield* Taxes.now;
  return pageOf(Array.map(found, (billable) => entryOf(billable, taxation)));
});

export const view = Effect.fn("Billables.view")(function* (id: BillableId) {
  const { read } = yield* Database;
  const found = yield* asked(
    read.query.billables.findFirst({
      where: { id },
      with: {
        customer: { ...ofPayer, columns: { ...ofPayer.columns, language: true } },
        lines: { columns: {}, with: { invoice: { columns: { ...ofInvoice.columns, issuedOn: true } } } },
      },
    }),
  );
  const invoices = Array.map(found.lines, Struct.get("invoice"));
  return {
    ...entryOf(found, yield* Taxes.now),
    ...Struct.pick(found, ["worth", "taxable"]),
    language: found.customer.language,
    invoices: pipe(
      Array.dedupeWith(invoices, (one, other) => one.id === other.id),
      Array.sortBy(Order.flip(Order.mapInput(Order.String, Struct.get("id")))),
    ),
  } satisfies BillableView;
});

/** What each product costs in a currency, for staff who sell it in words of their own. */
export const offers = Effect.fn("Billables.offers")(function* (currency: CurrencyCode) {
  const { read } = yield* Database;
  const products = yield* read.query.products.findMany({
    columns: { id: true, name: true, description: true, taxable: true },
    with: { prices: { where: { currency }, columns: { cycle: true, price: true } } },
    orderBy: { position: "asc", id: "asc" },
  });
  return Array.flatMap(products, ({ prices, ...product }) =>
    Array.map(prices, (price): ProductOffer => ({ ...product, ...price })),
  );
});
