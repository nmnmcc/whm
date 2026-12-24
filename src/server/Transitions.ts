/**
 * What becomes of the services of all customers, as staff look at it: the plans, terms and options that they get, and
 * their ends. `Upgrades` and `Endings` have what makes these and takes them back.
 */
import { and, count, eq, inArray, or, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { CancelRequestId, type ServiceId, TransitionId, UpgradeId } from "#domain/Ids";
import { size } from "#domain/Page";
import {
  type Ending,
  type ServicePlan,
  Transition,
  type TransitionCounts,
  type TransitionCountsFilter,
  type TransitionEntry,
  type TransitionFilter,
  type TransitionKind,
  TransitionOrder,
  type TransitionPart,
  type TransitionState,
  type TransitionView,
} from "#domain/Transitions";
import { LiveDomainStatus, OpenServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { folded, matching, searchable } from "./database/Search.ts";
import { asked, known, Office } from "./Operation.ts";
import { isBilled } from "./PlannedChanges.ts";
import {
  itemName,
  itemTaxable,
  ofInvoice,
  ofPayer,
  ofProduct,
  ofService,
  payerFrom,
  serviceName,
} from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Taxes from "./Taxes.ts";

const { cancelRequests, customers, orders, products, services, upgrades } = tables;

/** The days that the two kinds are counted for. */
const recent = "30";

/** Both kinds as they stand, and the day by which they are in order. */
const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const invoiced = sql`(select ${tables.invoices.dueOn} from ${orders}
    join ${tables.invoices} on ${tables.invoices.id} = ${orders.invoiceId}
    where ${orders.upgradeId} = ${upgrades.id} limit 1)`;
  // Its order is withdrawn with the invoice that nobody has paid.
  const isOrdered = sql`exists (select from ${orders}
    where ${orders.upgradeId} = ${upgrades.id} and ${orders.status} not in ('cancelled', 'fraud'))`;
  const changes = read
    .select({
      id: sql<TransitionId>`${upgrades.id}`.as("id"),
      kind: sql<TransitionKind>`'change'`.as("kind"),
      serviceId: sql<ServiceId>`${upgrades.serviceId}`.as("service_id"),
      productId: sql`${upgrades.productId}`.as("product_id"),
      formerId: sql`${upgrades.previousProductId}`.as("former_id"),
      state: sql<TransitionState>`case
        when ${upgrades.appliedOn} is not null then 'done'
        when ${upgrades.withdrawnOn} is not null or not ${isOrdered} then 'withdrawn'
        when ${upgrades.startsOn} is not null then 'scheduled'
        else 'unpaid' end`.as("state"),
      day: sql<CalendarDate>`coalesce(${upgrades.appliedOn}, ${upgrades.withdrawnOn}, ${upgrades.startsOn}, ${invoiced},
        (${upgrades.createdAt} at time zone ${DateTime.zoneToString(settings.timeZone)})::date)`.as("day"),
    })
    .from(upgrades);
  const endings = read
    .select({
      id: sql<TransitionId>`${cancelRequests.id}`.as("id"),
      kind: sql<TransitionKind>`'cancellation'`.as("kind"),
      serviceId: sql<ServiceId>`${cancelRequests.serviceId}`.as("service_id"),
      productId: sql`null::uuid`.as("product_id"),
      formerId: sql`null::uuid`.as("former_id"),
      state: sql<TransitionState>`case
        when ${cancelRequests.withdrawnOn} is not null then 'withdrawn'
        when ${cancelRequests.done} then 'done'
        else 'scheduled' end`.as("state"),
      day: sql<CalendarDate>`coalesce(${cancelRequests.withdrawnOn}, ${cancelRequests.endsOn})`.as("day"),
    })
    .from(cancelRequests);
  return changes.unionAll(endings).as("transitions");
});
type All = Effect.Success<typeof all>;

/** How one stands, as the database says it. */
interface Standing {
  readonly state: TransitionState;
  readonly day: CalendarDate;
}

const statesIn = (part: TransitionPart): ReadonlyArray<TransitionState> =>
  part === "open" ? ["scheduled", "unpaid"] : [part];

