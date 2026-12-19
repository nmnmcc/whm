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

/** The two parts that a name probably has, as a proposal. Nobody can know, so whoever it belongs to has to check them. */
export const namesOf = (name: string, country: string): Pick<Registrant, "familyName" | "givenName"> => {
  const words = String.split(String.trim(name), /\s+/);
  const [first] = words;
  const last = Array.lastNonEmpty(words);
  if (words.length === 1) return { givenName: first, familyName: "" };
  return familyFirstScript.test(name) || familyFirstCountry.has(country)
    ? { familyName: first, givenName: Array.join(Array.drop(words, 1), " ") }
    : { familyName: last, givenName: Array.join(Array.dropRight(words, 1), " ") };
};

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
