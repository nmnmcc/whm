/**
 * Tables as files. They are for people with a spreadsheet, so they are
 * written as the spreadsheets of their readers expect it: where a comma
 * separates decimals, a semicolon separates fields, or else each row would
 * end up in one cell. Programs have the API.
 */
import { Array, Effect, Match, Option, pipe, Stream, String } from "effect";
import { Csv } from "effect/encoding";

import * as Amount from "#domain/Amount";
import type { NamedModules } from "#domain/Modules";
import * as Rate from "#domain/Rate";
import type { Cell } from "#domain/Reports";
import { cellText } from "#localization/Cells";

import type { Wording } from "./Wording.ts";

/**
 * Without this mark Excel takes the file for one in the old encoding of its
 * country and shows garbage for everything but English. Other programs
 * ignore it.
 */
const mark = Uint8Array.of(0xef, 0xbb, 0xbf);

const decimalOf = (locale: string): string =>
  pipe(
    new Intl.NumberFormat(locale).formatToParts(0.5),
    Array.findFirst(({ type }) => type === "decimal"),
    Option.match({ onNone: () => ".", onSome: ({ value }) => value }),
  );

/** Spreadsheets take a text that begins like this for a formula. East Asian ones take the wide signs, too. */
const isFormula = /^[-+=@\t\r\n＝＋－＠]/u;

const isNumber = /^-?\d+([.,]\d+)?$/;

/** Anyone can choose a name that does something in the spreadsheet of its reader. The apostrophe makes it a text. */
const harmless = (text: string): string => (isFormula.test(text) ? `'${text}` : text);

/** A table for wsctl to read again, or for another program: every text as it is, but none that does anything. */
export const plain = (rows: Array.NonEmptyReadonlyArray<ReadonlyArray<string>>): Effect.Effect<Uint8Array> =>
  Stream.fromIterable(rows).pipe(
    Stream.map(Array.map((text) => (isNumber.test(text) ? text : harmless(text)))),
    Stream.pipeThroughChannel(Csv.encode()),
    Stream.runCollect,
    Effect.map((parts) => Uint8Array.from(Array.flatMap([mark, ...parts], Array.fromIterable))),
  );

/** What stood in a field before it was made harmless. */
export const asWritten = (field: string): string =>
  String.startsWith("'")(field) && isFormula.test(String.slice(1)(field)) ? String.slice(1)(field) : field;

/** A value in a form that a spreadsheet can reckon with. */
const fieldOf =
  (wording: Wording, modules: NamedModules, decimal: string) =>
  (cell: Cell): string => {
    const number = String.replace(".", decimal);
    return Match.value(cell).pipe(
      Match.tags({
        Count: ({ value }) => `${value}`,
        Decimal: ({ value }) => number(`${value}`),
        Money: ({ value: { amount, currency } }) => number(Amount.format(amount, currency.decimals)),
        Rate: ({ value }) => `${number(Rate.format(value))}%`,
        Day: ({ value }) => value,
        Month: ({ value }) => String.slice(0, 7)(value),
      }),
      Match.orElse((other) => harmless(cellText(other, wording, modules))),
    );
  };

export const encode = <E, R>(
  titles: ReadonlyArray<string>,
  rows: Stream.Stream<ReadonlyArray<Cell>, E, R>,
  wording: Wording,
  modules: NamedModules,
): Stream.Stream<Uint8Array, E, R> => {
  const decimal = decimalOf(wording.format.locale);
  return Stream.succeed(titles).pipe(
    Stream.concat(Stream.map(rows, Array.map(fieldOf(wording, modules, decimal)))),
    Stream.pipeThroughChannel(Csv.encode({ delimiter: decimal === "," ? ";" : "," })),
    (lines) => Stream.concat(Stream.succeed(mark), lines),
  );
};