type Selection = Omit<TransitionFilter, "before">;

/** What a filter asks of them. */
const meant = Effect.fnUntraced(function* (from: All, filter: Selection) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { customerId, days, kind, search, serviceId, state } = filter;
  const named = matching(search, folded(sql`${products.name}::text`));
  return and(
    kind === undefined ? undefined : eq(from.kind, kind),
    state === undefined ? undefined : inArray(from.state, [...statesIn(state)]),
    days === undefined ? undefined : sql`${from.day} >= ${today}::date - ${days}::int`,
    serviceId === undefined ? undefined : eq(from.serviceId, serviceId),
    customerId === undefined ? undefined : eq(services.customerId, customerId),
    named === undefined
      ? undefined
      : or(
          matching(search, searchable.service(services)),
          matching(search, searchable.customer(customers)),
          sql`exists ${read
            .select({ one: sql`1` })
            .from(products)
            .where(and(sql`${products.id} in (${services.productId}, ${from.productId}, ${from.formerId})`, named))}`,
        ),
  );
});

const find = Effect.fnUntraced(function* (filter: Selection) {
  const { read } = yield* Database;
  const from = yield* all;
  const where = yield* meant(from, filter);
  return { from, read, where };
});

/** The IDs of those that match, the latest first. */
export const idsOf = Effect.fn("Transitions.idsOf")(function* (filter: Selection, most: number) {
  const { from, read, where } = yield* find(filter);
  return yield* read
    .select({ id: from.id, serviceId: from.serviceId })
    .from(from)
    .innerJoin(services, eq(services.id, from.serviceId))
    .innerJoin(customers, eq(customers.id, services.customerId))
    .where(where)
    .orderBy(sql`${from.id} desc`)
    .limit(most);
});

/** How many there are in each part of the list. */
export const counts = Effect.fn("Transitions.counts")(function* (filter: TransitionCountsFilter) {
  const inPart = Effect.fnUntraced(function* (part: Selection) {
    const { from, read, where } = yield* find({ ...filter, ...part });
    const [found] = yield* read
      .select({ count: count() })
      .from(from)
      .innerJoin(services, eq(services.id, from.serviceId))
      .innerJoin(customers, eq(customers.id, services.customerId))
      .where(where);
    return found?.count ?? 0;
  });
  return yield* Effect.all(
    {
      open: inPart({ state: "open" }),
      cancellations: inPart({ kind: "cancellation", days: recent }),
      changes: inPart({ kind: "change", days: recent }),
      done: inPart({ state: "done" }),
    } satisfies Record<keyof TransitionCounts, unknown>,
    { concurrency: 2 },
  );
});

const ofPlan = { columns: { ...ofProduct.columns, taxable: true } } as const;

const changesWith = Effect.fnUntraced(function* (ids: ReadonlyArray<TransitionId>) {
  const { read } = yield* Database;
  return yield* read.query.upgrades.findMany({
    where: { id: { in: Array.map(ids, (id) => UpgradeId.make(id)) } },
    with: {
      product: ofPlan,
      previousProduct: ofPlan,
      service: { ...ofService, with: { ...ofService.with, customer: ofPayer } },
      lines: {
        columns: { amount: true },
        with: { invoice: { columns: { ...ofInvoice.columns, customerId: true } } },
        orderBy: { id: "asc" },
      },
    },
  });
});
type FoundChange = Effect.Success<ReturnType<typeof changesWith>>[number];

const endingsWith = Effect.fnUntraced(function* (ids: ReadonlyArray<TransitionId>) {
  const { read } = yield* Database;
  return yield* read.query.cancelRequests.findMany({
    where: { id: { in: Array.map(ids, (id) => CancelRequestId.make(id)) } },
    with: {
      service: {
        columns: { ...ofService.columns, choices: true, cycle: true, quantity: true, recurringAmount: true },
        with: { product: ofPlan, customer: ofPayer },
      },
    },
  });
});
type FoundEnding = Effect.Success<ReturnType<typeof endingsWith>>[number];

