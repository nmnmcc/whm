/**
 * How a reader writes numbers, amounts, dates and names of places. The
 * language decides about the words and the region about the conventions: an
 * English text shows a date one way in India and another way in Canada. Where
 * the region is not known, English follows the international conventions and
 * not those of one country.
 */
import { Array, DateTime, Number, Option, Order, pipe, String } from "effect";
import punycode from "punycode/punycode.js";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Period } from "#domain/Cycle";
import type { Language } from "#domain/Language";
import type { Money } from "#domain/Money";
import * as Phone from "#domain/Phone";
import * as Rate from "#domain/Rate";
import type { CountryCode, CurrencyCode, HostName } from "#domain/Text";

import type { Count } from "./Plural.ts";

export interface Reader {
  readonly language: Language;
  /** The country or region whose conventions the reader is used to. */
  readonly region: CountryCode | null;
  readonly timeZone: DateTime.TimeZone;
}

/** The language together with the region, such as `en-IN`. */
export const localeOf = ({ language, region }: Pick<Reader, "language" | "region">): string =>
  region !== null ? new Intl.Locale(language, { region }).toString() : language === "en" ? "en-001" : language;

/** Reads a number as it is written with the given separators. Groups of digits must be where groups can be. */
const numberParser = (locale: string) => {
  const parts = new Intl.NumberFormat(locale).formatToParts(-1_234_567.5);
  const partOf = (type: Intl.NumberFormatPartTypes, usual: string) =>
    pipe(
      parts,
      Array.findFirst((part) => part.type === type),
      Option.match({ onNone: () => usual, onSome: ({ value }) => String.normalize("NFKC")(value) }),
    );
  const group = partOf("group", ",");
  const decimal = partOf("decimal", ".");
  const groups = /^\s|['’]/u.test(group) ? "[\\s'’]" : RegExp.escape(group);
  const pattern = new RegExp(
    `^([+-]?)((?:\\d{1,3}(?:${groups}\\d{2,3})*${groups}\\d{3})|\\d*)(?:${RegExp.escape(decimal)}(\\d*))?$`,
    "u",
  );
  return (text: string): Option.Option<string> =>
    pipe(
      String.trim(String.normalize("NFKC")(text)),
      String.replace("−", "-"),
      String.match(pattern),
      Option.map(
        ([, sign = "", whole = "", fraction]) =>
          `${sign}${String.replaceAll(/\D/g, "")(whole)}${fraction === undefined ? "" : `.${fraction}`}`,
      ),
    );
};

const isNumeric = (text: string): text is `${number}` => Option.isSome(Number.parse(text));

const utc = { timeZone: "UTC" } as const;
const midnight = (day: CalendarDate.CalendarDate): number => Date.parse(`${day}T00:00:00Z`);

export const make = (reader: Reader) => {
  const locale = localeOf(reader);
  const timeZone = DateTime.zoneToString(reader.timeZone);
  const numbers = new Intl.NumberFormat(locale);
  const percents = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 3 });
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false });
  const days = new Intl.DateTimeFormat(locale, { dateStyle: "medium", ...utc });
  const instants = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  const instantsWithZone = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "long", timeZone });
  const lists = new Intl.ListFormat(locale, { type: "conjunction" });
  const regions = new Intl.DisplayNames(locale, { type: "region" });
  const currencies = new Intl.DisplayNames(locale, { type: "currency" });
  const collator = new Intl.Collator(locale, { numeric: true });
  const parseNumber = numberParser(locale);
  const decimal = (amount: Amount.Amount, decimals: number, options: Intl.NumberFormatOptions): string => {
    // Decimal text keeps every digit of an amount, which a floating-point number does not.
    const text = Amount.format(amount, decimals);
    return isNumeric(text)
      ? new Intl.NumberFormat(locale, {
          ...options,
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }).format(text)
      : text;
  };
  return {
    locale,
    number: (value: number): string => numbers.format(value),
    count: (value: number): Count => ({ value, text: numbers.format(value) }),
    rate: (rate: Rate.Rate): string => percents.format(rate / Rate.whole),
    /** A percentage without its sign, in a field to fill in. */
    percentage: (rate: Rate.Rate): string => plain.format((rate / Rate.whole) * 100),
    money: ({ amount, currency }: Money): string =>
      decimal(amount, currency.decimals, { style: "currency", currency: currency.code }),
    /** An amount where its currency is said elsewhere, such as in a field to fill in. */
    amount: ({ amount, currency }: Money): string => decimal(amount, currency.decimals, { useGrouping: false }),
    day: (day: CalendarDate.CalendarDate): string => days.format(midnight(day)),
    /** The month that a day is in. Only reports need it, so that nobody else waits for its making. */
    month: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", ...utc }).format(midnight(day)),
    /** The first and the last day of a period. */
    period: ({ start, end }: Period): string =>
      days.formatRange(midnight(start), midnight(CalendarDate.addDays(end, -1))),
    instant: (instant: DateTime.Utc): string => instants.format(DateTime.toEpochMillis(instant)),
    /** A moment with its time zone, for those who may read it elsewhere. */
    instantWithZone: (instant: DateTime.Utc): string => instantsWithZone.format(DateTime.toEpochMillis(instant)),
    /** A moment as the field of a browser for a day and a time has it, on the clocks of the reader. */
    localTime: (instant: DateTime.Utc): string =>
      String.slice(0, 16)(DateTime.formatIsoOffset(DateTime.setZone(instant, reader.timeZone))),
    parseLocalTime: (text: string): Option.Option<DateTime.Utc> =>
      Option.map(DateTime.makeZoned(text, { timeZone: reader.timeZone, adjustForTimeZone: true }), DateTime.toUtc),
    list: (items: Iterable<string>): string => lists.format(items),
    country: (code: CountryCode): string => regions.of(code) ?? code,
    currency: (code: CurrencyCode): string => currencies.of(code) ?? code,
    phone: Phone.format,
    /** A domain name in the script it was registered in. */
    host: (name: HostName): string => punycode.toUnicode(name),
    /** Sorts texts as a dictionary of the language does. */
    order: Order.make<string>((self, that) => {
      const result = collator.compare(self, that);
      return result < 0 ? -1 : result > 0 ? 1 : 0;
    }),
    /** Reads an amount as the reader writes it. */
    parseAmount: (text: string, decimals: number): Option.Option<Amount.Amount> =>
      Option.flatMap(parseNumber(text), (number) => Amount.parse(number, decimals)),
    /** Reads a percentage as the reader writes it. */
    parseRate: (text: string): Option.Option<Rate.Rate> => Option.flatMap(parseNumber(text), Rate.parse),
  };
};
export type Format = ReturnType<typeof make>;
