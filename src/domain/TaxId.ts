/** The numbers under which the tax authorities of Europe know companies, and what those say about them. */
import { Array, Option, Schema, String } from "effect";

import { TaxIdCheckId } from "./Ids.ts";
import { AuthorityName } from "./Modules.ts";
import { CountryCode } from "./Text.ts";

/** A number that begins with the place where it was given out. */
export interface VatNumber {
  /** The whole number, without the spaces and signs that people write into it. */
  readonly text: string;
  readonly prefix: string;
  /** What follows the prefix. */
  readonly digits: string;
  readonly country: CountryCode;
}

const prefixes = String.split(" ")(
  "AT BE BG CY CZ DE DK EE EL ES FI FR GB HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK XI",
);
const form = new RegExp(`^(${Array.join(prefixes, "|")})([\\dA-Z+*]{2,12})$`, "u");

/** Greece and Northern Ireland have prefixes that are not the code of a country. */
const countries: Readonly<Record<string, string>> = { EL: "GR", XI: "GB" };

/** With what the numbers of a country begin. Those of Northern Ireland are for goods only. */
export const prefixOf = (country: CountryCode): string => (country === "GR" ? "EL" : country);

/** Whether companies of a country have numbers that can be read here. */
export const isNumbered = (country: CountryCode): boolean => Array.contains(prefixes, prefixOf(country));

/** Reads what someone entered as their tax number. Without a prefix nobody can say whose number it is. */
export const read = (taxId: string): Option.Option<VatNumber> => {
  const text = String.replace(/[^\dA-Z+*]/gu, "")(String.toUpperCase(taxId));
  return Option.map(String.match(form)(text), ([, prefix = "", digits = ""]) => ({
    text,
    prefix,
    digits,
    country: CountryCode.make(countries[prefix] ?? prefix),
  }));
};

/** The number of a customer, and the one that an authority has confirmed last. */
export interface Confirmable {
  readonly taxId: string;
  readonly confirmedTaxId: string | null;
}

/** The number of a customer if it is confirmed. One that was changed since is not. */
export const confirmed = ({ confirmedTaxId, taxId }: Confirmable): Option.Option<VatNumber> =>
  Option.filter(read(taxId), ({ text }) => text === confirmedTaxId);

/**
 * What is known about a number:
 *
 * - `awaited`: the authority has not answered yet.
 * - `confirmed`: it is valid.
 * - `unknown`: the authority does not know it.
 */
export const TaxIdState = Schema.Literals(["awaited", "confirmed", "unknown"]);
export type TaxIdState = typeof TaxIdState.Type;

/** An answer of an authority, which is kept as evidence. */
export const TaxIdCheck = Schema.Struct({
  id: TaxIdCheckId,
  number: Schema.String,
  authority: AuthorityName,
  isValid: Schema.Boolean,
  /** The name and the address that belong to the number, if the authority tells them. */
  name: Schema.String,
  address: Schema.String,
  /** Proves to the authority that it was asked. It gives one only to someone whose own number it knows. */
  reference: Schema.String,
  checkedAt: Schema.DateTimeUtc,
});
export type TaxIdCheck = typeof TaxIdCheck.Type;

export const TaxIdCheckFilter = Schema.Struct({ before: Schema.optionalKey(TaxIdCheckId) });
