/** What staff look up about the past: who did what, and what other systems were asked. */
import {
  and,
  type AnyColumn,
  count,
  countDistinct,
  eq,
  inArray,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { Array, DateTime, Effect, Struct } from "effect";

import { EventName, isOf } from "#domain/Hooks";
import { ActivityId, type CustomerId, MistakeId, ModuleLogId } from "#domain/Ids";
import type { ActivityEntry, CallAttempt, MistakeEntry, ModuleLogEntry, TimelineFilter } from "#domain/Logs";
import type { LogFilter, RecordId } from "#domain/Matter";
import { pageOf, size } from "#domain/Page";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given, isFrom, joined, matching, searchable, since, within } from "./database/Search.ts";
import { asked, first, known, Office } from "./Operation.ts";
import { ofMistake, ofName } from "./Reference.ts";

const { customers, invoiceItems, orders } = tables;

/** What each log says of an entry, whatever it is a log of. */
interface Kept {
  readonly createdAt: SQLWrapper;
  readonly occasion: SQLWrapper;
  /** The IDs of the records that the entry is about. */
  readonly names: SQLWrapper;
  /** Whose account it is about, where the log knows it. */
  readonly customerId?: SQLWrapper;
  /** Who signs in, if it is about that. */
  readonly userId?: SQLWrapper;
}

/** A mistake knows who met it, and says of nothing else that it is about it, as that could be anything. */
const nobody = sql`'[]'::jsonb`;

/** Whether an entry names a record, or an invoice for it: what is done about that is done about what it is for. */
const namingAny = (names: SQLWrapper, about: RecordId) =>
  sql`${names} ?| array(select ${about}::text union all
    select ${orders.invoiceId}::text from ${orders} where ${orders.id} = ${about} union all
    select ${invoiceItems.invoiceId}::text from ${invoiceItems}
    where ${or(sql`${invoiceItems.serviceId} = ${about}`, sql`${invoiceItems.domainId} = ${about}`)})`;

/** Whether an entry is meant, as far as every log is asked alike. All that one may look for in it is its text. */
export const inLog = Effect.fnUntraced(function* (filter: LogFilter) {
  const { settings } = yield* Office;
  const { read } = yield* Database;
  const zone = DateTime.zoneToString(settings.timeZone);
  const { about, from, occasion, search, until } = filter;
  const customer = matching(search, searchable.customer(customers));
  const named = read.select({ id: customers.id }).from(customers).where(customer);
  const isAbout = (whose: SQLWrapper | undefined) => (whose === undefined ? undefined : sql`${whose} = ${about}`);
  return ({ createdAt, customerId, names, occasion: its, userId }: Kept, text: SQL) =>
    and(
      about === undefined ? undefined : or(namingAny(names, about), isAbout(customerId), isAbout(userId)),
      occasion === undefined ? undefined : sql`${its} = ${occasion}`,
      from === undefined && until === undefined ? undefined : within(createdAt, { ...filter, zone }),
      customer === undefined
        ? undefined
        : or(matching(search, text), customerId === undefined ? undefined : inArray(customerId, named)),
    );
});

/** Finds the one who did something, whichever of these it was. */
export const whoActed = {
  admin: { columns: { name: true } },
  user: { columns: { name: true } },
} as const;

type Named = { readonly name: string } | null;

/** The name of the administrator or the person who acted. */
export const nameOf = ({ admin, user }: { readonly admin: Named; readonly user: Named }): string | null =>
  (admin ?? user)?.name ?? null;

/** What an entry of the log is about. */
export const entry = {
  columns: { id: true, actor: true, activity: true, program: true, ip: true, createdAt: true },
  with: { ...whoActed, person: { columns: { id: true, name: true } }, customer: ofName },
  orderBy: { id: "desc" },
} as const;

type Found = Omit<ActivityEntry, "name"> & Record<"admin" | "user", Named>;

export const entryOf = ({ admin, user, ...shown }: Found): ActivityEntry => ({
  ...shown,
  name: nameOf({ admin, user }),
});

/** What can be asked of what was done. */
type ActivityFilter = LogFilter &
  Pick<TimelineFilter, "actor" | "adminId" | "area" | "before" | "event" | "network" | "program">;

/** What was done, the latest first: anything, or only what is of some kinds. */
export const activities = Effect.fn("Logs.activities")(function* (
  filter: ActivityFilter,
  /** What of the log the reader is told, if not all of it. */
  told?: (activity: AnyColumn) => SQL | undefined,
) {
  const { read } = yield* Database;
  const { actor, adminId, area, before, event, network, program } = filter;
  const isMeant = yield* inLog(filter);
  const events = area === undefined ? undefined : Array.filter(EventName.literals, (name) => isOf(area, name));
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      id: since(ActivityId, before),
      program: given(program),
      actor: given(actor),
      ...(adminId === undefined ? {} : { actorId: adminId }),
      RAW: (logged) =>
        given(
          and(
            isMeant(logged, searchable.activity(logged)),
            events === undefined ? undefined : inArray(sql`${logged.activity} ->> '_tag'`, events),
            told?.(logged.activity),
            event === undefined ? undefined : sql`${logged.activity} ->> '_tag' = ${event}`,
            network === undefined ? undefined : isFrom(sql`nullif(${logged.ip}, '')::inet`, network),
          ),
        ),
    },
    limit: size + 1,
  });
  return pageOf(Array.map(found, entryOf));
});

