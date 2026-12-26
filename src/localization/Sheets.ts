/**
 * Tables as files. They are for people with a spreadsheet, so they are
 * written as the spreadsheets of their readers expect it: where a comma
 * separates decimals, a semicolon separates fields, or else each row would
 * end up in one cell. Programs have the API.
 */
import { Array, Option, pipe, Stream } from "effect";
import { Csv } from "effect/encoding";

/**
 * Without this mark Excel takes the file for one in the old encoding of its
 * country and shows garbage for everything but English. Other programs
 * ignore it.
 */
export const mark = Uint8Array.of(0xef, 0xbb, 0xbf);

/** What separates decimals for the readers of a language. */
export const decimalOf = (locale: string): string =>
  pipe(
    new Intl.NumberFormat(locale).formatToParts(0.5),
    Array.findFirst(({ type }) => type === "decimal"),
    Option.match({ onNone: () => ".", onSome: ({ value }) => value }),
  );

/** Rows of fields as a file, for spreadsheets with these decimals. */
export const written = <E, R>(rows: Stream.Stream<ReadonlyArray<string>, E, R>, decimal: string) =>
  rows.pipe(Stream.pipeThroughChannel(Csv.encode({ delimiter: decimal === "," ? ";" : "," })), (lines) =>
    Stream.concat(Stream.succeed(mark), lines),
  );
