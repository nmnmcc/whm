/** The calendar of the staff: events that they write down, and everything that is done or has to be done on a day. */
import { and, between, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import type { AnyPgTable, PgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, HashMap, Number, Option, Order, Record, Schema, Stream, Struct } from "effect";

import {
  type CalendarEntry,
  type CalendarEventInput,
  CalendarKind,
  type CalendarWindow,
  type DayEntries,
  type EventTime,
  foretold,
  needsOfKind,
  occurrence,
  PlacedEvent,
} from "#domain/Calendar";
import * as CalendarDate from "#domain/CalendarDate";
import { ClockTime, clockOf, momentAt } from "#domain/ClockTime";
import { ScheduledTask } from "#domain/DailySchedule";
import type { DailySubject } from "#domain/DailyWork";
import type { CalendarEventId, DailyRunId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import * as DailyHistory from "./DailyHistory.ts";
import * as DailySchedule from "./DailySchedule.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Network from "./Network.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { places } from "./Search.ts";
import { self } from "./Staff.ts";
import * as Workbench from "./Workbench.ts";

const { calendarEvents, domains, services } = tables;

type Span = Pick<CalendarWindow, "from" | "to">;

interface Window extends Span {
  readonly each: number;
}

/** What is of one kind on some days, in the order in which a day has it. */
type Days = ReadonlyArray<Omit<DayEntries, "kind">>;

type Placed = Extract<CalendarEntry, { readonly _tag: "Event" | "Work" }>;

/** What takes whole days comes first, and then what begins first. */
const byTime = Order.mapInput(Order.String, ({ startsAt }: Placed) => startsAt ?? "");

/** The events of each day, and the planned work. What comes again is written down once, and found for each day anew. */
const events = Effect.fnUntraced(function* ({ from, to }: Span) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const own = yield* read.query.calendarEvents.findMany({
    where: {
      startsOn: { lte: to },
      OR: [{ endsOn: { gte: from } }, { repeats: { isNotNull: true } }],
    },
    orderBy: { title: "asc" },
  });
  const work = Array.map(
    yield* Network.plannedWork({
      from: DateTime.toUtc(momentAt(from, midnight, settings.timeZone)),
      until: DateTime.toUtc(momentAt(CalendarDate.addDays(to, 1), midnight, settings.timeZone)),
    }),
    (issue) => ({ _tag: "Work", id: issue.id, title: issue.title, ...timeOf(issue, settings.timeZone) }) as const,
  );
  return Array.flatMap(
    Array.makeBy(CalendarDate.daysUntil(from, to) + 1, (index) => CalendarDate.addDays(from, index)),
    (day) => {
      const found = Array.flatMap(own, (event) =>
        Option.match(occurrence(event, day), {
          onNone: () => [],
          onSome: (days): ReadonlyArray<Placed> => {
            const { repeats, serverId: _, until: _until, ...shown } = event;
            return [{ _tag: "Event", ...shown, ...days, repeats: repeats !== null }];
          },
        }),
      );
      const planned = Array.filter(work, ({ endsOn, startsOn }) => startsOn <= day && day <= endsOn);
      const entries = Array.sort([...found, ...planned], byTime);
      return entries.length === 0 ? [] : [{ day, count: entries.length, entries }];
    },
  );
});

/** All events of some days and the planned work, each time that they take place once. */
export const occurrences = (days: Span) =>
  Effect.map(events(days), (found) =>
    Array.dedupeWith(
      Array.flatMap(found, ({ entries }) => entries),
      (one: Placed, other: Placed) => one.id === other.id && one.startsOn === other.startsOn,
    ),
  );

const midnight = ClockTime.make("00:00");

/** When planned work takes place, on the clocks of the operator. What ends at midnight does not reach into the next day. */
const timeOf = (
  { endsAt, startsAt }: { readonly startsAt: DateTime.Utc; readonly endsAt: DateTime.Utc | null },
  zone: DateTime.TimeZone,
): EventTime => {
  const shown = (at: DateTime.Utc) => {
    const local = DateTime.setZone(at, zone);
    return { day: CalendarDate.ofInstant(local), clock: clockOf(local) };
  };
  const from = shown(startsAt);
  const until = endsAt === null ? null : shown(endsAt);
  if (until === null) return { startsOn: from.day, startsAt: from.clock, endsOn: from.day, endsAt: null };
  const isWhole = until.clock === midnight && from.day < until.day;
  const endsOn = isWhole ? CalendarDate.addDays(until.day, -1) : until.day;
  if (isWhole && from.clock === midnight) return { startsOn: from.day, startsAt: null, endsOn, endsAt: null };
  return { startsOn: from.day, startsAt: from.clock, endsOn: until.day, endsAt: until.clock };
};

/** What has to be done on each day, besides what customers owe. */
const due = Effect.fnUntraced(function* (window: Window) {
  return Array.map(yield* Workbench.byDay(window), ({ entries, ...one }): Days[number] => ({
    ...one,
    entries: Array.map(entries, (entry) => ({ _tag: "Due", ...entry })),
  }));
});

/** What a task has done on a day, or will do. */
interface Work {
  readonly day: CalendarDate.CalendarDate;
  readonly at: DateTime.Utc;
  readonly task: ScheduledTask;
  readonly count: number;
  readonly subject: DailySubject | null;
  readonly runId: DailyRunId | null;
}

const isScheduled = Schema.is(ScheduledTask);

const byTask = Order.mapInput(Order.Number, ({ task }: Work) => ScheduledTask.literals.indexOf(task));

/** What the daily work has done on each day, and what it will do as far as that can be told. */
const automatic = Effect.fnUntraced(function* ({ each, from, to }: Window) {
  const { settings, today } = yield* Office;
  const done = from <= today ? yield* DailyHistory.byDay({ from, to }) : [];
  const times = Number.clamp(CalendarDate.daysUntil(today, to) + 1, { minimum: 0, maximum: foretold });
  const coming = times === 0 ? [] : yield* DailySchedule.byDay(times);
  const ahead = Array.filter(coming, ({ day }) => from <= day && day <= to);
  const all: ReadonlyArray<Work> = [
    ...Array.flatMap(done, ({ task, ...one }): ReadonlyArray<Work> => (isScheduled(task) ? [{ ...one, task }] : [])),
    ...Array.map(ahead, (one): Work => ({ ...one, runId: null })),
  ];
  return Array.map(
    Record.values(Array.groupBy(Array.sort(all, byTask), ({ day }): string => day)),
    (group): Days[number] => ({
      day: Array.headNonEmpty(group).day,
      count: group.length,
      entries: Array.map(Array.take(group, each), ({ at, count, runId, subject, task }) => ({
        _tag: "Task",
        task,
        at: clockOf(DateTime.setZone(at, settings.timeZone)),
        count,
        subject,
        runId,
      })),
    }),
  );
});

/** Records that something happens to on a day, and how those that are named are read. */
interface Source<E, R> {
  readonly table: AnyPgTable & { readonly id: PgColumn };
  readonly day: PgColumn;
  readonly which: SQL | undefined;
  readonly load: (
    ids: ReadonlyArray<string>,
  ) => Effect.Effect<ReadonlyArray<readonly [id: string, entry: CalendarEntry]>, E, R>;
}
const source = <E, R>(from: Source<E, R>) => from;

const isLive = inArray(domains.status, LiveDomainStatus.literals);
const domainsOf = (isExpiry: boolean) =>
  Effect.fnUntraced(function* (ids: ReadonlyArray<string>) {
    return Array.map(yield* places.Domain.load(ids), ([id, domain]) => [id, { ...domain, isExpiry }] as const);
  });

const renewed = {
  service: source({
    table: services,
    day: services.nextDue,
    which: inArray(services.status, LiveServiceStatus.literals),
    load: places.Service.load,
  }),
  domain: source({ table: domains, day: domains.nextDue, which: isLive, load: domainsOf(false) }),
  // Of one that is renewed on the day on which it expires, the renewal says enough.
  expiry: source({
    table: domains,
    day: domains.expiresOn,
    which: and(isLive, ne(domains.expiresOn, domains.nextDue)),
    load: domainsOf(true),
  }),
};
const Renewed = Schema.Literals(["service", "domain", "expiry"]);

const Named = Schema.Struct({ of: Renewed, id: Schema.String, day: CalendarDate.CalendarDate, count: Schema.Int });
const decode = Schema.decodeUnknownEffect(Schema.Array(Named));

/** What is renewed or expires on each day. Of a day with thousands, only as many are read as are named. */
const renewals = Effect.fnUntraced(function* ({ each, from, to }: Window) {
  const { stream } = yield* Database;
  const all = Array.map(Renewed.literals, (of, rank) => {
    const { day, table, which } = renewed[of];
    return sql`select ${of}::text as of, ${rank}::int as rank, ${table.id} as id, ${day} as day
      from ${table} where ${and(between(day, from, to), which)}`;
  });
  const named = yield* Effect.orDie(
    Effect.flatMap(
      Stream.runCollect(
        stream(sql`select of, id, day::text, count from (
          select *, (count(*) over (partition by day))::int as count,
            row_number() over (partition by day order by rank, id) as place
          from (${sql.join(all, sql` union all `)}) as found
        ) as placed where place <= ${each} order by day, place`),
      ),
      decode,
    ),
  );
  if (!Array.isReadonlyArrayNonEmpty(named)) return [];
  const loaded = HashMap.fromIterable(
    Array.flatten(
      yield* Effect.forEach(Renewed.literals, (of) =>
        Effect.map(
          renewed[of].load(
            Array.map(
              Array.filter(named, (one) => one.of === of),
              Struct.get("id"),
            ),
          ),
          Array.map(([id, entry]) => [`${of} ${id}`, entry] as const),
        ),
      ),
    ),
  );
  return Array.map(
    Array.groupWith(named, (one, other) => one.day === other.day),
    (group): Days[number] => {
      const { count, day } = Array.headNonEmpty(group);
      return {
        day,
        count,
        entries: Array.getSomes(Array.map(group, ({ id, of }) => HashMap.get(loaded, `${of} ${id}`))),
      };
    },
  );
});

/** So many of each kind a day names, if nobody says otherwise. */
const usual = 5;

/** What each day has, and how much of it. */
export const days = Effect.fn("Calendar.days")(function* ({ each = usual, from, kind, to }: CalendarWindow) {
  const { permissions } = yield* self;
  const window = { from, to, each };
  const kinds = {
    event: events(window),
    due: due(window),
    automatic: automatic(window),
    renewal: renewals(window),
  };
  const found = yield* Effect.forEach(
    Array.filter(CalendarKind.literals, (one) => {
      const needs = needsOfKind[one];
      return (kind === undefined || kind === one) && (needs === "any" || grants(permissions, needs));
    }),
    (one) =>
      Effect.gen(function* () {
        const held: Days = yield* kinds[one];
        return Array.map(held, (day): DayEntries => ({ ...day, kind: one }));
      }),
  );
  return Array.sortWith(Array.flatten(found), ({ day }) => day, Order.String);
});

export const event = Effect.fn("Calendar.event")(function* (id: CalendarEventId) {
  const { read } = yield* Database;
  return yield* asked(read.query.calendarEvents.findFirst({ where: { id } }));
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "calendarEvent", name });

/** Tells customers of work at a server, and has it as an issue of the network from then on. */
const publish = Effect.fnUntraced(function* (
  { endsAt, endsOn, serverId, startsAt, startsOn, text, title }: Omit<CalendarEventInput, "publish">,
  isMailed: boolean,
) {
  const { settings } = yield* Office;
  const at = (day: CalendarDate.CalendarDate, clock: ClockTime) =>
    DateTime.toUtc(momentAt(day, clock, settings.timeZone));
  // What has no time takes whole days. Of what has only a beginning, nobody knows when it is over on that day.
  const isOpen = endsAt === null && startsAt !== null && startsOn === endsOn;
  const id = yield* Network.addIssue({
    title: { [settings.language]: title },
    kind: "maintenance",
    serverId,
    parts: [],
    priority: "medium",
    startsAt: at(startsOn, startsAt ?? midnight),
    update: {
      status: "scheduled",
      body: { [settings.language]: text },
      endsAt: isOpen ? null : endsAt === null ? at(CalendarDate.addDays(endsOn, 1), midnight) : at(endsOn, endsAt),
      nextAt: null,
      isMailed,
    },
  });
  return PlacedEvent.cases.Issue.make({ id });
});

export const add = Effect.fn("Calendar.add")(function* ({ publish: told, ...input }: CalendarEventInput) {
  if (told !== null) return yield* publish(input, told.isMailed);
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(calendarEvents).values(input).returning({ id: calendarEvents.id })));
  yield* saved(input.title);
  return PlacedEvent.cases.Event.make({ id });
});

