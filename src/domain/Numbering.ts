/** How documents are numbered. */
import { Array, Option, pipe, Predicate, Schema, String } from "effect";

import type { CalendarDate } from "./CalendarDate.ts";
import { expects, fitting } from "./Problem.ts";
import { Line } from "./Text.ts";
import { DocumentKind, Restart } from "./Vocabulary.ts";

/** What stands in a format for the number, and for the day on which it is given. */
const placeholder = /\{([A-Z]+)\}/g;

const placeholdersOf = (format: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(placeholder)(format)), ([, name = ""]) => name);

const isFormat = (format: string): boolean => {
  const found = placeholdersOf(format);
  return (
    Array.filter(found, (name) => name === "NUMBER").length === 1 &&
    Array.every(found, (name) => Array.contains(["NUMBER", "YEAR", "MONTH", "DAY"], name)) &&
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

/** One sequence of numbers without gaps. */
export const Series = Schema.Struct({
  format: Line.check(Schema.makeFilter(isFormat, expects("number_format"))),
  restarts: Restart,
}).check(fitting("format", "number_period", namesPeriod));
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

/** Numbers only go on from one that is higher than all that were given. */
export const NumberChange = Schema.Struct({
  next: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000_000 })),
});
export type NumberChange = typeof NumberChange.Type;
