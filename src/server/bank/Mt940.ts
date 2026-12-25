/**
 * Statements as SWIFT has them in its message 940: lines that begin with a number between colons. What a movement was for is
 * free text there, and the banks have agreed on two ways to say in it who paid: numbered parts, as in Germany and Austria,
 * and names between slashes, as in the Netherlands and much of the rest.
 */
import { Array, Number, Option, pipe, Record, Schema, String } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import { CurrencyCode } from "#domain/Text";

import { accountNumber, amountOf, dayOf, firstOf, type Movement, named, oneLine, type Statement } from "./Statement.ts";

/** A line with a number, and those after it that have none. */
interface Field {
  readonly tag: string;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
}

/**
 * Cuts before each item that begins something new. What stands before the first of those is a part of its own. A part
 * grows in place, as a statement of a busy year has many thousands of lines.
 */
const cut = <A>(items: ReadonlyArray<A>, begins: (item: A) => boolean): ReadonlyArray<Array.NonEmptyReadonlyArray<A>> =>
  Array.reduce(items, Array.empty<Array.NonEmptyArray<A>>(), (parts, item) => {
    const last = parts.at(-1);
    if (last === undefined || begins(item)) parts.push([item]);
    else last.push(item);
    return parts;
  });

const tagged = /^:(\d{2}[A-Z]?):(.*)$/;

const fieldsOf = (text: string): ReadonlyArray<Field> => {
  // What stands around a message says nothing about it.
  const lines = Array.filter(String.split(text, /\r\n|\r|\n/), (line) => !/^(-|\{|-?\})/.test(line));
  return Array.getSomes(
    Array.map(
      cut(lines, (line) => tagged.test(line)),
      ([first, ...rest]) => {
        const [, tag, start] = tagged.exec(first) ?? [];
        return tag === undefined || start === undefined
          ? Option.none()
          : Option.some<Field>({ tag, lines: Array.prepend(rest, start) });
      },
    ),
  );
};

/** Two digits for the year. A statement is about days that were not long ago. */
const dayFrom = (written: string) => {
  const [, year = "", month = "", day = ""] = /^(\d{2})(\d{2})(\d{2})$/.exec(written) ?? [];
  return dayOf(`20${year}-${month}-${day}`);
};

/** Two digits of a day, which begin at some place. */
const twoOf = (written: string, from: number) => globalThis.Number(String.slice(from, from + 2)(written));

/** The day of the booking has no year: it is the one that is next to the day from which the money counts. */
const bookedOn = (valued: string, booked: string | undefined): Option.Option<CalendarDate> => {
  if (booked === undefined) return dayFrom(valued);
  const months = twoOf(valued, 2) - twoOf(booked, 0);
  const year = twoOf(valued, 0) + (months > 6 ? 1 : months < -6 ? -1 : 0);
  return dayFrom(`${String.padStart(2, "0")(`${year}`)}${booked}`);
};

const balance = /^([CD])(\d{6})([A-Z]{3})/;
const movement =
  /^(\d{6})(\d{4})?(RC|RD|C|D)[A-Z]?(\d+(?:,\d*)?)(?:[A-Z][A-Z0-9]{3})?([^/]*(?:\/(?!\/)[^/]*)*)(?:\/\/(.*))?$/;

interface Details {
  readonly party: string;
  readonly partyAccount: string;
  readonly text: string;
}

/** What stands behind names such as `SVWZ+`. */
const labelled = (text: string): string => {
  const parts = String.split(text, /(EREF|KREF|MREF|CRED|DEBT|COAM|OAMT|SVWZ|ABWA|ABWE|IBAN|BIC)\+/);
  const at = parts.indexOf("SVWZ");
  return at === -1 ? text : (parts[at + 1] ?? text);
};

/** `166?00SEPA?20SVWZ+RE 2036?31DE89…?32KANZLEI AYDIN`. The parts have 27 signs and end within words. */
const numbered = (text: string): Option.Option<Details> => {
  const [, mark] = /^\d{3}([^\w\s])\d{2}/.exec(text) ?? [];
  if (mark === undefined) return Option.none();
  // The same sign can stand in what somebody has written.
  const parts = Array.map(Array.drop(String.split(text, new RegExp(`\\${mark}(?=\\d{2})`)), 1), (part) => ({
    number: globalThis.Number(String.slice(0, 2)(part)),
    text: String.slice(2)(part),
  }));
  const within = (...spans: ReadonlyArray<readonly [number, number]>) =>
    Array.join(
      Array.map(
        Array.filter(parts, ({ number }) =>
          Array.some(spans, ([minimum, maximum]) => Number.between(number, { minimum, maximum })),
        ),
        (part) => part.text,
      ),
      "",
    );
  return Option.some({
    party: oneLine(within([32, 33])),
    partyAccount: accountNumber(within([31, 31])),
    text: oneLine(labelled(within([20, 29], [60, 63]))),
  });
};

