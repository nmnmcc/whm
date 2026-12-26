/** A week by its hours. What has no time stands above them, and an event is moved by dragging it to another day or time. */
import { Array, DateTime, HashSet, Number, Option, Record, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { told as toldBriefly } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { CalendarEntry, CalendarKind, DayEntries, EventTime, movedTo } from "#domain/Calendar";
import { addDays, CalendarDate, dayOfMonth } from "#domain/CalendarDate";
import { atMinute, ClockTime, clockOf, minuteOf } from "#domain/ClockTime";
import { CalendarEventId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Block, countOn, DayPart, type Told, toldOf, toldOn } from "./CalendarEntries.ts";
import { laned } from "./Lanes.ts";

class MoveEvent extends UiHttpApi.CommandService<MoveEvent>()("staff/MoveEvent", {
  ...commands,
  group: "planning",
  endpoint: "moveEvent",
}) {}

/** What is carried while an event is dragged: that it has a time, or takes whole days. Each only goes where the same belongs. */
const timed = "application/x-wsctl-timed-event";
const whole = "application/x-wsctl-whole-event";

const day = 24 * 60;
/** The hours that are there even if nothing takes place in them. */
const usual = { from: 8 * 60, until: 18 * 60 };
/** An event begins at a quarter of an hour when it is dropped. Whoever wants another minute writes it down. */
const step = 15;
/** What has no end is drawn as if it took half an hour, and nothing shorter, so that its name can be read. */
const shortest = 30;

const Place = Schema.Struct({ day: CalendarDate, at: Schema.NullOr(ClockTime) });
type Place = typeof Place.Type;

const Message = UiSchema.TaggedEnum({
  Over: { place: Place },
  Ended: {},
  Dropped: { id: Schema.String, place: Place },
  Moved: { id: CalendarEventId, before: EventTime, after: EventTime },
  TookBack: { id: Schema.String },
  Undone: {},
  Failed: { failure: Failure },
});

type Event = Extract<CalendarEntry, { readonly _tag: "Event" }>;
type Work = Extract<CalendarEntry, { readonly _tag: "Work" }>;

const isPlaced = CalendarEntry.isAnyOf(["Event", "Work"]);

/** Whether it is there all day, be it on one of several days. */
const isWhole = ({ endsAt, endsOn, startsAt, startsOn }: Event | Work, on: CalendarDate): boolean =>
  startsAt === null || (startsOn < on && (on < endsOn || endsAt === null));

/** From which minute of a day to which it takes place. */
const stretchOf = ({ endsAt, endsOn, startsAt, startsOn }: Event | Work, on: CalendarDate) => {
  const from = startsOn < on || startsAt === null ? 0 : minuteOf(startsAt);
  const until = on < endsOn ? day : endsAt === null ? from : minuteOf(endsAt);
  return { from, until: Number.clamp(until, { minimum: from + shortest, maximum: day }) };
};

/** Somebody can let go of something else over a day, such as a picture. */
const dropped = (id: string | undefined, place: Place) =>
  id === undefined ? undefined : Message.Dropped({ id, place });

/** The events of a week that can be dragged, by their IDs. Of one that comes again, nobody would know which one is meant. */
const movable = (all: ReadonlyArray<DayEntries>): ReadonlyArray<Event> =>
  Array.dedupeWith(
    Array.flatMap(all, ({ entries }) =>
      Array.filter(Array.filter(entries, CalendarEntry.guards.Event), (one) => !one.repeats),
    ),
    (one, other) => one.id === other.id,
  );

export const CalendarWeek = Html.component({
  name: "CalendarWeek",
  props: Schema.Struct({
    route: StaffRoute.subset(["Calendar"]),
    /** Its first day. */
    from: CalendarDate,
    kinds: Schema.Array(CalendarKind),
    all: Schema.Array(DayEntries),
  }),
  model: Schema.Struct({
    /** Where an event that is dragged would come to be. */
    over: Schema.NullOr(Place),
    /** Where the events were that have been moved, as long as that can be taken back. */
    before: Schema.Record(Schema.String, EventTime),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => ({ over: null, before: {} }),
    update: {
      Over: ($, { place }) => $.set({ ...$.model, over: place }),
      Ended: ($) => $.set({ ...$.model, over: null }),
      Dropped: ($, { id, place }) =>
        Option.match(
          Array.findFirst(movable($.props.all), (one) => one.id === id),
          {
            onNone: () => $.set({ ...$.model, over: null }),
            onSome: ({ endsAt, endsOn, id: eventId, startsAt, startsOn }) => {
              const before = { startsOn, startsAt, endsOn, endsAt };
              const after = movedTo(before, place.day, place.at);
              return $.set({ ...$.model, over: null }).run(
                MoveEvent.make({ params: { id: eventId }, payload: after }).pipe(
                  Command.match({
                    onSuccess: () => Message.Moved({ id: eventId, before, after }),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              );
            },
          },
        ),
      Moved: ($, { after, before, id }) => {
        const { texts, words } = $.reads;
        const { calendar: own } = texts.planning;
        const on = words.format.dayAndWeekday(after.startsOn);
        return $.set({ ...$.model, before: Record.set($.model.before, id, before) }).send(
          ToastProvider,
          undoable(words, id, own.moved(after.startsAt === null ? on : own.at(on, words.format.clock(after.startsAt)))),
        );
      },
      TookBack: ($, { id }) =>
        Option.match(Record.get($.model.before, id), {
          onNone: () => $.model,
          onSome: (before) =>
            $.set({ ...$.model, before: Record.remove($.model.before, id) }).run(
              MoveEvent.make({ params: { id: CalendarEventId.make(id) }, payload: before }).pipe(
                Command.match({
                  onSuccess: () => Message.Undone(),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            ),
        }),
      Undone: ($) => $.set($.model).send(ToastProvider, toldBriefly($.reads.words.messages.common.undone)),
      Failed: ($, { failure }) => $.set($.model).send(ToastProvider, toldBriefly(explain(failure, $.reads.words))),
    },
    subscriptions: ({ model: { before } }) =>
      Array.map(Record.keys(before), (id) => undone(id, () => Message.TookBack({ id }))),
    view: (h, { over }) => {
      const { texts, visit, words } = h.reads;
      const { all, from, kinds, route } = h.props;
      const { format, today } = words;
      const { calendar: own } = texts.planning;
      const reads = { texts, visit, words };
      const formOf = (id: CalendarEventId) => StaffRoute.Calendar.href({ search: { ...route.search, edit: id } });
      const days = Array.makeBy(7, (index) => addDays(from, index));
      const moving = HashSet.fromIterable<string>(Array.map(movable(all), ({ id }) => id));
      const now = DateTime.setZone(words.openedAt, visit.site.timeZone);
      const labels = { automatic: own.automatic, due: own.due, renewal: own.renewals };

      const placed = Array.map(days, (on) => {
        const entries = Array.flatMap(all, (one) => (one.day === on ? Array.filter(one.entries, isPlaced) : []));
        return {
          on,
          whole: Array.filter(entries, (entry) => isWhole(entry, on)),
          timed: laned(
            Array.map(
              Array.filter(entries, (entry) => !isWhole(entry, on)),
              (entry) => ({ entry, ...stretchOf(entry, on) }),
            ),
          ),
        };
      });
      const stretches = Array.flatMap(placed, ({ timed: some }) => some);
      const first = Math.floor(Math.min(usual.from, ...Array.map(stretches, (one) => one.from)) / 60);
      const last = Math.ceil(Math.max(usual.until, ...Array.map(stretches, ({ until }) => until)) / 60);
      const hours = last - first;
      /** Where a minute of the day is, as a part of the hours that are shown. */
      const heightOf = (minutes: number) => `${(minutes / 60 / hours) * 100}%`;
      const placeOf = (minute: number) => heightOf(minute - first * 60);
      const clockAt = ({ height, y }: { readonly y: number; readonly height: number }) =>
        atMinute(
          Number.clamp(Math.floor((first * 60 + (y / height) * hours * 60) / step) * step, {
            minimum: 0,
            maximum: day - step,
          }),
        );
      const overIt = (place: Place) =>
        over !== null && over.day === place.day && over.at === place.at ? undefined : Message.Over({ place });

      const Box = (told: Told, carried: typeof timed | typeof whole | null, hasAbout = false) => {
        const link = Block(h, reads, told, { hasTime: true, hasAbout });
        return carried === null
          ? link
          : link
              .draggable({ [carried]: told.key }, { effectAllowed: "move" })
              .on("dragstart", () => undefined)
              .on("dragend", () => Message.Ended());
      };

      /** What has no time, above the hours. */
      const row = (kind: CalendarKind, label: string) =>
        h.tr.key(kind).children(
          h.th.attr("scope", "row").children(label),
          ...Array.map(days, (on) => {
            const held = Array.filter(all, (one) => one.day === on && one.kind === kind);
            const rest = countOn(held, on) - Array.length(Array.flatMap(held, ({ entries }) => entries));
            return h.td
              .key(on)
              .children(
                ...Array.map(toldOn(reads, held, on, formOf), (told) => Box({ ...told, at: null }, null)),
                rest > 0 && h.span.class("faint small").children(texts.planning.calendar.more(format.count(rest))),
              );
          }),
        );

      const hour = Array.makeBy(hours, (index) => first + index);
      const nowAt = minuteOf(clockOf(now));

      const grid = h.table.class("calendar-week").children(
        h.thead(
          h.tr(
            h.td(),
            ...Array.map(days, (on) =>
              h.th
                .key(on)
                .attrs({ scope: "col", "aria-current": on === today ? "date" : undefined })
                .children(
                  h.a
                    .attrs({
                      href: StaffRoute.Calendar.href({ search: { ...Struct.omit(route.search, ["view"]), day: on } }),
                      "aria-label": format.dayAndWeekday(on),
                    })
                    .children(
                      `${format.weekday(on, "short")} `,
                      h.span.class("calendar-day").children(`${dayOfMonth(on)}`),
                    ),
                ),
            ),
          ),
        ),
        h.tbody(
          h.tr.key("whole").children(
            h.th.attr("scope", "row").children(own.allDay),
            ...Array.map(placed, ({ on, whole: some }) => {
              const place = { day: on, at: null };
              return h.td
                .key(on)
                .attr("data-over", over !== null && over.at === null && over.day === on ? "" : undefined)
                .dropTarget({ accepts: [whole], dropEffect: "move" })
                .on("dragover", () => overIt(place))
                .on("drop", ({ data }) => dropped(data[whole], place))
                .children(
                  ...Array.map(some, (entry) => {
                    const told = toldOf(reads, "event", entry, on, formOf);
                    return Box(
                      told,
                      entry.startsAt === null && entry.startsOn === on && HashSet.has(moving, told.key) ? whole : null,
                    );
                  }),
                );
            }),
          ),
          ...Array.flatMap(kinds, (kind) => (kind === "event" ? [] : [row(kind, labels[kind])])),
          h.tr
            .key("hours")
            .class("calendar-hours")
            .style({ "--hours": `${hours}` })
            .children(
              h.th
                .attr("scope", "row")
                .children(...Array.map(hour, (one) => h.span.key(`${one}`).children(format.clock(atMinute(one * 60))))),
              ...Array.map(placed, ({ on, timed: some }) =>
                h.td
                  .key(on)
                  .dropTarget({ accepts: [timed], dropEffect: "move" })
                  .on("dragover", (box) => overIt({ day: on, at: clockAt(box) }))
                  .on("drop", ({ data, ...box }) => dropped(data[timed], { day: on, at: clockAt(box) }))
                  .children(
                    ...Array.map(some, ({ entry, from: begin, lane, lanes, until }) => {
                      const told = toldOf(reads, "event", entry, on, formOf);
                      return h.div
                        .key(told.key)
                        .class("calendar-event")
                        .style({
                          "--from": placeOf(begin),
                          "--part": heightOf(until - begin),
                          "--lane": `${lane}`,
                          "--lanes": `${lanes}`,
                        })
                        .children(
                          Box(
                            told,
                            entry.startsOn === on && HashSet.has(moving, told.key) ? timed : null,
                            until - begin > shortest,
                          ),
                        );
                    }),
                    over !== null &&
                      over.at !== null &&
                      over.day === on &&
                      h.div
                        .key("over")
                        .class("calendar-over")
                        .attr("aria-hidden", "true")
                        .style({ "--from": placeOf(minuteOf(over.at)) })
                        .children(format.clock(over.at)),
                    on === today &&
                      nowAt >= first * 60 &&
                      nowAt < last * 60 &&
                      h.div
                        .key("now")
                        .class("calendar-now")
                        .attr("aria-hidden", "true")
                        .style({ "--from": placeOf(nowAt) }),
                  ),
              ),
            ),
        ),
      );
      const filled = Array.filter(days, (on) => countOn(all, on) > 0);
      return h.div.class("stack").children(
        h.div.class("calendar").children(grid),
        // In a small window there is no room for hours.
        h.div
          .class("calendar-days")
          .children(
            ...(Array.isReadonlyArrayEmpty(filled)
              ? [h.p.class("empty").children(own.nothing)]
              : Array.map(filled, (on) => DayPart(h, reads, all, on, formOf))),
          ),
      );
    },
  })
  .pipe(Component.provide([MoveEvent.layer]));
