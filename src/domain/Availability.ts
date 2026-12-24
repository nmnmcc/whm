/** For how much of the last days a server was there, by the outages that were told of it. */
import { Array, DateTime, Order, pipe } from "effect";

import { addDays, type CalendarDate, isAfter, isBefore, ofInstant } from "./CalendarDate.ts";
import type { Disturbance } from "./NetworkIssues.ts";
import { Rate, whole } from "./Rate.ts";

/** How many days are looked at. The last is today. */
export const daysShown = 90;

export type DayState = "fine" | "maintenance" | "outage";

export interface Availability {
  /** How each day was, the oldest first. */
  readonly days: ReadonlyArray<{ readonly day: CalendarDate; readonly state: DayState }>;
  /** The share of the time without an outage, to a hundredth of a percent. */
  readonly rate: Rate;
}

const hundredth = 10;

/**
 * How a server was on the days of whoever reads that. Planned work does not
 * count against it, and outages at the same time count once. Only without any
 * outage was it there all the time, however short that was.
 */
export const availabilityOf = (disturbances: ReadonlyArray<Disturbance>, now: DateTime.Zoned): Availability => {
  const begin = DateTime.toEpochMillis(DateTime.startOf(DateTime.subtract(now, { days: daysShown - 1 }), "day"));
  const end = DateTime.toEpochMillis(now);
  const dayAt = (millis: number) => ofInstant(DateTime.setZone(DateTime.makeUnsafe(millis), now.zone));
  const spansOf = (wanted: Disturbance["kind"]) =>
    pipe(
      disturbances,
      Array.filter(({ kind }) => kind === wanted),
      Array.map(({ endsAt, startsAt }) => ({
        from: Math.max(begin, DateTime.toEpochMillis(startsAt)),
        to: Math.min(end, endsAt === null ? end : DateTime.toEpochMillis(endsAt)),
      })),
      Array.filter(({ from, to }) => from < to),
      Array.sortWith(({ from }) => from, Order.Number),
      // What ends at midnight does not touch the day that begins then.
      Array.map(({ from, to }) => ({ from, to, firstDay: dayAt(from), lastDay: dayAt(to - 1) })),
    );
  const outages = spansOf("outage");
  const works = spansOf("maintenance");
  const isWithin = (day: CalendarDate, spans: typeof outages) =>
    Array.some(spans, ({ firstDay, lastDay }) => !isBefore(day, firstDay) && !isAfter(day, lastDay));

  const { missing } = Array.reduce(outages, { missing: 0, until: begin }, (so, { from, to }) => ({
    missing: so.missing + Math.max(0, to - Math.max(from, so.until)),
    until: Math.max(so.until, to),
  }));
  const most = whole / hundredth;
  const hundredths = Math.round((1 - missing / (end - begin)) * most);
  const firstDay = addDays(ofInstant(now), 1 - daysShown);
  return {
    days: Array.makeBy(daysShown, (index) => {
      const day = addDays(firstDay, index);
      return { day, state: isWithin(day, outages) ? "outage" : isWithin(day, works) ? "maintenance" : "fine" };
    }),
    rate: Rate.make(hundredth * (missing > 0 ? Math.min(hundredths, most - 1) : hundredths)),
  };
};
