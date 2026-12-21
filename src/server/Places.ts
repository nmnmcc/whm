/**
 * How addresses are written in each country, by the data that Google's
 * libaddressinput maintains. Only the data of the package is used: its own
 * formatter refuses addresses that it thinks are wrong, and people know their
 * address better.
 */
import { Array, Effect, Function, HashSet, Option, pipe, Record, Result, Schema, String } from "effect";

import type { Address } from "#domain/Address";
import { Refused } from "#domain/Errors";
import type { Language } from "#domain/Language";
import { PartName, type Place } from "#domain/Places";
import type { Settings } from "#domain/Settings";
import { CountryCode } from "#domain/Text";

import { library } from "./Countries.ts";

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

const dataOf = (country: CountryCode) =>
  library.isValidCountryCode(country) ? library.getCountryData(country) : undefined;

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

const isInLatin = ({ lines, locality }: Pick<Address, "lines" | "locality">): boolean =>
  latin.test(Array.join([...lines, locality], ""));

/** The area of an address as it is written there: by its name, unless the post of its country wants its code. */
export const areaOf = (address: Address): string => {
  const isLatin = isInLatin(address);
  const region = Array.findFirst(dataOf(address.country)?.sub_regions ?? [], ({ key }) => key === address.area);
  // A name in another script has no place in an address in Latin letters.
  const named = (names: { readonly latin?: string; readonly default?: string }) =>
    Array.findFirst(
      [isLatin ? names.latin : undefined, names.default, address.area],
      (name): name is string => name !== undefined && (!isLatin || latin.test(name)),
    );
  return HashSet.has(abbreviated, address.country)
    ? address.area
    : Option.match(region, {
        onNone: () => address.area,
        onSome: ({ name }) => Option.getOrElse(named(name), () => address.area),
      });
};

/**
 * The lines of an address in the order of its country, without the country.
 * Countries with a script of their own write an address in Latin letters in
 * another order.
 */
export const addressLines = (address: Address, recipient?: Recipient): ReadonlyArray<string> => {
  const data = dataOf(address.country);
  const isLatin = isInLatin(address);
  const format = (isLatin ? data?.lfmt : undefined) ?? data?.fmt ?? usual;
  const area = areaOf(address);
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

/** The address of the company as lines, in the order of its country. Without a country, its lines are all there is. */
export const companyLines = ({ companyAddress, companyCountry }: Pick<Settings, "companyAddress" | "companyCountry">) =>
  companyAddress === null
    ? []
    : companyCountry === null
      ? companyAddress.lines
      : addressLines({ ...companyAddress, country: companyCountry });

const nameOf = (type: string | undefined, usualName: PartName): PartName =>
  Option.getOrElse(Schema.decodeUnknownOption(PartName)(type), () => usualName);

const speaks = (language: Language, local: string | undefined): boolean =>
  local !== undefined && new Intl.Locale(language).language === new Intl.Locale(local).language;

/**
 * The form for an address in a country. Who reads its language writes it as
 * people there do. The others get the order and the names in Latin letters,
 * where there are any.
 */
export const placeOf = (country: CountryCode, language: Language): Place => {
  const data = dataOf(country);
  const isLocal = speaks(language, data?.lang);
  const format = (isLocal ? undefined : data?.lfmt) ?? data?.fmt ?? usual;
  const needed = data?.require ?? "";
  const parts: Readonly<Record<string, Place["parts"][number]>> = {
    A: { part: "lines" },
    S: { part: "area", name: nameOf(data?.state_name_type, "province"), isUsual: String.includes("S")(needed) },
    C: { part: "locality", name: nameOf(data?.locality_name_type, "city"), isUsual: String.includes("C")(needed) },
    D: { part: "district", name: nameOf(data?.sublocality_name_type, "suburb"), isUsual: String.includes("D")(needed) },
    Z: { part: "postcode", name: nameOf(data?.zip_name_type, "postal"), isUsual: String.includes("Z")(needed) },
    X: { part: "sortingCode", name: "sorting_code", isUsual: String.includes("X")(needed) },
  };
  const order = Array.flatMap(Array.fromIterable(String.matchAll(/%([ACDSXZ])/gu)(format)), ([, field = ""]) =>
    Array.fromOption(Record.get(parts, field)),
  );
  return {
    parts: order,
    areas: Array.map(data?.sub_regions ?? [], ({ key, name }) => ({
      code: key,
      name: (isLocal ? undefined : name.latin) ?? name.default ?? key,
    })),
  };
};

const isKnown = ({ area, country }: Pick<Address, "area" | "country">): boolean => {
  const areas = dataOf(country)?.sub_regions ?? [];
  return area === "" || Array.isReadonlyArrayEmpty(areas) || Array.some(areas, ({ key }) => key === area);
};

/**
 * Refuses an area that is not one of those that its country has, by its code, where the country has a list of them.
 * Other areas are written freely, and an address may leave it out.
 */
export const verifyArea = (place: Pick<Address, "area" | "country"> | null): Effect.Effect<void, Refused> =>
  place === null || isKnown(place) ? Effect.void : Effect.fail(new Refused({ rule: "address_area_unknown" }));