export const edit = Effect.fn("Calendar.edit")(function* (
  id: CalendarEventId,
  { publish: told, ...input }: CalendarEventInput,
) {
  const writer = yield* Writer;
  yield* event(id);
  if (told !== null) {
    yield* writer.delete(calendarEvents).where(eq(calendarEvents.id, id));
    return yield* publish(input, told.isMailed);
  }
  yield* writer.update(calendarEvents).set(input).where(eq(calendarEvents.id, id));
  yield* saved(input.title);
  return PlacedEvent.cases.Event.make({ id });
});

/** Moves an event. One that comes again is moved as a whole, and comes at least once. */
export const move = Effect.fn("Calendar.move")(function* (id: CalendarEventId, time: EventTime) {
  const writer = yield* Writer;
  const { title, until } = yield* event(id);
  yield* writer
    .update(calendarEvents)
    .set({ ...time, until: until === null ? null : CalendarDate.max(until, time.startsOn) })
    .where(eq(calendarEvents.id, id));
  yield* saved(title);
});

export const remove = Effect.fn("Calendar.remove")(function* (id: CalendarEventId) {
  const writer = yield* Writer;
  const { title } = yield* event(id);
  yield* writer.delete(calendarEvents).where(eq(calendarEvents.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "calendarEvent", name: title });
});
