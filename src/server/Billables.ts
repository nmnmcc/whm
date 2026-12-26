/** What staff want to be paid for that is no service, and the lines that it becomes on invoices. */
import { and, eq, inArray, isNull, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Struct } from "effect";

import {
  type BillableEdit,
  type BillableInput,
  type BillablePlanning,
  costOf,
  following,
  type InvoiceTerms,
  type Plan,
  planned,
  type ProductOffer,
  Worth,
} from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import type { BillableId } from "#domain/Ids";
import { usualDays } from "#domain/Invoices";
import type { CurrencyCode } from "#domain/Text";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import type * as Invoices from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import {
  Account,
  accountMoney,
  accountWording,
  asked,
  auditAccount,
  first,
  known,
  Office,
  withAccount,
} from "./Operation.ts";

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

/** A line of an invoice that nothing has to be renewed for, and what is agreed of the invoice that has it. */
export interface Beside {
  readonly line: Invoices.Line;
  readonly terms: InvoiceTerms;
}

/** What is agreed of what nobody has said anything about. */
export const usualTerms: InvoiceTerms = { daysToPay: usualDays, notify: true };

const termsOf = (plan: Plan | null): InvoiceTerms =>
  plan !== null && "daysToPay" in plan ? Struct.pick(plan, ["daysToPay", "notify"]) : usualTerms;

/** What each of them costs, for a query. It is `costOf` in the words of the database. */
export const costIn = ({ worth }: { readonly worth: SQLWrapper }): SQL =>
  sql`coalesce(
    (${worth} ->> 'amount')::numeric,
    round((${worth} ->> 'hours')::numeric * (${worth} ->> 'rate')::numeric)
  )`;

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
  const beside: Beside = { line: yield* lineOf(billable), terms: termsOf(billable.plan) };
  return Array.map(plans, () => beside);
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

/** The first day on which any of the account is invoiced by itself. */
export const nextDay = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { billables } = tables;
  const [found] = yield* read
    .select({ day: sql<CalendarDate.CalendarDate | null>`min(${billables.plan} ->> 'day')` })
    .from(billables)
    .where(eq(billables.customerId, customer.id));
  return found?.day ?? null;
}).pipe(Effect.withSpan("Billables.nextDay"));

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

/** Notes something, by the one who acts if that is one of the staff. */
export const add = Effect.fn("Billables.add")(function* ({ plan, ...input }: BillableInput) {
  const { customer } = yield* Account;
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.billables)
        .values({
          ...input,
          plan: planned(plan, null),
          customerId: customer.id,
          adminId: yield* actingAdmin,
        })
        .returning({ id: tables.billables.id }),
    ),
  );
  yield* auditAccount({ _tag: "BillableAdded", billableId: id, billable: input.description });
  return id;
});

const changePlan = (id: BillableId, plan: Plan | null) =>
  Writer.use((writer) => writer.update(tables.billables).set({ plan }).where(eq(tables.billables.id, id)));

/** Changes something for the invoices that follow. Those that it was on stay as they are. */
export const edit = Effect.fn("Billables.edit")(function* (id: BillableId, { plan, ...input }: BillableEdit) {
  const writer = yield* Writer;
  const { billables } = tables;
  const before = yield* billableOf(id);
  yield* writer
    .update(billables)
    .set({ ...input, plan: Predicate.isNull(plan) ? null : planned(plan, before.plan) })
    .where(eq(billables.id, id));
  const [former, cost] = [costOf(before.worth), costOf(input.worth)];
  yield* auditAccount({
    _tag: "BillableEdited",
    billableId: id,
    billable: input.description,
    cost: former === cost ? null : { before: yield* accountMoney(former), after: yield* accountMoney(cost) },
  });
});

/** Has something be invoiced on a day or with the next invoice. What is invoiced again and again would forget its days. */
export const plan = Effect.fn("Billables.plan")(function* (id: BillableId, input: BillablePlanning["plan"]) {
  const { description, plan: before } = yield* billableOf(id);
  if (before === null) return yield* refuse("nothing_to_invoice");
  if (before._tag === "Every") return yield* refuse("billable_recurs");
  yield* changePlan(id, planned(input, before));
  return yield* auditAccount({ _tag: "BillableEdited", billableId: id, billable: description, cost: null });
});

/** Has something not be invoiced any more. The invoices that it was on stay as they are. */
export const stop = Effect.fn("Billables.stop")(function* (id: BillableId) {
  const { description, plan: before } = yield* billableOf(id);
  if (before === null) return;
  yield* changePlan(id, null);
  yield* auditAccount({ _tag: "BillableStopped", billableId: id, billable: description });
});

/** Deletes something that was never on an invoice. */
export const remove = Effect.fn("Billables.remove")(function* (id: BillableId) {
  const writer = yield* Writer;
  const { description } = yield* billableOf(id);
  yield* writer.delete(tables.billables).where(eq(tables.billables.id, id));
  yield* auditAccount({ _tag: "BillableDeleted", billableId: id, billable: description });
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
