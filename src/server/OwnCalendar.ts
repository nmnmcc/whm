/**
 * The calendar of the staff in other calendar programs. These are signed in nowhere: they ask at an address that nobody can
 * guess, and get what the administrator who made it sees in the calendar.
 */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Result } from "effect";
import { Base64Url } from "effect/encoding";

import type { CalendarAddress, CalendarEntry, CalendarSharing } from "#domain/Calendar";
import * as CalendarDate from "#domain/CalendarDate";
import { momentAt } from "#domain/ClockTime";
import { NotFound } from "#domain/Errors";
import { type Due, type QueueEntry, Waiting } from "#domain/Workbench";
import type { Messages } from "#localization/Messages";

import { Actor, inPerson } from "./Actor.ts";
import * as Blocks from "./Blocks.ts";
import * as Calendar from "./Calendar.ts";
import { Database, Writer } from "./database/Database.ts";
import { admins } from "./database/schema/index.ts";
import * as ICalendar from "./ICalendar.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { ownCalendar, staffCalendarPage } from "./Site.ts";
import { self } from "./Staff.ts";
import { wordingFor } from "./Wording.ts";
import * as Workbench from "./Workbench.ts";

/** An address has nothing in it but its sealed ID, so nobody finds one, and one that has ended is an ID of nothing. */
const tokenOf = (id: string) =>
  Effect.map(
    Vault.use((vault) => vault.seal("calendar", Redacted.make(id))),
    (sealed) => Redacted.make(Base64Url.encode(sealed)),
  );

const idIn = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const sealed = Result.getSuccess(Base64Url.decode(Redacted.value(token)));
  return Option.isNone(sealed)
    ? Option.none()
    : Option.map(yield* Vault.use((vault) => vault.tryOpen("calendar", sealed.value)), Redacted.value);
});

/** Whether the one who asks has made an address. */
export const isShared = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id } = yield* self;
  const { calendarId } = yield* known(read.query.admins.findFirst({ where: { id }, columns: { calendarId: true } }));
  return { isShared: calendarId !== null } satisfies CalendarSharing;
}).pipe(Effect.withSpan("OwnCalendar.isShared"));

const addressOf = Effect.fnUntraced(function* (calendarId: string) {
  const { href } = yield* ownCalendar(yield* tokenOf(calendarId));
  return { href: Redacted.make(href) } satisfies CalendarAddress;
});

/** The address of the one who acts. If they have none, it is made. */
export const share = Effect.gen(function* () {
  const writer = yield* Writer;
  const { id } = yield* self;
  const own = eq(admins.id, id);
  const { calendarId } = yield* known(
    first(writer.select({ calendarId: admins.calendarId }).from(admins).where(own).for("update")),
  );
  if (calendarId !== null) return yield* addressOf(calendarId);
  const made = yield* known(
    first(
      writer
        .update(admins)
        .set({ calendarId: sql`gen_random_uuid()` })
        .where(own)
        .returning({ calendarId: sql<string>`${admins.calendarId}` }),
    ),
  );
  yield* audit({ _tag: "CalendarShared" });
  return yield* addressOf(made.calendarId);
}).pipe(Effect.withSpan("OwnCalendar.share"));

/** Ends the address of the one who acts, wherever it has been entered. */
export const unshare = Effect.gen(function* () {
  const writer = yield* Writer;
  const { id } = yield* self;
  const ended = yield* writer
    .update(admins)
    .set({ calendarId: null })
    .where(and(eq(admins.id, id), isNotNull(admins.calendarId)))
    .returning({ id: admins.id });
  if (Array.isReadonlyArrayNonEmpty(ended)) yield* audit({ _tag: "CalendarUnshared" });
}).pipe(Effect.withSpan("OwnCalendar.unshare"));

/** So many days back and ahead there are events. Programs ask again and again, and get what comes into reach. */
const reach = { back: 31, ahead: 366 };

