/** The calendar of the staff: events that they write down, and everything that is due on a day. */
import { and, between, eq, inArray, isNull, ne, type SQL, sql } from "drizzle-orm";
import type { AnyPgTable, PgColumn } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Option, Order, Schema, Stream } from "effect";

import {
  type CalendarEntry,
  type CalendarEventInput,
  type CalendarWindow,
  type DayEntries,
  EntryKind,
  needsOfEntry,
  occurrence,
} from "#domain/Calendar";
import { addDays, CalendarDate, daysUntil } from "#domain/CalendarDate";
import { type CalendarEventId, ServiceAddonId, TodoId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
import { ofName, ofProduct } from "./Reference.ts";
import { places } from "./Search.ts";
import { self } from "./Staff.ts";

const { calendarEvents, domains, serviceAddons, services, todos } = tables;

/** Records that are due on a day, and how those that are named are read. */
interface Source<E, R> {
  readonly table: AnyPgTable & { readonly id: PgColumn };
  readonly day: PgColumn;
  readonly which: SQL | undefined;
  readonly load: (
    ids: ReadonlyArray<string>,
  ) => Effect.Effect<ReadonlyArray<readonly [id: string, entry: CalendarEntry]>, E, R>;
}
const source = <E, R>(from: Source<E, R>) => from;

const sources = {
  Todo: source({
    table: todos,
    day: todos.dueOn,
    which: ne(todos.status, "done"),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.todos.findMany({
        where: { id: { in: Array.map(ids, (id) => TodoId.make(id)) } },
        columns: { id: true, title: true, status: true },
        with: { assignee: { columns: { id: true, name: true } } },
      });
      return Array.map(found, (todo) => [todo.id, { _tag: "Todo", ...todo }]);
    }),
  }),
  Service: source({
    table: services,
    day: services.nextDue,
    which: inArray(services.status, LiveServiceStatus.literals),
    load: places.Service.load,
  }),
  Addon: source({
    table: serviceAddons,
    day: serviceAddons.nextDue,
    which: inArray(serviceAddons.status, LiveServiceStatus.literals),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.serviceAddons.findMany({
        where: { id: { in: Array.map(ids, (id) => ServiceAddonId.make(id)) } },
        columns: { id: true, name: true, status: true },
        with: {
          service: { columns: { id: true, domain: true }, with: { product: ofProduct, customer: ofName } },
        },
      });
      return Array.map(found, ({ service: { customer, product, ...service }, ...addon }) => [
        addon.id,
        { _tag: "Addon", ...addon, service: { ...service, product: product.name }, customer },
      ]);
    }),
  }),
  Domain: source({
    table: domains,
    day: domains.nextDue,
    which: inArray(domains.status, LiveDomainStatus.literals),
    load: places.Domain.load,
  }),
};
const DueKind = EntryKind.pick(["Todo", "Service", "Addon", "Domain"]);

const Named = Schema.Struct({ kind: DueKind, id: Schema.String, day: CalendarDate, count: Schema.Int });
const decode = Schema.decodeUnknownEffect(Schema.Array(Named));

