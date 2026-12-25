/**
 * A telephone number with its country calling code, such as `+81 3 1234 5678`, stored without spaces. People may leave
 * the code out where the country is known.
 */
import { Predicate, Schema, SchemaTransformation } from "effect";
import { isSupportedCountry, parsePhoneNumberFromString } from "libphonenumber-js";

import { completed } from "./Completed.ts";
import { expects } from "./Problem.ts";
import { normalized } from "./Unicode.ts";

/** A number without a calling code is read as it is dialled in the country, if there is one. */
const parse = (text: string, country = "") =>
  parsePhoneNumberFromString(
    normalized("NFKC")(text),
    isSupportedCountry(country) ? { defaultCountry: country } : undefined,
  );

export const Phone = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => parse(text)?.number ?? text,
      encode: (number) => number,
    }),
  ),
)
  .check(Schema.makeFilter((text) => parse(text)?.isPossible() === true, expects("phone")))
  .pipe(Schema.brand("Phone"));
export type Phone = typeof Phone.Type;

/** A number as it is dialled in a country, with its calling code. What is no number there stays as it is. */
export const dialledIn = (country: string | undefined, text: string): string => parse(text, country)?.number ?? text;

interface Reachable {
  readonly phone?: string | null;
  readonly address?: { readonly country: string } | null;
}

/**
 * A record whose phone number may be written as it is dialled in the country of its address. The country is looked up
 * when the whole is read, so it does not matter which of the two somebody fills in first or changes later. Where only
 * the number is given, it needs its calling code.
 */
export const reachable = <S extends Schema.Constraint & { readonly Encoded: Reachable }>(record: S) =>
  completed(record, (written) =>
    Predicate.isString(written.phone)
      ? { ...written, phone: dialledIn(written.address?.country, written.phone) }
      : written,
  );

/** The number in groups, as it is dialled from abroad. */
export const format = (phone: Phone): string => parse(phone)?.formatInternational() ?? phone;

/** The country calling code and the rest, which some registrars want apart. */
export const split = (phone: Phone): { readonly callingCode: string; readonly national: string } => {
  const parsed = parse(phone);
  return { callingCode: parsed?.countryCallingCode ?? "", national: parsed?.nationalNumber ?? phone };
};