/** What a service brings in each month. What is paid for once or never brings in nothing. */
const monthlyOf = ({ cycle, recurring }: ServicePlan): Amount.Amount =>
  Cycle.isRecurring(cycle) ? Amount.scale(recurring.amount, 1, Cycle.monthsOf(cycle)) : Amount.zero;

/** What one of them says of itself, whatever has become of it. */
interface Told extends Omit<TransitionEntry, "id" | "state" | "day"> {
  /** That the income of a month stays as it is, in the currency of the customer. */
  readonly nothing: TransitionEntry["monthly"];
}

/** What the list says of some of them, in the order of the IDs. */
const entriesOf = Effect.fnUntraced(function* (
  found: ReadonlyArray<{ readonly id: TransitionId; readonly kind: TransitionKind } & Standing>,
) {
  const taxation = yield* Taxes.now;
  const idsFor = (kind: TransitionKind) => Array.flatMap(found, (each) => (each.kind === kind ? [each.id] : []));
  const changes = yield* changesWith(idsFor("change"));
  const endings = yield* endingsWith(idsFor("cancellation"));
  const chosen = yield* Services.chosenAmong([
    ...Array.flatMap(changes, ({ choices, previousChoices }) => [choices, previousChoices]),
    ...Array.map(endings, ({ service }) => service.choices),
  ]);

  const changeOf = (change: FoundChange): Told => {
    const { customer: payer, ...service } = change.service;
    const { customer, due, money } = payerFrom(payer, taxation);
    // Whoever has taken over the service may pay in another currency.
    const isElsewhere = Array.some(change.lines, ({ invoice }) => invoice.customerId !== payer.id);
    const from: ServicePlan = {
      product: change.previousProduct.name,
      quantity: change.previousQuantity,
      options: chosen(change.previousChoices),
      cycle: change.previousCycle,
      recurring: due(change.previousAmount, change.previousProduct),
    };
    const to: ServicePlan = {
      product: change.product.name,
      quantity: change.quantity,
      options: chosen(change.choices),
      cycle: change.cycle,
      recurring: due(change.recurringAmount, change.product),
    };
    return {
      ...Struct.pick(change, ["askedBy", "createdAt", "withdrawnOn"]),
      what: Transition.cases.Change.make({ from, to }),
      service: serviceName(service),
      customer,
      due: isElsewhere ? null : money(Amount.sumAll(Array.map(change.lines, Struct.get("amount")))),
      monthly: money(Amount.subtract(monthlyOf(to), monthlyOf(from))),
      nothing: money(Amount.zero),
    };
  };
  const endingOf = (ending: FoundEnding): Told => {
    const { customer: payer, ...service } = ending.service;
    const { customer, due, money } = payerFrom(payer, taxation);
    const { cycle, quantity } = service;
    const plan: ServicePlan = {
      product: itemName(service),
      quantity,
      options: chosen(service.choices),
      cycle,
      recurring: due(service.recurringAmount, itemTaxable(service)),
    };
    return {
      ...Struct.pick(ending, ["askedBy", "createdAt", "withdrawnOn"]),
      what: Transition.cases.Cancellation.make({ plan, ...Struct.pick(ending, ["cause", "reason"]) }),
      service: serviceName(service),
      customer,
      due: null,
      monthly: money(Amount.negate(monthlyOf(plan))),
      nothing: money(Amount.zero),
    };
  };
  const told = HashMap.fromIterable([
    ...Array.map(changes, (change) => [TransitionId.make(change.id), changeOf(change)] as const),
    ...Array.map(endings, (ending) => [TransitionId.make(ending.id), endingOf(ending)] as const),
  ]);
  return Array.flatMap(found, ({ day, id, state }) =>
    Option.match(HashMap.get(told, id), {
      onNone: () => [],
      onSome: ({ monthly, nothing, ...entry }) => {
        const isWithdrawn = state === "withdrawn";
        return [
          {
            ...entry,
            id,
            state,
            day: isWithdrawn ? null : day,
            monthly: isWithdrawn ? nothing : monthly,
          } satisfies TransitionEntry,
        ];
      },
    }),
  );
});