const names =
  /\/(TRTP|CNTP|IBAN|BIC|SWIFT|NAME|ADDR|REMI|EREF|KREF|MARF|CSID|PREF|RTRN|ACCW|ORDP|BENM|ID|PURP|ULTD|ULTC|ISDT|RTYP|SVCL|CHGS|EXCH|OCMT|TRCD|BUSP)\//;

/** `/TRTP/SEPA/IBAN/NL91…/NAME/J. JANSEN/REMI/USTD//2036/EREF/…`. */
const slashed = (text: string): Option.Option<Details> => {
  const parts = String.split(text, names);
  if (parts.length < 3) return Option.none();
  const of = Record.fromEntries(
    Array.map(Array.chunksOf(Array.drop(parts, 1), 2), ([name, value]) => [name, value ?? ""] as const),
  );
  const [account, , party = ""] = String.split(of["CNTP"] ?? "", "/");
  return Option.some({
    party: oneLine(firstOf(of["NAME"] ?? "", party)),
    partyAccount: accountNumber(firstOf(of["IBAN"] ?? "", account)),
    text: oneLine(String.replace(/^(USTD\/\/|STRD\/(CUR|ISO)?\/?)/, "")(of["REMI"] ?? "")),
  });
};

const detailsOf = (lines: ReadonlyArray<string>): Details => {
  const text = Array.join(lines, "");
  return pipe(
    numbered(text),
    Option.orElse(() => slashed(text)),
    Option.getOrElse(() => ({ party: "", partyAccount: "", text: oneLine(Array.join(lines, " ")) })),
  );
};

const movementOf = (written: string, details: ReadonlyArray<string>, currency: CurrencyCode): Option.Option<Movement> =>
  Option.gen(function* () {
    const [, valued = "", booked, sign = "", figures = "", , reference = ""] = yield* Option.fromNullishOr(
      movement.exec(written),
    );
    const amount = yield* amountOf(String.replace(",", ".")(figures), currency);
    return {
      reference: named(reference),
      bookedOn: yield* bookedOn(valued, booked),
      // What takes back money that came goes away, and the other way round.
      amount: sign === "C" || sign === "RD" ? amount : Amount.negate(amount),
      ...detailsOf(details),
    };
  });

/** What one message says of an account. */
const statementOf = (fields: ReadonlyArray<Field>): Option.Option<Statement> =>
  Option.gen(function* () {
    const first = (...tags: ReadonlyArray<string>) =>
      Option.map(
        Array.findFirst(fields, ({ tag }) => Array.contains(tags, tag)),
        ({ lines }) => Array.headNonEmpty(lines),
      );
    const number = accountNumber(yield* first("25", "25P"));
    const opening = yield* Option.flatMap(first("60F", "60M"), String.match(balance));
    const closing = Option.flatMap(first("62F", "62M"), String.match(balance));
    const currency = yield* Schema.decodeUnknownOption(CurrencyCode)(opening[3]);
    const written = Array.map(fields, ({ lines, tag }, index) => {
      if (tag !== "61") return [];
      const next = fields[index + 1];
      return [movementOf(Array.headNonEmpty(lines), next?.tag === "86" ? next.lines : Array.drop(lines, 1), currency)];
    });
    const movements = Array.flatten(written);
    return {
      number,
      name: "",
      currency,
      from: dayFrom(opening[2] ?? ""),
      until: Option.flatMap(closing, ([, , day = ""]) => dayFrom(day)),
      movements: Array.getSomes(movements),
      unreadable: Array.filter(movements, Option.isNone).length,
    };
  });

/** What the messages in a file say, or nothing if there is none. */
export const read = (text: string): Option.Option<ReadonlyArray<Statement>> => {
  const messages = cut(fieldsOf(text), ({ tag }) => tag === "20");
  return Option.liftPredicate(Array.isReadonlyArrayNonEmpty)(Array.getSomes(Array.map(messages, statementOf)));
};
