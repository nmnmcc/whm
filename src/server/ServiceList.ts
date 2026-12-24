/** The services of all customers, as staff look for them: where each of them is, and what comes of it next. */
import { and, inArray, or, type RelationsFilter, sql, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, HashMap, HashSet, Option, Order } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type {
  ServiceCounts,
  ServiceCountsFilter,
  ServiceState,
  StaffServiceEntry,
  StaffServiceFilter,
} from "#domain/Services";
import { type CancelKind, isLiveService, isRunningService, LiveServiceStatus } from "#domain/Vocabulary";

import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import type { relations } from "./database/relations.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import { isSetup } from "./Failures.ts";
import { suspendedAfter, unpaidFor } from "./LateServices.ts";
import { Office } from "./Operation.ts";
import { ofPayer, payerFrom } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Taxes from "./Taxes.ts";

const { customers, failures } = tables;

/** The services that their panels could not set up. Nobody has tried it again or done without it since. */
const unmade = (ids: SQLWrapper) => sql`exists (select from ${failures} where ${isSetup(failures, ids)})`;

/** What the database is asked of services. */
type Condition = RelationsFilter<typeof relations.services, typeof relations>;

/** What is true of the services in a state. */
const inState = (state: ServiceState, { settings, today }: Office["Service"]): Condition => {
  const { suspendAfter, terminateAfter } = settings;
  if (state === "failed") return { status: "pending", RAW: ({ id }) => unmade(id) };
  if (state === "pending") return { status: "pending", RAW: ({ id }) => sql`not ${unmade(id)}` };
  if (state === "suspending")
    return suspendAfter === null ? { RAW: sql`false` } : suspendedAfter(1, today, { isToday: false });
  if (state === "ending")
    return {
      status: { in: [...LiveServiceStatus.literals] },
      OR: [
        { endsOn: { isNotNull: true } },
        { cancelRequests: { done: false } },
        ...(terminateAfter === null
          ? []
          : [
              {
                status: "suspended",
                RAW: ({ suspension }: Pick<typeof tables.services, "suspension">) =>
                  sql`${suspension} ->> '_tag' = 'Overdue'`,
                ...unpaidFor(1, today),
              } as const,
            ]),
      ],
    };
  return { status: state };
};

type ServiceSelection = Omit<StaffServiceFilter, "before">;

/** What a filter asks of services. */
const meant = Effect.fnUntraced(function* (filter: ServiceSelection) {
  const { read } = yield* Database;
  const office = yield* Office;
  const { customerId, cycle, orderId, productId, search, serverId, status } = filter;
  const theirs = matching(search, searchable.customer(customers));
  const condition: Condition = {
    customerId: given(customerId),
    cycle: given(cycle),
    orderId: given(orderId),
    productId: given(productId),
    serverId: given(serverId),
    RAW: (service) =>
      given(
        theirs === undefined
          ? undefined
          : or(
              matching(search, searchable.service(service)),
              sql`${service.customerId} in ${read.select({ id: customers.id }).from(customers).where(theirs)}`,
            ),
      ),
    AND: given(status === undefined ? undefined : [inState(status, office)]),
  };
  return condition;
});

/** The IDs of the services that match, for a query about something else of them. */
export const thoseThatMatch = Effect.fn("ServiceList.thoseThatMatch")(function* (filter: ServiceSelection) {
  const { read } = yield* Database;
  return read.query.services.findMany({ where: yield* meant(filter), columns: { id: true } });
});

/** The same as they are, those of the latest first. */
export const idsOf = Effect.fn("ServiceList.idsOf")(function* (filter: ServiceSelection, most: number) {
  const { read } = yield* Database;
  return yield* read.query.services.findMany({
    where: yield* meant(filter),
    columns: { id: true },
    orderBy: { id: "desc" },
    limit: most,
  });
});

/** How many services match in each part of the list. */
export const counts = Effect.fn("ServiceList.counts")(function* (filter: ServiceCountsFilter) {
  const { read } = yield* Database;
  const inPart = (part: Pick<ServiceSelection, "status">) =>
    Effect.flatMap(thoseThatMatch({ ...filter, ...part }), (found) => read.$count(sql`(${found}) as found`));
  return yield* Effect.all(
    {
      all: inPart({}),
      pending: inPart({ status: "pending" }),
      failed: inPart({ status: "failed" }),
      suspending: inPart({ status: "suspending" }),
      suspended: inPart({ status: "suspended" }),
      ending: inPart({ status: "ending" }),
    } satisfies Record<keyof ServiceCounts, unknown>,
    { concurrency: 3 },
  );
});

