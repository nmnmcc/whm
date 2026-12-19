/** Who a domain is registered for. Registries want names in two parts, where a person has two. */
import { Array, pipe, Schema, String } from "effect";

import { Address } from "./Address.ts";
import { Phone } from "./Phone.ts";
import { Email, Line, OptionalLine } from "./Text.ts";

export const Registrant = Schema.Struct({
  givenName: Line,
  /** Left empty by people who have one name only. */
  familyName: OptionalLine,
  organization: OptionalLine,
  email: Email,
  phone: Phone,
  address: Address,
});
export type Registrant = typeof Registrant.Type;

const familyFirstScript = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー々・\s]+$/u;
const familyFirstCountry: ReadonlySet<string> = new Set(["HU", "VN"]);

/** The whole name in the order that is usual in its script or, for Latin letters, in the country. */
export const nameOf = ({
  givenName,
  familyName,
  address,
}: Pick<Registrant, "address" | "familyName" | "givenName">): string => {
  if (familyFirstScript.test(familyName + givenName)) return `${familyName}${givenName}`;
  const parts = familyFirstCountry.has(address.country) ? [familyName, givenName] : [givenName, familyName];
  return pipe(parts, Array.filter(String.isNonEmpty), Array.join(" "));
};
