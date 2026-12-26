/** Events for calendar programs, as RFC 5545 describes them. */
import { Array, DateTime, Effect, pipe, String } from "effect";

import { addDays, type CalendarDate } from "#domain/CalendarDate";

import { Office } from "./Operation.ts";

/** When something takes place: from one moment to another, or on whole days, wherever one is. */
type Time =
  | {
      readonly _tag: "Moments";
      readonly from: DateTime.Utc;
      /** Is missing if nobody knows how long it takes. */
      readonly until: DateTime.Utc | null;
    }
  | { readonly _tag: "Days"; readonly from: CalendarDate; readonly to: CalendarDate };

export interface Event {
  /** By it a program knows an event again that has moved. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly location: string | null;
  readonly page: URL;
  readonly time: Time;
  readonly updatedAt: DateTime.Utc;
}

/** A text on one line. Control characters are in none on purpose, and could end the line. */
const text = (value: string) =>
  pipe(
    value,
    String.replaceAll(/([\\;,])/g, "\\$1"),
    String.replaceAll(/\r\n?|\n/g, "\\n"),
    String.replaceAll(/\p{Cc}/gu, ""),
  );

const moment = (at: DateTime.Utc) =>
  pipe(DateTime.formatIso(at), String.replaceAll(/\.\d+/g, ""), String.replaceAll(/[-:]/g, ""));

const day = String.replaceAll("-", "");

/** The end is the first day or moment at which it is over. */
const linesOf = (time: Time): ReadonlyArray<string> =>
  time._tag === "Days"
    ? [`DTSTART;VALUE=DATE:${day(time.from)}`, `DTEND;VALUE=DATE:${day(addDays(time.to, 1))}`]
    : [`DTSTART:${moment(time.from)}`, ...(time.until === null ? [] : [`DTEND:${moment(time.until)}`])];

const encoder = new TextEncoder();
/** In bytes, without the space that a continued line begins with. */
const longest = 74;

/** Breaks a line that is too long for the format, but never within a character. */
const folded = (line: string): string =>
  pipe(
    Array.reduce(Array.fromIterable(line), { lines: [""], length: 0 }, ({ length, lines }, character) => {
      const added = encoder.encode(character).length;
      return length + added > longest
        ? { lines: [...lines, character], length: added }
        : { lines: [...lines.slice(0, -1), `${lines.at(-1) ?? ""}${character}`], length: length + added };
    }).lines,
    Array.join("\r\n "),
  );

export const write = Effect.fn("ICalendar.write")(function* (name: string, events: ReadonlyArray<Event>) {
  const { settings } = yield* Office;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${text(settings.companyName)}//wsctl//EN`,
    `X-WR-CALNAME:${text(name)}`,
    ...Array.flatMap(events, ({ description, id, location, page, time, title, updatedAt }) => [
      "BEGIN:VEVENT",
      `UID:${id}`,
      `DTSTAMP:${moment(updatedAt)}`,
      ...linesOf(time),
      `SUMMARY:${text(title)}`,
      `DESCRIPTION:${text(description)}`,
      ...(location === null ? [] : [`LOCATION:${text(location)}`]),
      `URL:${page.href}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ];
  return Array.join(Array.map(lines, folded), "\r\n");
});