/** So much that is due on a day is named. */
const most = 50;

type Occurrence = Extract<CalendarEntry, { readonly _tag: "Event" | "Work" }>;

/** When something takes place, by the clocks of the operator, on whole days or from one moment to another. */
const timeOf = ({ endsAt, endsOn, startsAt, startsOn }: Occurrence, zone: DateTime.TimeZone): ICalendar.Event["time"] =>
  startsAt === null
    ? { _tag: "Days", from: startsOn, to: endsOn }
    : {
        _tag: "Moments",
        from: DateTime.toUtc(momentAt(startsOn, startsAt, zone)),
        until: endsAt === null ? null : DateTime.toUtc(momentAt(endsOn, endsAt, zone)),
      };

const timeOfDue = (due: Due | null, day: CalendarDate.CalendarDate): ICalendar.Event["time"] =>
  due?._tag === "Moment" ? { _tag: "Moments", from: due.at, until: null } : { _tag: "Days", from: day, to: day };

/** What the calendar has for an address: events, planned work, and what waits for whoever made it. */
export const written = Effect.fn("OwnCalendar.written")(function* (token: Redacted.Redacted, ip: string) {
  const { read } = yield* Database;
  const calendarId = yield* asked(Effect.map(idIn(token), Option.getOrUndefined));
  const { id, ...reader } = yield* asked(
    read.query.admins.findFirst({
      where: { calendarId, disabled: false },
      columns: { id: true, language: true, timeZone: true },
    }),
  );
  // Where they may not sign in, no program shows their calendar either.
  if (!(yield* Blocks.isStaffPlace(ip))) return yield* new NotFound();
  return yield* entries(reader).pipe(Effect.provideService(Actor, inPerson(id, ip)));
});

const entries = Effect.fnUntraced(function* (reader: Pick<typeof admins.$inferSelect, "language" | "timeZone">) {
  const { now, settings, today } = yield* Office;
  const { messages, translate } = wordingFor({ ...reader, region: null }, settings);
  const window = { from: CalendarDate.addDays(today, -reach.back), to: CalendarDate.addDays(today, reach.ahead) };
  const events = yield* Effect.forEach(yield* Calendar.occurrences(window), (entry) =>
    Effect.gen(function* () {
      const isEvent = entry._tag === "Event";
      return {
        // One that comes again is a new one each time.
        id: `${entry.id}-${entry.startsOn}`,
        title: isEvent ? entry.title : translate(entry.title),
        description: isEvent ? entry.text : "",
        location: null,
        page: yield* staffCalendarPage({ day: entry.startsOn, ...(isEvent ? { edit: entry.id } : {}) }),
        time: timeOf(entry, settings.timeZone),
        updatedAt: now,
      };
    }),
  );
  const due = yield* Effect.forEach(yield* Workbench.byDay({ ...window, each: most }), ({ day, entries: waiting }) =>
    Effect.forEach(waiting, (entry) =>
      Effect.gen(function* () {
        return {
          id: `${entry.what._tag}-${entry.id}`,
          title: yield* titleOf(entry, messages),
          description: "",
          location: null,
          page: yield* staffCalendarPage({ day }),
          time: timeOfDue(entry.due, day),
          updatedAt: now,
        };
      }),
    ),
  );
  return yield* ICalendar.write(messages.feed.calendar(settings.companyName), [...events, ...Array.flatten(due)]);
});

/** What has to be done, by its kind and by the name of the record. */
const titleOf = Effect.fnUntraced(function* ({ record, what }: QueueEntry, { feed, vocabulary }: Messages) {
  if (Waiting.guards.Todo(what)) return what.title;
  const kind = vocabulary.queueKind[what._tag === "Invoices" ? "Invoice" : what._tag];
  if (Waiting.guards.Permission(what)) return feed.due(kind, what.asker.name);
  return record === null ? kind : feed.due(kind, yield* Workbench.nameOf(record));
});
