/**
 * How a reader writes numbers, amounts, dates and names of places. The
 * language decides about the words and the region about the conventions: an
 * English text shows a date one way in India and another way in Canada. Where
 * the region is not known, English follows the international conventions and
 * not those of one country.
 */
import { Array, DateTime, Duration, Number, Option, Order, pipe, Predicate, String } from "effect";
import punycode from "punycode/punycode.js";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { ClockTime } from "#domain/ClockTime";
import type { Period } from "#domain/Cycle";
import type { Language } from "#domain/Language";
import { finerDecimals, type Quantity, type UnitPrice } from "#domain/Metering";
import type { Currency, Money } from "#domain/Money";
import * as Phone from "#domain/Phone";
import * as Rate from "#domain/Rate";
import type { Span } from "#domain/Spans";
import type { CountryCode, CurrencyCode, Extension, HostName } from "#domain/Text";
import { normalized } from "#domain/Unicode";

import { kept } from "./Kept.ts";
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
      Option.match({ onNone: () => usual, onSome: ({ value }) => normalized("NFKC")(value) }),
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
      String.trim(normalized("NFKC")(text)),
      String.replace("−", "-"),
      String.match(pattern),
      Option.map(
        ([, sign = "", whole = "", fraction]) =>
          `${sign}${String.replaceAll(/\D/g, "")(whole)}${fraction === undefined ? "" : `.${fraction}`}`,
      ),
    );
};

const hourWord = globalThis.String.raw`(?:h|st|小?[时時])\p{L}*\.?`;
const minuteWord = globalThis.String.raw`(?:m|分)\p{L}*\.?`;
const hoursAndMinutes = new RegExp(
  globalThis.String.raw`^(\d+)\s*(?::|${hourWord})\s*([0-5]?\d)\s*(?:${minuteWord})?$`,
  "iu",
);
const minutesAlone = new RegExp(globalThis.String.raw`^(\d+)\s*${minuteWord}$`, "iu");
const hoursAlone = new RegExp(globalThis.String.raw`^(.+?)\s*(?:${hourWord})?$`, "iu");

/** Reads some time in whole minutes. The words for hours and minutes begin alike in all languages that wsctl speaks. */
const minutesParser = (parseNumber: (text: string) => Option.Option<string>) => (text: string) => {
  const typed = String.trim(normalized("NFKC")(text));
  return pipe(
    String.match(typed, hoursAndMinutes),
    Option.map(([, hours, minutes]) => 60 * globalThis.Number(hours) + globalThis.Number(minutes)),
    Option.orElse(() => Option.map(String.match(typed, minutesAlone), ([, minutes]) => globalThis.Number(minutes))),
    Option.orElse(() =>
      pipe(
        String.match(typed, hoursAlone),
        Option.flatMap(([, hours = ""]) => parseNumber(hours)),
        Option.flatMap(Number.parse),
        Option.map((hours) => Math.round(60 * hours)),
      ),
    ),
  );
};

const isNumeric = (text: string): text is `${number}` => Option.isSome(Number.parse(text));

const utc = { timeZone: "UTC" } as const;
const midnight = (day: CalendarDate.CalendarDate): number => Date.parse(`${day}T00:00:00Z`);

/** How many decimals a currency has, and how many more are written where they are needed. */
interface Digits {
  readonly decimals: number;
  readonly finer: number;
  /** Whether it says what something changes by, and always has a sign. */
  readonly isChange?: boolean;
  /** Whether a whole amount is written without decimals. */
  readonly isShort?: boolean;
}