/** Those that match: of what is still to come that which is next first, and of all others the latest. */
export const list = Effect.fn("Transitions.list")(function* ({ before, ...filter }: TransitionFilter) {
  const { from, read, where } = yield* find(filter);
  const isAhead = filter.state === "open" || filter.state === "scheduled" || filter.state === "unpaid";
  const order = ordered(
    TransitionOrder,
    { order: { by: "day", isDescending: !isAhead }, ...(before === undefined ? {} : { before }) },
    from.id,
    { day: sql`${from.day} - date '2000-01-01'` },
  );
  const found = yield* read
    .select({ id: from.id, kind: from.kind, state: from.state, day: from.day, place: order.place })
    .from(from)
    .innerJoin(services, eq(services.id, from.serviceId))
    .innerJoin(customers, eq(customers.id, services.customerId))
    .where(and(order.where, where))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  return { entries: yield* entriesOf(entries), next };
});

/** What ends together with a service on a day. Without a panel its data stay until somebody deletes them. */
const endingsOf = Effect.fnUntraced(function* (id: ServiceId, on: CalendarDate) {
  const { read } = yield* Database;
  const taxation = yield* Taxes.now;
  const service = yield* known(
    read.query.services.findFirst({
      where: { id },
      with: {
        customer: ofPayer,
        product: { columns: { module: true } },
        usageDays: { where: { metric: "disk" }, orderBy: { day: "desc" }, limit: 1 },
        addons: {
          where: { status: { in: [...OpenServiceStatus.literals] } },
          columns: { ...ofService.columns, cycle: true, recurringAmount: true },
          with: { product: ofPlan },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
  const { due } = payerFrom(service.customer, taxation);
  // An add-on has the domain of its service, which stays with the account.
  const isWhole = service.parentId === null;
  const domain =
    service.domain === null || !isWhole
      ? undefined
      : yield* read.query.domains.findFirst({
          where: {
            customerId: service.customerId,
            name: service.domain,
            autoRenew: false,
            status: { in: [...LiveDomainStatus.literals] },
          },
          columns: { id: true, name: true, expiresOn: true },
        });
  return [
    ...(isWhole && (service.product?.module ?? null) !== null
      ? [
          {
            _tag: "Account" as const,
            domain: service.domain,
            diskMegabytes: service.usageDays[0]?.amount ?? null,
            on,
          },
        ]
      : []),
    ...Array.map(service.addons, (addon) => ({
      _tag: "Addon" as const,
      service: serviceName(addon),
      cycle: addon.cycle,
      recurring: due(addon.recurringAmount, itemTaxable(addon)),
      on,
    })),
    ...(domain === undefined || domain.expiresOn === null
      ? []
      : [{ _tag: "Domain" as const, id: domain.id, name: domain.name, on: domain.expiresOn }]),
  ] satisfies ReadonlyArray<Ending>;
});

/** One of them with all that its page tells. */
export const view = Effect.fn("Transitions.view")(function* (id: TransitionId) {
  const { read } = yield* Database;
  const from = yield* all;
  const [found] = yield* read
    .select({ id: from.id, kind: from.kind, state: from.state, day: from.day })
    .from(from)
    .where(eq(from.id, id));
  const { kind, state } = yield* asked(Effect.succeed(found));
  const [entry] = yield* entriesOf(found === undefined ? [] : [found]);
  const told = yield* asked(Effect.succeed(entry));
  const [change] = kind === "change" ? yield* changesWith([id]) : [];
  const invoice = change?.lines[0]?.invoice;
  const service = yield* known(
    read.query.services.findFirst({ where: { id: told.service.id }, columns: { nextInvoice: true } }),
  );
  return {
    ...told,
    invoice: invoice === undefined ? null : Struct.pick(invoice, ["id", "number", "status"]),
    isRevocable: state === "scheduled" && (change === undefined || !isBilled(change, service)),
    endings:
      kind === "cancellation" && state === "scheduled" && told.day !== null
        ? yield* endingsOf(told.service.id, told.day)
        : [],
  } satisfies TransitionView;
});
