/**
 * The places of countries, by the data that Google's libaddressinput maintains. Only the data of the package is used:
 * its own formatter refuses addresses that it thinks are wrong, and people know their address better.
 */
import countryToCurrency from "country-to-currency";
import { Array, Brand, Effect, Function, Option, pipe, Record, Result, Schema, String } from "effect";

import { Address, addressIn, type Whereabouts } from "#domain/Address";
import { Refused } from "#domain/Errors";
import { addressLines, PartName, type Place, type Recipient } from "#domain/Places";
import type { Registrant } from "#domain/Registrant";
import type { Settings } from "#domain/Settings";
import { CountryCode, CurrencyCode, OptionalLine } from "#domain/Text";

import { library } from "./Countries.ts";

/** The codes of the countries and regions whose addresses are known. */
export const countries: ReadonlyArray<CountryCode> = pipe(
  library.getRegisteredCountries(),
  Array.map(({ value }) => value),
  Array.filter((code) => code !== "ZZ"),
  Array.filterMap((code) => Result.fromOption(Schema.decodeOption(CountryCode)(code), Function.constVoid)),
);

/** What is paid with in a country, by the codes of both. */
export const currencies: Readonly<Record<string, CurrencyCode>> = Record.filterMap(countryToCurrency, (code) =>
  Result.fromOption(Schema.decodeOption(CurrencyCode)(code), Function.constVoid),
);

const dataOf = (country: CountryCode) =>
  library.isValidCountryCode(country) ? library.getCountryData(country) : undefined;

/** The format of places whose data are missing. */
const usual = "%N%n%O%n%A%n%D%n%C%n%S%n%Z";

const nameOf = (type: string | undefined, usualName: PartName): PartName =>
  Option.getOrElse(Schema.decodeUnknownOption(PartName)(type), () => usualName);

/** How the addresses of a country are written, as the data of the package have it. */
export const placeOf = (country: CountryCode): Place => {
  const data = dataOf(country);
  return {
    language: data?.lang ?? null,
    format: data?.fmt ?? usual,
    latinFormat: data?.lfmt ?? null,
    required: data?.require ?? "",
    names: {
      area: nameOf(data?.state_name_type, "province"),
      locality: nameOf(data?.locality_name_type, "city"),
      district: nameOf(data?.sublocality_name_type, "suburb"),
      postcode: nameOf(data?.zip_name_type, "postal"),
    },
    areas: Array.map(data?.sub_regions ?? [], ({ key, name }) => ({
      code: key,
      name: name.default ?? key,
      latinName: name.latin ?? null,
    })),
  };
};

/** The lines of an address in the order of its country, without the country. */
export const linesOf = (address: Address, recipient?: Recipient): ReadonlyArray<string> =>
  addressLines(address, placeOf(address.country), recipient);

/** The same of a customer, of whom no more than the country may be known. */
export const postalOf = (where: Whereabouts | null): ReadonlyArray<string> => {
  const address = addressIn(where);
  return address === null ? [] : linesOf(address);
};

/** The address of the company as lines, in the order of its country. */
export const companyLines = ({ companyAddress }: Pick<Settings, "companyAddress">) =>
  companyAddress === null ? [] : linesOf(companyAddress);

/** The postcode of a country at the beginning of a line, after the sign of the country that some put before it. */
const townLine = (country: CountryCode): Option.Option<RegExp> =>
  Option.map(
    Option.fromNullishOr(dataOf(country)?.zip),
    (postcode) => new RegExp(`^(?:[A-Z]{1,2}-)?(?<postcode>${postcode})[\\s–-]+(?<town>\\S.*)$`, "u"),
  );

/** A town with the area behind it, by its code. */
const townWithArea = /^(.+) ([A-Z]{2,3})$/u;

/**
 * An address that others wrote in a few lines, such as a tax authority. The line with the postcode has the town, and what
 * stands above it is the street. Nothing if there is no such line, as half an address is worse than none.
 */