/** What is due on each day. Of a day with thousands, only as many are read as are named. */
const due = Effect.fnUntraced(function* (kinds: ReadonlyArray<typeof DueKind.Type>, window: CalendarWindow) {
  const { from, to, each = 5 } = window;
  if (Array.isReadonlyArrayEmpty(kinds)) return [];
  const { stream } = yield* Database;
  const { permissions } = yield* self;
  const queries = Array.map(kinds, (kind, rank) => {
    const { day, table, which } = sources[kind];
    // To-dos about domains are only for staff who may see domains.
    const isSeen = kind === "Todo" && !grants(permissions, "services") ? isNull(todos.domainId) : undefined;
    return sql`(select ${kind}::text as kind, ${rank}::int as rank, id, day::text, count, place from (
      select ${table.id} as id, ${day} as day, (count(*) over (partition by ${day}))::int as count,
        row_number() over (partition by ${day} order by ${table.id}) as place
      from ${table} where ${and(between(day, from, to), which, isSeen)}
    ) as found where place <= ${each})`;
  });
  const rows = yield* Stream.runCollect(stream(sql`${sql.join(queries, sql` union all `)} order by day, rank, place`));
  const named = yield* Effect.orDie(decode(rows));
  if (!Array.isReadonlyArrayNonEmpty(named)) return [];
  const loaded = HashMap.fromIterable<string, CalendarEntry>(
    yield* Effect.forEach(
      kinds,
      (kind) =>
        sources[kind].load(
          Array.map(
            Array.filter(named, (one) => one.kind === kind),
            ({ id }) => id,
          ),
        ),
      { concurrency: 2 },
    ).pipe(Effect.map(Array.flatten)),
  );
  return Array.map(
    Array.groupWith(named, (one, other) => one.day === other.day && one.kind === other.kind),
    (group): DayEntries => {
      const { count, day, kind } = Array.headNonEmpty(group);
      return { day, kind, count, entries: Array.getSomes(Array.map(group, ({ id }) => HashMap.get(loaded, id))) };
    },
  );
});

/** The events of each day. Those that come again are written down once, and found for each day anew. */
const events = Effect.fnUntraced(function* ({ from, to }: CalendarWindow) {
  const { read } = yield* Database;
  const found = yield* read.query.calendarEvents.findMany({
    where: {
      startsOn: { lte: to },
      OR: [{ endsOn: { gte: from } }, { repeats: { isNotNull: true } }],
    },
    orderBy: { startsAt: "asc", title: "asc" },
  });
  return Array.flatMap(
    Array.makeBy(daysUntil(from, to) + 1, (index) => addDays(from, index)),
    (day) => {
      const entries = Array.flatMap(found, (event) =>
        Option.match(occurrence(event, day), {
          onNone: () => [],
          onSome: ({ endsOn, startsOn }): ReadonlyArray<CalendarEntry> => {
            const { endsAt, id, startsAt, title } = event;
            return [{ _tag: "Event", id, title, startsOn, startsAt, endsOn, endsAt }];
          },
        }),
      );
      return entries.length === 0 ? [] : [{ day, kind: "Event", count: entries.length, entries } satisfies DayEntries];
    },
  );
});

/** What each day has, and how much of it. Events are never shortened. */
export const days = Effect.fn("Calendar.days")(function* (window: CalendarWindow) {
  const { permissions } = yield* self;
  const isWanted = (kind: EntryKind) => {
    const needs = needsOfEntry[kind];
    return (window.kind === undefined || window.kind === kind) && (needs === "any" || grants(permissions, needs));
  };
  const own = isWanted("Event") ? yield* events(window) : [];
  const others = yield* due(Array.filter(DueKind.literals, isWanted), window);
  return Array.sortWith([...own, ...others], ({ day }) => day, Order.String);
});

export const event = Effect.fn("Calendar.event")(function* (id: CalendarEventId) {
  const { read } = yield* Database;
  return yield* asked(read.query.calendarEvents.findFirst({ where: { id } }));
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "calendarEvent", name });

export const add = Effect.fn("Calendar.add")(function* (input: CalendarEventInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(calendarEvents).values(input).returning({ id: calendarEvents.id })));
  yield* saved(input.title);
  return id;
});

export const edit = Effect.fn("Calendar.edit")(function* (id: CalendarEventId, input: CalendarEventInput) {
  const writer = yield* Writer;
  yield* event(id);
  yield* writer.update(calendarEvents).set(input).where(eq(calendarEvents.id, id));
  yield* saved(input.title);
});

export const remove = Effect.fn("Calendar.remove")(function* (id: CalendarEventId) {
  const writer = yield* Writer;
  const { title } = yield* event(id);
  yield* writer.delete(calendarEvents).where(eq(calendarEvents.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "calendarEvent", name: title });
});
