/**
 * What a file of a bank says: the accounts that it is about, and what moved on each of them. Banks write the same things
 * in several ways, and each way has a module of its own beside this one.
 */
import { Array, Number, Option, Order, pipe, Record, Schema, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { usualDecimals } from "#domain/Money";
import type { CurrencyCode } from "#domain/Text";

/** Money that came or went. */
export interface Movement {
  /** What the bank calls it. It is empty where the bank gives it no name of its own. */
  readonly reference: string;
  readonly bookedOn: CalendarDate;
  /** In the decimals that the currency usually has. It is negative if the money went away. */
  readonly amount: Amount.Amount;
  /** Whoever paid, or was paid. */
  readonly party: string;
  readonly partyAccount: string;
  readonly text: string;
}

/** What a file says of one account. */
export interface Statement {
  /** The number of the account, as an IBAN if it has one. */
  readonly number: string;
  readonly name: string;
  readonly currency: CurrencyCode;
  /** The first and the last day that it is about, if the bank says so. */
  readonly from: Option.Option<CalendarDate>;
  readonly until: Option.Option<CalendarDate>;
  readonly movements: ReadonlyArray<Movement>;
  /** How many more it has that nobody can read. */
  readonly unreadable: number;
}

/** What banks write where they have no name for something. */
const nameless = ["", "NONREF", "NOTPROVIDED", "NOTAVAILABLE"];
export const named = (reference: string): string => {
  const name = String.trim(reference);
  return Array.contains(nameless, String.toUpperCase(name)) ? "" : name;
};

/** The first of some texts that says something. */
export const firstOf = (...texts: ReadonlyArray<string>): string =>
  Option.getOrElse(Array.findFirst(texts, String.isNonEmpty), () => "");

/** One line, without the blanks with which some banks fill it up. */
export const oneLine = (text: string): string => pipe(text, String.replaceAll(/\s+/g, " "), String.trim);

/** An account number as it is compared: IBANs are often written in groups of four. */
export const accountNumber = (text: string): string => pipe(text, String.replaceAll(/\s+/g, ""), String.toUpperCase);

export const dayOf = Schema.decodeUnknownOption(CalendarDate);

/** Banks may write more decimals than the currency has, as long as they are zeros. */
export const amountOf = (text: string, currency: CurrencyCode): Option.Option<Amount.Amount> =>
  Amount.parse(pipe(String.trim(text), String.replace(/(\.(?:\d*[1-9])?)0+$/, "$1")), usualDecimals(currency));

/** One statement for each account, as some banks write one for each day. */
export const joined = (statements: ReadonlyArray<Statement>): ReadonlyArray<Statement> =>
  Array.map(Record.values(Array.groupBy(statements, ({ currency, number }) => `${number} ${currency}`)), (parts) => {
    const [first] = parts;
    const days = (of: (statement: Statement) => Option.Option<CalendarDate>) =>
      Array.sort(Array.getSomes(Array.map(parts, of)), Order.String);
    return {
      ...first,
      name: firstOf(...Array.map(parts, Struct.get("name"))),
      from: Array.head(days(Struct.get("from"))),
      until: Array.last(days(Struct.get("until"))),
      movements: Array.flatMap(parts, Struct.get("movements")),
      unreadable: Number.sumAll(Array.map(parts, Struct.get("unreadable"))),
    };
  });
