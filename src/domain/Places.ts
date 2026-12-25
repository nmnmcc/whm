/**
 * How places write their addresses, by the data that Google's libaddressinput maintains. Forms ask for the parts in the
 * order of the place, and documents, views and previews write an address with the one function here, wherever they run.
 */
import { Array, HashSet, Option, pipe, Record, Schema, String } from "effect";

import type { Address, Part } from "./Address.ts";
import type { Language } from "./Language.ts";
import { CountryCode, CurrencyCode } from "./Text.ts";

/** What a part of an address is called somewhere, in the words of CLDR and of Google's address data. */
export const PartName = Schema.Literals([
  "area",
  "city",
  "county",
  "department",
  "district",
  "do_si",
  "eircode",
  "emirate",
  "island",
  "neighborhood",
  "oblast",
  "parish",
  "pin",
  "post_town",
  "postal",
  "prefecture",
  "province",
  "region",
  "sorting_code",
  "state",
  "suburb",
  "townland",
  "village_township",
  "zip",
]);
export type PartName = typeof PartName.Type;

/** How the addresses of a country are written. */
export const Place = Schema.Struct({
  /** The language of its addresses, if it is known. Who reads another one gets them in Latin letters. */
  language: Schema.NullOr(Schema.String),
  /** The order of the parts, in the tokens of the data: `%A` the lines, `%C` the city, `%n` a new line, and so on. */
  format: Schema.String,
  /** The order of an address in Latin letters, where it is another. */
  latinFormat: Schema.NullOr(Schema.String),
  /** The parts that addresses there have, by the letters of their tokens. */
  required: Schema.String,
  /** What the parts are called there. */
  names: Schema.Struct({ area: PartName, locality: PartName, district: PartName, postcode: PartName }),
  /** The areas to choose from. Without any they are written freely. */
  areas: Schema.Array(
    Schema.Struct({
      code: Schema.String,
      /** Its name in the script of the country. */
      name: Schema.String,
      /** Its name in Latin letters, where it has another one. */
      latinName: Schema.NullOr(Schema.String),
    }),
  ),
});
export type Place = typeof Place.Type;

export const PlaceList = Schema.Struct({
  countries: Schema.Array(CountryCode),
  /** What is paid with in each of them, as far as it is known. */
  currencies: Schema.Record(Schema.String, CurrencyCode),
  timeZones: Schema.Array(Schema.String),
});

/** A part of an address as its form asks for it. */
export type FormPart =
  | { readonly part: "lines" }
  | { readonly part: Part; readonly name: PartName; readonly isUsual: boolean };

const speaks = (language: Language, local: string | null): boolean =>
  local !== null && new Intl.Locale(language).language === new Intl.Locale(local).language;

const tokensIn = (format: string) =>
  Array.map(Array.fromIterable(String.matchAll(/%([NOADCSZX])/gu)(format)), ([, field = ""]) => field);

/**
 * The form for an address in a place. Who reads its language fills it in as people there write it. The others get the
 * order and the names of the areas in Latin letters, where there are any.
 */
export const formOf = (place: Place, language: Language) => {
  const isLocal = speaks(language, place.language);
  const format = (isLocal ? null : place.latinFormat) ?? place.format;
  const isUsual = (token: string) => String.includes(token)(place.required);
  const parts: Readonly<Record<string, FormPart>> = {
    A: { part: "lines" },
    S: { part: "area", name: place.names.area, isUsual: isUsual("S") },
    C: { part: "locality", name: place.names.locality, isUsual: isUsual("C") },
    D: { part: "district", name: place.names.district, isUsual: isUsual("D") },
    Z: { part: "postcode", name: place.names.postcode, isUsual: isUsual("Z") },
    X: { part: "sortingCode", name: "sorting_code", isUsual: isUsual("X") },
  };
  return {
    /** The parts in the order in which people there write them. The others are not in use. */
    parts: Array.flatMap(tokensIn(format), (token) => Array.fromOption(Record.get(parts, token))),
    areas: Array.map(place.areas, ({ code, latinName, name }) => ({
      code,
      name: (isLocal ? null : latinName) ?? name,
    })),
  };
};

/** Whom an address is for, as the first lines of a letter name them. */
export interface Recipient {
  readonly name: string;
  readonly company: string;
}

/** The post of these countries wants the code of the state or province and not its name. */
const abbreviated = HashSet.make("AU", "BR", "CA", "IT", "US");

const latin = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

const isInLatin = ({ lines, locality }: Pick<Address, "lines" | "locality">): boolean =>
  latin.test(Array.join([...lines, locality], ""));

/** The area of an address as it is written there: by its name, unless the post of its country wants its code. */
export const areaOf = (address: Address, place: Place): string => {
  const isLatin = isInLatin(address);
  // A name in another script has no place in an address in Latin letters.
  const named = ({ latinName, name }: Place["areas"][number]) =>
    Array.findFirst(
      [isLatin ? latinName : null, name],
      (each): each is string => each !== null && (!isLatin || latin.test(each)),
    );
  return HashSet.has(abbreviated, address.country)
    ? address.area
    : pipe(
        Array.findFirst(place.areas, ({ code }) => code === address.area),
        Option.flatMap(named),
        Option.getOrElse(() => address.area),
      );
};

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
 * The lines of an address in the order of its place, without the country. Countries with a script of their own write an
 * address in Latin letters in another order.
 */
export const addressLines = (address: Address, place: Place, recipient?: Recipient): ReadonlyArray<string> => {
  const isLatin = isInLatin(address);
  const format = (isLatin ? place.latinFormat : null) ?? place.format;
  const area = areaOf(address, place);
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
