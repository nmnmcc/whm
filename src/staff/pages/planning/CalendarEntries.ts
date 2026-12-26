/** What the days of the calendar have: what each entry says, where it leads, and when on its day it is. */
import { Array, Number, Option, Order, String } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { CalendarEntry, CalendarKind, type DayEntries, type EventTime, foretold } from "#domain/Calendar";
import type { CalendarDate } from "#domain/CalendarDate";
import { atMinute, type ClockTime } from "#domain/ClockTime";
import type { CalendarEventId } from "#domain/Ids";
import { Waiting } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Reader, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { objectPage, subjectName } from "../logs/Scheduled.ts";
import { isLate, placeOf } from "../overview/Entries.ts";

export interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: Reader;
}

/** An entry as it is told. */
export interface Told {
  readonly key: string;
  readonly kind: CalendarKind;
  readonly name: string;
  /** What is told beside its name where there is room. */
  readonly about: string;
  readonly href: string | null;
  /** When it begins, unless it takes the whole day or only has to be done by then. */
  readonly at: ClockTime | null;
  /** It should have been done. */
  readonly isLate: boolean;
}

/** The form for an event. */
type FormOf = (id: CalendarEventId) => string;

const plain = { about: "", at: null, isLate: false };

/** When something begins on a day. If it goes on from the day before, that is at midnight, or it takes the whole day. */
const beginsAt = ({ endsAt, endsOn, startsAt, startsOn }: EventTime, on: CalendarDate): ClockTime | null => {
  if (on === startsOn) return startsAt;
  return on === endsOn && endsAt !== null ? atMinute(0) : null;
};

const said = (
  { texts, visit, words }: Reads,
  entry: CalendarEntry,
  on: CalendarDate,
  formOf: FormOf,
): Omit<Told, "kind"> => {
  const { format, messages, translate } = words;
  const { calendar: own } = texts.planning;
  const { common, vocabulary } = messages;
  return CalendarEntry.match(entry, {
    Event: ({ id, text, title, ...time }) => ({
      ...plain,
      key: id,
      name: title,
      about: Array.headNonEmpty(String.split("\n")(text)),
      href: formOf(id),
      at: beginsAt(time, on),
    }),
    Work: ({ id, title, ...time }) => ({
      ...plain,
      key: id,
      name: translate(title),
      href: visit.sees("NetworkIssue") ? StaffRoute.NetworkIssue.href({ params: { id } }) : null,
      at: beginsAt(time, on),
    }),
    Due: (waiting) => {
      const { href, name } = placeOf({ texts, words }, waiting);
      return {
        ...plain,
        key: waiting.id,
        name: Waiting.isAnyOf(["Todo", "Invoices"])(waiting.what)
          ? name
          : common.about(vocabulary.queueKind[waiting.what._tag], name),
        href,
        isLate: waiting.due !== null && isLate(words, waiting.due),
      };
    },
    Task: ({ at, count, runId, subject, task }) => ({
      ...plain,
      key: `${task} ${runId ?? "ahead"}`,
      name: common.about(
        vocabulary.scheduledTask[task],
        subject === null ? format.number(count) : subjectName(words, texts, subject),
      ),
      href:
        (subject === null ? null : objectPage(visit, subject)) ??
        (runId === null
          ? StaffRoute.Automation.href({ search: { task, days: foretold } })
          : StaffRoute.DailyRun.href({ params: { id: runId }, search: { task } })),
      at,
    }),
    Service: ({ service }) => ({
      ...plain,
      key: service.id,
      name: own.renewal(serviceTitle(words, texts, service)),
      href: StaffRoute.Service.href({ params: { id: service.id } }),
    }),
    Domain: ({ id, isExpiry, name }) => ({
      ...plain,
      key: isExpiry ? `${id} expiry` : id,
      name: isExpiry ? own.expiry(format.host(name)) : own.renewal(format.host(name)),
      href: StaffRoute.Domain.href({ params: { id } }),
    }),
  });
};

/** An entry of a day as that day tells it. */
export const toldOf = (
  reads: Reads,
  kind: CalendarKind,
  entry: CalendarEntry,
  on: CalendarDate,
  formOf: FormOf,
): Told => ({
  ...said(reads, entry, on, formOf),
  kind,
});

const byClock = Order.mapInput(Order.String, ({ at }: Told) => at ?? "");

/** What a day has: first what takes all of it, then what has to be done by its end, and then the rest by the clock. */
export const toldOn = (reads: Reads, all: ReadonlyArray<DayEntries>, on: CalendarDate, formOf: FormOf) =>
  Array.sort(
    Array.flatMap(CalendarKind.literals, (kind): ReadonlyArray<Told> => {
      const held = Array.findFirst(all, (one) => one.day === on && one.kind === kind);
      return Array.flatMap(Option.toArray(held), ({ entries }) =>
        Array.map(entries, (entry) => toldOf(reads, kind, entry, on, formOf)),
      );
    }),
    byClock,
  );

/** How much a day has. */
export const countOn = (all: ReadonlyArray<DayEntries>, on: CalendarDate): number =>
  Number.sumAll(Array.map(all, ({ count, day }) => (day === on ? count : 0)));

/** The way to what an entry is about, if there is one. */
const wayTo = <M>(h: Html.H<M>, told: Told) =>
  (told.href === null ? h.span : h.a.attr("href", told.href)).class(told.isLate && "late");

/**
 * An entry as a block in its day. A narrow one has no room for all that it says, so whoever points at it is told the rest.
 */
export const Block = <M>(
  h: Html.H<M>,
  { words }: Reads,
  told: Told,
  { hasAbout = false, hasTime }: { readonly hasTime: boolean; readonly hasAbout?: boolean },
) => {
  const { about, at, kind, name } = told;
  const line = hasTime && at !== null ? `${words.format.clock(at)} ${name}` : name;
  return wayTo(h, told)
    .class("calendar-entry", "cut")
    .attrs({ "data-kind": kind, title: line })
    .children(line, hasAbout && about !== "" && h.span.class("cut").attr("title", about).children(about));
};

/** What one day has, one below the other. */
export const DayPart = <M>(
  h: Html.H<M>,
  reads: Reads,
  all: ReadonlyArray<DayEntries>,
  on: CalendarDate,
  formOf: FormOf,
) => {
  const { texts, words } = reads;
  const { calendar: own } = texts.planning;
  const told = toldOn(reads, all, on, formOf);
  const rest = countOn(all, on) - told.length;
  const beside = ({ at, kind }: Told) =>
    at === null
      ? { automatic: own.automatic, due: own.due, event: own.allDay, renewal: own.renewals }[kind]
      : words.format.clock(at);
  return Part(
    h,
    { title: words.format.dayAndWeekday(on) },
    Array.isReadonlyArrayEmpty(told)
      ? h.p.class("faint").children(own.nothing)
      : h.ul
          .class("agenda")
          .children(
            ...Array.map(told, (one) =>
              h.li
                .key(`${one.kind} ${one.key}`)
                .children(
                  h.span.class("agenda-at").children(beside(one)),
                  h.div.children(
                    wayTo(h, one).children(one.name),
                    one.about !== "" && h.span.class("faint small").children(` ${one.about}`),
                  ),
                ),
            ),
          ),
    rest > 0 && h.p.class("faint small").children(own.more(words.format.count(rest))),
  );
};