/** One thing that was done. */
export const activityOf = Effect.fn("Logs.activityOf")(function* (id: RecordId) {
  const { read } = yield* Database;
  const { occasion, ...found } = yield* asked(
    read.query.activities.findFirst({
      ...entry,
      columns: { ...entry.columns, occasion: true },
      where: { id: ActivityId.make(id) },
    }),
  );
  return { occasion, entry: entryOf(found) };
});

/** Some entries by their IDs, the latest first. */
export const some = Effect.fn("Logs.some")(function* (ids: ReadonlyArray<ActivityId>) {
  const { read } = yield* Database;
  return Array.map(yield* read.query.activities.findMany({ ...entry, where: { id: { in: [...ids] } } }), entryOf);
});

/** When a customer has asked for news and offers and when they ended them, the latest first. */
export const consents = Effect.fn("Logs.consents")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      customerId,
      RAW: ({ activity }) => sql`${activity} ->> '_tag' in ('ConsentGiven', 'ConsentWithdrawn')`,
    },
  });
  return Array.map(found, entryOf);
});

const call = {
  columns: { id: true, matters: true, module: true, action: true, failed: true, took: true, createdAt: true },
  with: { customer: ofName },
} as const;

/** What panels, registrars and processors were asked, the latest first. */
export const calls = Effect.fn("Logs.calls")(function* (
  filter: LogFilter & Pick<TimelineFilter, "before" | "module" | "only">,
) {
  const { read } = yield* Database;
  const { before, module, only } = filter;
  const isMeant = yield* inLog(filter);
  const found: ReadonlyArray<ModuleLogEntry> = yield* read.query.moduleLogs.findMany({
    ...call,
    where: {
      id: since(ModuleLogId, before),
      module: given(module),
      failed: given(only === undefined ? undefined : true),
      RAW: (kept) => given(isMeant(kept, joined(kept.action, kept.request, kept.response))),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(found);
});

/** So many times before and after a call are told that the same was asked. */
const attemptsAround = 5;

/** One time that another system was asked, with what was said, and how the same went before and after it. */
export const callOf = Effect.fn("Logs.callOf")(function* (entryId: RecordId) {
  const { read } = yield* Database;
  const id = ModuleLogId.make(entryId);
  const { names, occasion, ...found } = yield* asked(
    read.query.moduleLogs.findFirst({
      ...call,
      columns: { ...call.columns, names: true, request: true, response: true, occasion: true },
      where: { id },
    }),
  );
  const around = (side: "gt" | "lte", order: "asc" | "desc") =>
    read.query.moduleLogs.findMany({
      columns: { id: true, failed: true, took: true, createdAt: true },
      where: {
        module: found.module,
        action: found.action,
        id: { [side]: id },
        RAW: (kept) => eq(kept.names, names),
      },
      orderBy: { id: order },
      limit: side === "gt" ? attemptsAround : attemptsAround + 1,
    });
  const later = yield* around("gt", "asc");
  const attempts: ReadonlyArray<CallAttempt> = [...Array.reverse(later), ...(yield* around("lte", "desc"))];
  return { occasion, entry: { ...found, attempts } };
});

/** At what wsctl itself has failed, the latest first. */
export const mistakes = Effect.fn("Logs.mistakes")(function* (filter: LogFilter & Pick<TimelineFilter, "before">) {
  const { read } = yield* Database;
  const isMeant = yield* inLog(filter);
  const found: ReadonlyArray<MistakeEntry> = yield* read.query.mistakes.findMany({
    ...ofMistake,
    where: {
      id: since(MistakeId, filter.before),
      RAW: (kept) =>
        given(
          isMeant(
            { ...Struct.pick(kept, ["createdAt", "customerId", "occasion"]), names: nobody },
            searchable.mistake(kept),
          ),
        ),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(found);
});

/** One time that wsctl has failed, and how often it did at the same address. */
export const mistakeOf = Effect.fn("Logs.mistakeOf")(function* (id: RecordId) {
  const { read } = yield* Database;
  const { occasion, ...found } = yield* asked(
    read.query.mistakes.findFirst({
      columns: { ...ofMistake.columns, version: true, occasion: true },
      with: ofMistake.with,
      where: { id: MistakeId.make(id) },
    }),
  );
  const { method, path } = found;
  const latest: ReadonlyArray<MistakeEntry> = yield* read.query.mistakes.findMany({
    ...ofMistake,
    where: { method, path },
    orderBy: { id: "desc" },
    limit: size,
  });
  const alike = yield* known(
    first(
      read
        .select({
          times: count(),
          customers: countDistinct(tables.mistakes.customerId),
          firstAt: sql<DateTime.Utc>`min(${tables.mistakes.createdAt})`.mapWith(tables.mistakes.createdAt),
          lastAt: sql<DateTime.Utc>`max(${tables.mistakes.createdAt})`.mapWith(tables.mistakes.createdAt),
        })
        .from(tables.mistakes)
        .where(and(eq(tables.mistakes.method, method), eq(tables.mistakes.path, path))),
    ),
  );
  return { occasion, entry: { ...found, ...alike, latest } };
});
