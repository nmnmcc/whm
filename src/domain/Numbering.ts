/** How documents are numbered. */
import { Array, Option, pipe, Predicate, Schema, String } from "effect";

import { addDays, addYears, CalendarDate, startOfYear } from "./CalendarDate.ts";
import { expects, fitting } from "./Problem.ts";
import { Line } from "./Text.ts";
import { DocumentKind, Restart } from "./Vocabulary.ts";

/** What stands in a format for the number, and for the day on which it is given. */
export const placeholders = ["NUMBER", "YEAR", "MONTH", "DAY"] as const;
const placeholder = /\{([A-Z]+)\}/g;

const placeholdersOf = (format: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(placeholder)(format)), ([, name = ""]) => name);

const isFormat = (format: string): boolean => {
  const found = placeholdersOf(format);
  return (
    Array.filter(found, (name) => name === "NUMBER").length === 1 &&
    Array.every(found, (name) => Array.some(placeholders, (known) => known === name)) &&
    !/[{}]/.test(String.replaceAll(placeholder, "")(format))
  );
};

/** Numbers that begin anew name the time in which they count, so that none is given twice. */
const namesPeriod = ({ format, restarts }: { readonly format: string; readonly restarts: Restart }): boolean => {
  const found = placeholdersOf(format);
  return (
    (restarts === "never" || Array.contains(found, "YEAR")) &&
    (restarts !== "monthly" || Array.contains(found, "MONTH"))
  );
};

const sequence = {
  format: Line.check(Schema.makeFilter(isFormat, expects("number_format"))),
  restarts: Restart,
};
const isUnique = fitting("format", "number_period", namesPeriod);

/** One sequence of numbers without gaps. */
export const Series = Schema.Struct(sequence).check(isUnique);
export type Series = typeof Series.Type;

const fill = (format: string, number: string, day: CalendarDate): string => {
  const [year, month = "", date = ""] = String.split("-")(day);
  return pipe(
    format,
    String.replaceAll("{YEAR}", year),
    String.replaceAll("{MONTH}", month),
    String.replaceAll("{DAY}", date),
    String.replaceAll("{NUMBER}", number),
  );
};

/** A number as documents show it. */
export const write = ({ format }: Pick<Series, "format">, number: number, day: CalendarDate): string =>
  fill(format, `${number}`, day);

/** The number that a document shows, if it could be one of these sequences on that day. */
export const read = ({ format }: Pick<Series, "format">, written: string, day: CalendarDate): Option.Option<number> => {
  const [before, after = ""] = String.split("\0")(fill(format, "\0", day));
  const isLike = String.startsWith(before)(written) && String.endsWith(after)(written);
  const digits = String.slice(before.length, written.length - after.length)(written);
  return isLike && /^[1-9]\d{0,11}$/.test(digits) ? Option.some(Number(digits)) : Option.none();
};

/** How much of a day two days have in common if numbers count on from one to the other. */
const common = { never: 0, yearly: "YYYY".length, monthly: "YYYY-MM".length } satisfies Record<Restart, number>;

/** Whether numbers begin anew between two days. */
export const isAnew = ({ restarts }: Pick<Series, "restarts">, last: CalendarDate, day: CalendarDate): boolean =>
  String.takeLeft(last, common[restarts]) !== String.takeLeft(day, common[restarts]);

/** Whether no two of some sequences are written alike. */
export const areDistinct = (series: ReadonlyArray<Pick<Series, "format"> | null>): boolean => {
  const formats = Array.map(Array.filter(series, Predicate.isNotNull), ({ format }) => format);
  return Array.dedupe(formats).length === formats.length;
};

/** The number that the next document of a kind gets. */
export const NextNumber = Schema.Struct({
  document: DocumentKind,
  next: Schema.Int,
  /** As a document of today shows it. */
  written: Schema.String,
});
export type NextNumber = typeof NextNumber.Type;

/** What can count without numbers of its own. */
export const Optional = DocumentKind.pick(["credit_note", "debit_note", "proforma"]);

/** Numbers only go on from one that is higher than all that were given. */
export const SeriesInput = Schema.Struct({
  ...sequence,
  next: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000_000 })),
}).check(isUnique);
export type SeriesInput = typeof SeriesInput.Type;

/** How a kind of document is numbered. */
export const SeriesView = Schema.Struct({
  document: DocumentKind,
  /** Without numbers of their own, corrections count on with the invoices, and there are no proformas. */
  isOwn: Schema.Boolean,
  /** The numbers that it has, or that it would have. */
  series: Series,
  next: Schema.Int,
  /** The day by which the next one counts, which is today unless the operator has moved to another time zone. */
  day: CalendarDate,
  /** How many documents of this kind there are. */
  issued: Schema.Int,
});
export type SeriesView = typeof SeriesView.Type;

/** The days around which numbers begin anew: the last one of a year, and the first ones of the two after it. */
const turns = (day: CalendarDate): ReadonlyArray<CalendarDate> => {
  const next = addYears(startOfYear(day), 1);
  return [addDays(next, -1), next, addYears(next, 1)];
};

/** The numbers of documents of which one each is issued around the turn of the year, and whether one of them is there twice. */
export const preview = (
  series: Series,
  { day, next }: Pick<SeriesView, "day" | "next">,
): ReadonlyArray<{ readonly day: CalendarDate; readonly number: string; readonly isTaken: boolean }> => {
  const [, given] = Array.mapAccum(turns(day), { last: next - 1, lastOn: day }, ({ last, lastOn }, on) => {
    const number = isAnew(series, lastOn, on) ? 1 : last + 1;
    return [
      { last: number, lastOn: on },
      { day: on, number: write(series, number, on) },
    ];
  });
  return Array.map(given, (each, index) => ({
    ...each,
    isTaken: Array.some(Array.take(given, index), ({ number }) => number === each.number),
  }));
};
