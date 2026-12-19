/** A telephone number with its country calling code, such as `+81 3 1234 5678`, stored without spaces. */
import { Schema, SchemaTransformation, String } from "effect";
import { parsePhoneNumberFromString } from "libphonenumber-js";

const parse = (text: string) => parsePhoneNumberFromString(String.normalize("NFKC")(text));

export const Phone = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => parse(text)?.number ?? text,
      encode: (number) => number,
    }),
  ),
)
  .check(
    Schema.makeFilter((text) => parse(text)?.isPossible() === true, {
      expected: "a telephone number that begins with + and the country calling code",
    }),
  )
  .pipe(Schema.brand("Phone"));
export type Phone = typeof Phone.Type;

/** The number in groups, as it is dialled from abroad. */
export const format = (phone: Phone): string => parse(phone)?.formatInternational() ?? phone;

/** The country calling code and the rest, which some registrars want apart. */
export const split = (phone: Phone): { readonly callingCode: string; readonly national: string } => {
  const parsed = parse(phone);
  return { callingCode: parsed?.countryCallingCode ?? "", national: parsed?.nationalNumber ?? phone };
};