const build = (reader: Reader) => {
  const locale = localeOf(reader);
  /** So many of a unit of time, in words. Few pages need them, so that nobody else waits for their making. */
  const lasting =
    (unit: "day" | "hour" | "month" | "year") =>
    (count: number): string =>
      new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(count);
  const timeZone = DateTime.zoneToString(reader.timeZone);
  const numbers = new Intl.NumberFormat(locale);
  const percents = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 3 });
  const shifts = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false });
  const twoDigits = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 });
  const exact = new Intl.NumberFormat(locale, { maximumSignificantDigits: 15, useGrouping: false });
  const ratios = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6, useGrouping: false });
  const kilobytes = new Intl.NumberFormat(locale, { style: "unit", unit: "kilobyte" });
  const megabytes = new Intl.NumberFormat(locale, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
  const gigabytes = new Intl.NumberFormat(locale, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 });
  const terabytes = new Intl.NumberFormat(locale, { style: "unit", unit: "terabyte", maximumFractionDigits: 1 });
  const quantities = new Intl.NumberFormat(locale, { style: "unit", unit: "gigabyte", maximumFractionDigits: 3 });
  const minutes = new Intl.NumberFormat(locale, { style: "unit", unit: "minute", unitDisplay: "long" });
  const days = new Intl.DateTimeFormat(locale, { dateStyle: "medium", ...utc });
  const instants = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  const times = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone });
  const instantsWithZone = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "long", timeZone });
  const lists = new Intl.ListFormat(locale, { type: "conjunction" });
  const regions = new Intl.DisplayNames(locale, { type: "region" });
  const currencies = new Intl.DisplayNames(locale, { type: "currency" });
  const collator = new Intl.Collator(locale, { numeric: true });
  const parseNumber = numberParser(locale);
  /** Amounts with the sign of their currency, or without one. */
  const amounts = kept(
    50,
    ({ decimals, finer, isChange = false, isShort = false, sign }: Digits & { readonly sign: CurrencyCode | null }) =>
      `${sign} ${decimals} ${finer} ${isChange} ${isShort}`,
    ({ decimals, finer, isChange = false, isShort = false, sign }) =>
      new Intl.NumberFormat(locale, {
        signDisplay: isChange ? "exceptZero" : "auto",
        trailingZeroDisplay: isShort ? "stripIfInteger" : "auto",
        ...(sign === null ? { useGrouping: false } : { style: "currency", currency: sign }),
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals + finer,
      }),
  );
  const written = (amount: Amount.Amount, digits: Digits, sign: CurrencyCode | null): string => {
    // Decimal text keeps every digit of an amount, which a floating-point number does not.
    const text = Amount.format(amount, digits.decimals + digits.finer);
    return isNumeric(text) ? amounts({ ...digits, sign }).format(text) : text;
  };
  return {
    locale,
    number: (value: number): string => numbers.format(value),
    /** A number with all its decimals, such as an exchange rate in a field to fill in. */
    decimal: (value: number): string => exact.format(value),
    /** What one unit of a currency is worth in another, as exactly as banks tell it. */
    exchangeRate: (value: number): string => ratios.format(value),
    /** A round number in few letters, such as 12K. Only charts need it, so that nobody else waits for its making. */
    compact: (value: number): string => new Intl.NumberFormat(locale, { notation: "compact" }).format(value),
    count: (value: number): Count => ({ value, text: numbers.format(value) }),
    minutes: (count: number): string => minutes.format(count),
    /** What is left of some minutes, as they are counted down. */
    countdown: (seconds: number): string => `${Math.trunc(seconds / 60)}:${String.padStart(2, "0")(`${seconds % 60}`)}`,
    /** Hours and minutes of work, such as 7:04, which stand below each other in a list. */
    worked: (count: number): string => `${numbers.format(Math.floor(count / 60))}:${twoDigits.format(count % 60)}`,
    /** How long something took, as exact as that matters. */
    duration: (took: Duration.Duration): string => {
      const millis = Duration.toMillis(took);
      const seconds = millis / 1000;
      const { days: wholeDays, hours, minutes: wholeMinutes } = Duration.parts(took);
      if (seconds >= 3600 && wholeDays < 2) {
        // Whoever reads of an outage wants to know the minutes.
        return lists.format([
          lasting("hour")(24 * wholeDays + hours),
          ...(wholeMinutes === 0 ? [] : [minutes.format(wholeMinutes)]),
        ]);
      }
      const [value, unit] =
        millis < 1000
          ? [millis, "millisecond"]
          : seconds < 60
            ? [seconds, "second"]
            : seconds < 3600
              ? [seconds / 60, "minute"]
              : seconds < 2 * 86_400
                ? [seconds / 3600, "hour"]
                : [seconds / 86_400, "day"];
      return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 1 }).format(value);
    },
    /** The size of a file or of many, rounded up where it is small. */
    fileSize: (bytes: number): string =>
      bytes < 2 ** 20
        ? kilobytes.format(Math.ceil(bytes / 2 ** 10))
        : bytes < 2 ** 30
          ? megabytes.format(bytes / 2 ** 20)
          : bytes < 2 ** 40
            ? gigabytes.format(bytes / 2 ** 30)
            : terabytes.format(bytes / 2 ** 40),
    rate: (rate: Rate.Rate): string => percents.format(rate / Rate.whole),
    /** A percentage without its sign, in a field to fill in. */
    percentage: (rate: Rate.Rate): string => plain.format((rate / Rate.whole) * 100),
    money: ({ amount, currency: { code, decimals } }: Money): string => written(amount, { decimals, finer: 0 }, code),
    /** The same in large type and in small tiles, where a whole amount has no decimals. */
    shortMoney: ({ amount, currency: { code, decimals } }: Money): string =>
      written(amount, { decimals, finer: 0, isShort: true }, code),
    /** By how much an amount is changed, such as "+€2.00". */
    moneyChange: ({ amount, currency: { code, decimals } }: Money): string =>
      written(amount, { decimals, finer: 0, isChange: true }, code),
    /** How much something is of a whole, rounded down, so that only all of it is written as all of it. */
    share: (part: number, whole: number): string => percents.format(Math.floor((part / whole) * 1000) / 1000),
    /** By which part of itself something is changed, such as "+16.7%". */
    shareChange: (from: number, to: number): string => (from === 0 ? "" : shifts.format((to - from) / from)),
    /** What a unit costs of what is paid for by how much is used, with as many decimals as that needs. */
    unitPrice: (price: UnitPrice, { code, decimals }: Currency): string =>
      written(Amount.Amount.make(price), { decimals, finer: finerDecimals }, code),
    /** The same where its currency is said elsewhere, such as in a field to fill in. */
    unitAmount: (price: UnitPrice, { decimals }: Currency): string =>
      written(Amount.Amount.make(price), { decimals, finer: finerDecimals }, null),
    /** How much of something was used. */
    quantity: (quantity: Quantity): string => quantities.format(quantity / 1000),
    /** An amount where its currency is said elsewhere, such as in a field to fill in. */
    amount: ({ amount, currency: { decimals } }: Money): string => written(amount, { decimals, finer: 0 }, null),
    day: (day: CalendarDate.CalendarDate): string => days.format(midnight(day)),
    /** How long some days are, such as "30 days". */
    days: lasting("day"),
    /** How many days before or after another day something is, such as "−7 days" or "+3 days". */
    offset: (count: number): string =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "day",
        unitDisplay: "long",
        signDisplay: "exceptZero",
      }).format(count),
    hours: lasting("hour"),
    /** How long some months are, in years if they are whole ones, such as "3 months" or "1 year". */
    months: (count: number): string => (count % 12 === 0 ? lasting("year")(count / 12) : lasting("month")(count)),
    /** A full hour of the day. Only a setting needs it, so that nobody else waits for its making. */
    hour: (hour: number): string =>
      new Intl.DateTimeFormat(locale, { timeStyle: "short", ...utc }).format(Date.UTC(2000, 0, 1, hour)),
    /** The name of the day of the week, in full or in few letters. Only the calendar needs it. */
    weekday: (day: CalendarDate.CalendarDate, length: "long" | "short"): string =>
      new Intl.DateTimeFormat(locale, { weekday: length, ...utc }).format(midnight(day)),
    /** Days of the week that follow each other, by their names. */
    weekdays: ({ from, until }: Span): string =>
      new Intl.DateTimeFormat(locale, { weekday: "long", ...utc }).formatRange(midnight(from), midnight(until)),
    /** A time of the day. */
    clock: (time: ClockTime): string =>
      new Intl.DateTimeFormat(locale, { timeStyle: "short", ...utc }).format(Date.parse(`2000-01-01T${time}:00Z`)),
    /** The name of a month of any year, January being 1. */
    monthName: (month: number): string =>
      new Intl.DateTimeFormat(locale, { month: "long", ...utc }).format(Date.UTC(2000, month - 1, 1)),
    /** The month that a day is in. Few pages need it, so that nobody else waits for its making. */
    month: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", ...utc }).format(midnight(day)),
    /** The same where there is little room. */
    monthAndYear: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", ...utc }).format(midnight(day)),
    /** The months from one day to another, such as "Dec 2026 – Nov 2027". */
    monthSpan: ({ from, until }: Span): string =>
      new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", ...utc }).formatRange(
        midnight(from),
        midnight(until),
      ),
    /** The month that a day is in, in few letters and without the year, where many stand beside each other. */
    monthInShort: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { month: "short", ...utc }).format(midnight(day)),
    /** A day without its year, where many stand beside each other. */
    dayInShort: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", ...utc }).format(midnight(day)),
    /** The same with the day of the week, where the year is known. */
    dayAndWeekday: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", ...utc }).format(
        midnight(day),
      ),
    /** The name of the month that a day is in, without the year, such as for the end of a card. */
    monthOfYear: (day: CalendarDate.CalendarDate): string =>
      new Intl.DateTimeFormat(locale, { month: "long", ...utc }).format(midnight(day)),
    /** The first and the last day of a period. */
    period: ({ start, end }: Period): string =>
      days.formatRange(midnight(start), midnight(CalendarDate.addDays(end, -1))),
    /** The days of a span, the last included. */
    span: ({ from, until }: Span): string => days.formatRange(midnight(from), midnight(until)),
    instant: (instant: DateTime.Utc): string => instants.format(DateTime.toEpochMillis(instant)),
    /** A moment of which sometimes only the day is known. */
    moment: (moment: CalendarDate.CalendarDate | DateTime.Utc): string =>
      Predicate.isString(moment) ? days.format(midnight(moment)) : instants.format(DateTime.toEpochMillis(moment)),
    /** From one moment to another, with the day. */
    instants: ({ from, until }: { readonly from: DateTime.Utc; readonly until: DateTime.Utc }): string =>
      instants.formatRange(DateTime.toEpochMillis(from), DateTime.toEpochMillis(until)),
    /** A moment without its year, where many stand beside each other. */
    instantInShort: (instant: DateTime.Utc): string =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(DateTime.toEpochMillis(instant)),
    /** A moment of a day that is known. */
    time: (instant: DateTime.Utc): string => times.format(DateTime.toEpochMillis(instant)),
    /** From one moment to another, mostly of the same day. */
    times: ({ endedAt, startedAt }: { readonly startedAt: DateTime.Utc; readonly endedAt: DateTime.Utc }): string =>
      times.formatRange(DateTime.toEpochMillis(startedAt), DateTime.toEpochMillis(endedAt)),
    /** A moment where the reader is. */
    here: (instant: DateTime.Utc): DateTime.Zoned => DateTime.setZone(instant, reader.timeZone),
    /** The day that a moment is in, on the clocks of the reader. */
    dayOf: (instant: DateTime.Utc): CalendarDate.CalendarDate =>
      CalendarDate.ofInstant(DateTime.setZone(instant, reader.timeZone)),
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
    /** The name of a language by its code of ISO 639. Few pages need it, so that nobody else waits for its making. */
    language: (code: string): string => new Intl.DisplayNames(locale, { type: "language" }).of(code) ?? code,
    phone: Phone.format,
    /** A domain name in the script it was registered in. */
    host: (name: Extension | HostName): string => punycode.toUnicode(name),
    /** Sorts texts as a dictionary of the language does. */
    order: Order.make<string>((self, that) => {
      const result = collator.compare(self, that);
      return result < 0 ? -1 : result > 0 ? 1 : 0;
    }),
    /** Reads an amount as the reader writes it. */
    parseAmount: (text: string, decimals: number): Option.Option<Amount.Amount> =>
      Option.flatMap(parseNumber(text), (number) => Amount.parse(number, decimals)),
    /** Reads a number with any decimals as the reader writes it. */
    parseDecimal: (text: string): Option.Option<number> => Option.flatMap(parseNumber(text), Number.parse),
    /** Reads some time in whole minutes: 1:15, 75 min, 1 h 15 min or 1.25 hours. A number alone counts hours. */
    parseWorked: minutesParser(parseNumber),
    /** Reads a percentage as the reader writes it. */
    parseRate: (text: string): Option.Option<Rate.Rate> => Option.flatMap(parseNumber(text), Rate.parse),
  };
};
export type Format = ReturnType<typeof build>;

/**
 * A server writes for few kinds of readers at a time, and each takes a millisecond to learn about.
 *
 * **Example** (The same amount and day for three readers)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 * import { DateTime } from "effect";
 *
 * import { Amount } from "#domain/Amount";
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { CurrencyCode } from "#domain/Text";
 * import * as Format from "#localization/Format";
 *
 * const currency = { code: CurrencyCode.make("EUR"), decimals: 2 };
 * const written = (language: "de" | "en" | "ja") => {
 *   const { day, money } = Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });
 *   return [money({ amount: Amount.make(123_456), currency }), day(CalendarDate.make("2026-12-24"))];
 * };
 *
 * deepStrictEqual(written("en"), ["€1,234.56", "24 Dec 2026"]);
 * deepStrictEqual(written("de"), ["1.234,56\u00a0€", "24.12.2026"]);
 * deepStrictEqual(written("ja"), ["€1,234.56", "2026/12/24"]);
 * ```
 */
export const make: (reader: Reader) => Format = kept(
  200,
  ({ language, region, timeZone }) => `${language} ${region} ${DateTime.zoneToString(timeZone)}`,
  build,
);
