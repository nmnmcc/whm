/**
 * How addresses are written in each country, by the data that Google's
 * libaddressinput maintains. Only the data of the package is used: its own
 * formatter refuses addresses that it thinks are wrong, and people know their
 * address better.
 */
import { createRequire } from "node:module";

import { Array, Function, HashSet, Option, pipe, Record, Result, Schema, String } from "effect";
import type * as LibAddress from "lib-address";

import type { Address } from "#domain/Address";
import { CountryCode } from "#domain/Text";

// The module form of the package cannot be loaded, because it calls `require`.
const library: typeof LibAddress = createRequire(import.meta.url)("lib-address");

/** The codes of the countries and regions whose addresses are known. */
export const countries: ReadonlyArray<CountryCode> = pipe(
  library.getRegisteredCountries(),
  Array.map(({ value }) => value),
  Array.filter((code) => code !== "ZZ"),
  Array.filterMap((code) => Result.fromOption(Schema.decodeOption(CountryCode)(code), Function.constVoid)),
);

export interface Recipient {
  readonly name: string;
  readonly company: string;
}

/** The post of these countries wants the code of the state or province and not its name. */
const abbreviated = HashSet.make("AU", "BR", "CA", "IT", "US");

const latin = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

/** The format of places whose data are missing. */
const usual = "%N%n%O%n%A%n%D%n%C%n%S%n%Z";

type Token = { readonly field: string; readonly text: string } | { readonly field: null; readonly text: string };

const isEmpty = (token: Token | undefined): boolean => token !== undefined && token.field !== null && token.text === "";

/** Drops what is empty, together with the signs between it and its neighbours. */
const prune = (tokens: ReadonlyArray<Token>): ReadonlyArray<Token> =>
  Array.filter(
    tokens,
    (token, index) =>
      !isEmpty(token) && (token.field !== null || !(isEmpty(tokens[index - 1]) || isEmpty(tokens[index + 1]))),
  );

/**
 * The lines of an address in the order of its country, without the country.
 * Countries with a script of their own write an address in Latin letters in
 * another order.
 */
export const addressLines = (address: Address, recipient?: Recipient): ReadonlyArray<string> => {
  const data = library.isValidCountryCode(address.country) ? library.getCountryData(address.country) : undefined;
  const isLatin = latin.test(Array.join([...address.lines, address.locality], ""));
  const format = (isLatin ? data?.lfmt : undefined) ?? data?.fmt ?? usual;
  const region = Array.findFirst(data?.sub_regions ?? [], ({ key }) => key === address.area);
  // A name in another script has no place in an address in Latin letters.
  const named = (names: { readonly latin?: string; readonly default?: string }) =>
    Array.findFirst(
      [isLatin ? names.latin : undefined, names.default, address.area],
      (name): name is string => name !== undefined && (!isLatin || latin.test(name)),
    );
  const area = HashSet.has(abbreviated, address.country)
    ? address.area
    : Option.match(region, {
        onNone: () => address.area,
        onSome: ({ name }) => Option.getOrElse(named(name), () => address.area),
      });
  const parts = {
    S: area,
    // A city that is a province of its own is written once.
    C: address.locality === area ? "" : address.locality,
    D: address.district,
    Z: address.postcode,
    X: address.sortingCode,
  };
  // What a country has no place for goes with the street, so that nothing is lost.
  const others = pipe(
    parts,
    Record.filter((text, field) => text !== "" && !String.includes(`%${field}`)(format)),
    Record.values,
  );
  const fields: Readonly<Record<string, string>> = {
    ...parts,
    N: recipient?.name ?? "",
    O: recipient?.company ?? "",
    A: isLatin
      ? Array.join([...address.lines, ...Array.reverse(others)], "\n")
      : `${Array.join(others, "")}${Array.join(address.lines, "\n")}`,
  };
  const tokens = (line: string): ReadonlyArray<Token> =>
    pipe(
      Array.fromIterable(String.matchAll(/%([NOADCSZX])|[^%]+/gu)(line)),
      Array.map(([text, field]): Token =>
        field === undefined
          ? { field: null, text }
          : { field, text: Option.getOrElse(Record.get(fields, field), () => "") },
      ),
    );
  return pipe(
    String.split("%n")(format),
    Array.flatMap((line) =>
      pipe(
        prune(tokens(line)),
        (kept) => (Array.some(kept, ({ field }) => field !== null) ? kept : []),
        Array.map(({ text }) => text),
        Array.join(""),
        String.split("\n"),
      ),
    ),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
  );
};