export const readAddress = (country: CountryCode, text: string): Option.Option<Address> => {
  const readFrom = (separator: string) =>
    Option.gen(function* () {
      const pattern = yield* townLine(country);
      const lines = pipe(String.split(separator)(text), Array.map(String.trim), Array.filter(String.isNonEmpty));
      const [index, { postcode = "", town = "" }] = yield* Array.findFirst(lines, (line, at) =>
        Option.map(String.match(pattern)(line), ({ groups = {} }) => [at, groups] as const),
      );
      const [, name = "", code = ""] = Option.getOrElse(String.match(townWithArea)(town), () => []);
      const hasArea = Array.some(dataOf(country)?.sub_regions ?? [], ({ key }) => key === code);
      const locality = hasArea ? name : town;
      return yield* Schema.decodeOption(Address)({
        country,
        area: hasArea ? code : "",
        locality,
        district: "",
        postcode,
        sortingCode: "",
        lines: Array.filter(Array.take(lines, index), (line) => line !== locality),
      });
    });
  return Option.orElse(readFrom("\n"), () => readFrom(","));
};

/** Where something is: in a country, and in an area of it, if it is told. */
interface Located {
  readonly country: CountryCode;
  readonly area: string;
}

/**
 * An area that is one of those of the country beside it, by its code, where the country has a list of them. Elsewhere
 * it is written freely, and it may be left out. Only `verifyArea` makes one of what somebody sends.
 */
export type KnownArea = Brand.Branded<string, "KnownArea">;
const knownArea = Brand.nominal<KnownArea>();

/** A country that `verifyArea` saw with the area beside it, so that neither of them changes alone. */
export type KnownCountry = Brand.Branded<CountryCode, "KnownCountry">;
const knownCountry = Brand.nominal<KnownCountry>();

/** An area as it was saved. The database gives it back as `verifyArea` made it, so it is not checked again. */
export const KeptArea = OptionalLine.pipe(Schema.brand("KnownArea"));

/** A country as it was saved, beside its area. */
export const KeptCountry = CountryCode.pipe(Schema.brand("KnownCountry"));

/** Something whose area is one of its country, as whatever keeps an address or hands it on takes it. */
export type Placed<A extends Located> = A & { readonly country: KnownCountry; readonly area: KnownArea };

/** Whoever a domain is for, with an address whose area is one of its country. */
export type PlacedRegistrant = Registrant & { readonly address: Placed<Address> };

const isKnown = ({ area, country }: Located): boolean => {
  const areas = dataOf(country)?.sub_regions ?? [];
  return area === "" || Array.isReadonlyArrayEmpty(areas) || Array.some(areas, ({ key }) => key === area);
};

/** Answers a place whose area is one of its country, or refuses an area that its country does not have. */
export function verifyArea<A extends Located>(place: A): Effect.Effect<Placed<A>, Refused>;
export function verifyArea<A extends Located>(place: A | null): Effect.Effect<Placed<A> | null, Refused>;
export function verifyArea<A extends Located>(place: A | null): Effect.Effect<Placed<A> | null, Refused> {
  if (place === null) return Effect.succeed(null);
  return isKnown(place)
    ? Effect.succeed({ ...place, country: knownCountry(place.country), area: knownArea(place.area) })
    : Effect.fail(new Refused({ rule: "address_area_unknown" }));
}

const folded = (name: string): string => String.toLowerCase(String.trim(name));

/**
 * An address with its area by the code that its country has for it, whichever of the names of the area was written. What
 * is none of its areas is left out.
 */
export const located = <A extends Located>(place: A): Placed<A> => {
  const { areas } = placeOf(place.country);
  const found = Array.findFirst(areas, ({ code, latinName, name }) =>
    Array.some([code, name, latinName ?? name], (each) => folded(each) === folded(place.area)),
  );
  const area = Array.isReadonlyArrayEmpty(areas)
    ? place.area
    : Option.getOrElse(
        Option.map(found, ({ code }) => code),
        () => "",
      );
  return { ...place, country: knownCountry(place.country), area: knownArea(area) };
};

/** Answers whoever a domain is for, with an address whose area is one of its country. */
export const verifyRegistrant = (registrant: Registrant): Effect.Effect<PlacedRegistrant, Refused> =>
  Effect.map(verifyArea(registrant.address), (address) => ({ ...registrant, address }));