const select = Effect.fnUntraced(function* (where: Condition) {
  const { read } = yield* Database;
  return yield* read.query.services.findMany({
    where,
    columns: { ...Services.ofEntry.columns, username: true, gateway: true, spareUntil: true },
    with: {
      ...Services.ofEntry.with,
      customer: ofPayer,
      server: { columns: { id: true, name: true } },
      cancelRequests: { where: { done: false }, columns: { kind: true } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});
type Found = Effect.Success<ReturnType<typeof select>>[number];

/** Which of some services their panels could not set up. */
const unmadeAmong = Effect.fnUntraced(function* (ids: ReadonlyArray<ServiceId>) {
  const { read } = yield* Database;
  const { services } = tables;
  const found = yield* read
    .select({ id: services.id })
    .from(services)
    .where(and(inArray(services.id, ids), unmade(services.id)));
  return HashSet.fromIterable(Array.map(found, ({ id }) => id));
});

/** The day on which a service ends that is to be cancelled. */
const cancelledOn = (kind: CancelKind, { nextDue }: Found, today: CalendarDate.CalendarDate) =>
  kind === "immediate" || nextDue === null ? today : CalendarDate.max(nextDue, today);

/** What the list tells of services. */
const entriesOf = Effect.fnUntraced(function* (entries: ReadonlyArray<Found>) {
  const { today } = yield* Office;
  const taxation = yield* Taxes.now;
  const failed = yield* unmadeAmong(Array.flatMap(entries, ({ id, status }) => (status === "pending" ? [id] : [])));
  const stops = yield* Ahead.stopsOf(
    Array.dedupe(Array.flatMap(entries, ({ customer, status }) => (isLiveService(status) ? [customer.id] : []))),
  );
  // What is only due is not late yet, and so nothing is suspended for it so far.
  const isLate = ({ since }: Ahead.Stop) => since < today;
  const late = Ahead.earliest(Array.filter(stops.late, ({ on }) => on < today));
  const suspended = Ahead.earliest(Array.filter(stops.suspensions, isLate));
  const terminated = Ahead.earliest(Array.filter(stops.terminations, isLate));

  const stopOf = (service: Found) => {
    const { cancelRequests, endsOn, id, status } = service;
    if (!isLiveService(status)) return null;
    const days = [
      ...Option.toArray(HashMap.get(isRunningService(status) ? suspended : terminated, id)),
      ...(endsOn === null ? [] : [endsOn]),
      ...Array.map(cancelRequests, ({ kind }) => cancelledOn(kind, service, today)),
    ];
    return Array.isReadonlyArrayNonEmpty(days) ? Array.min(days, Order.String) : null;
  };

  return Array.map(entries, (service): StaffServiceEntry => {
    const { customer: payer, gateway, id, server, spareUntil, status, username } = service;
    const { customer, ...paying } = payerFrom(payer, taxation);
    return {
      ...Services.entryOf(service, paying),
      customer,
      server,
      username,
      gateway,
      spareUntil,
      hasFailed: HashSet.has(failed, id),
      overdueSince: isLiveService(status) ? Option.getOrNull(HashMap.get(late, id)) : null,
      stopsOn: stopOf(service),
    };
  });
});

/** The services that match, the newest first. */
export const list = Effect.fn("ServiceList.list")(function* ({ before, ...filter }: StaffServiceFilter) {
  const { entries, isLast } = pageOf(yield* select({ ...(yield* meant(filter)), id: after(before) }));
  return { entries: yield* entriesOf(entries), isLast };
});

/** Some services, not more than fit into a part of a list. */
export const those = Effect.fn("ServiceList.those")(function* (ids: ReadonlyArray<ServiceId>) {
  return Array.isReadonlyArrayEmpty(ids) ? [] : yield* entriesOf(yield* select({ id: { in: [...ids] } }));
});
