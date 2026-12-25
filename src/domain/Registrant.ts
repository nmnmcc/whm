/** Who a domain is registered for. Registries want names in two parts, where a person has two. */
import { Array, Equal, Option, pipe, Schema, String } from "effect";

import { Address, type Whereabouts } from "./Address.ts";
import { Phone, reachable } from "./Phone.ts";
import { Email, Line, OptionalLine } from "./Text.ts";

export const Registrant = reachable(
  Schema.Struct({
    givenName: Line,
    /** Left empty by people who have one name only. */
    familyName: OptionalLine,
    organization: OptionalLine,
    email: Email,
    phone: Phone,
    address: Address,
  }),
);
export type Registrant = typeof Registrant.Type;

/** What someone may be to a domain. Registries keep one contact for each. */
export const Role = Schema.Literals(["registrant", "admin", "tech", "billing"]);
export type Role = typeof Role.Type;

export const Contacts = Schema.Record(Role, Registrant);
export type Contacts = typeof Contacts.Type;

/** The contacts as the registry has them. They may lack what wsctl asks for, so nothing of them is checked. */
export const RecordedContacts = Schema.toEncoded(Contacts);
export type RecordedContacts = typeof RecordedContacts.Type;

const Own = Schema.NullOr(Registrant);

/** The contacts that a domain shall have. A role is left empty that nobody has apart from whoever has it usually. */
export const ContactsInput = Schema.Struct({ registrant: Registrant, admin: Own, tech: Own, billing: Own });
export type ContactsInput = typeof ContactsInput.Type;
type Written = typeof ContactsInput.Encoded;

/** The contacts that a domain has, as whoever changes them begins with. */
export const DomainContacts = Schema.Struct({
  contacts: Schema.toEncoded(ContactsInput),
  /** Whether the other roles can have contacts of their own. */
  hasOthers: Schema.Boolean,
});
export type DomainContacts = typeof DomainContacts.Type;

/** The contacts of a domain, in each role somebody or whoever has it usually. */
export interface InRoles<R extends Registrant> {
  readonly registrant: R;
  readonly admin: R | null;
  readonly tech: R | null;
  readonly billing: R | null;
}

/** Fills the empty roles with whoever has them usually: the registrant, unless the operator looks after all domains. */
export const inRoles = <R extends Registrant>(
  { admin, billing, registrant, tech }: InRoles<R>,
  operator: R | null,
): Readonly<Record<Role, R>> => {
  const usual = operator ?? registrant;
  return { registrant, admin: admin ?? usual, tech: tech ?? usual, billing: billing ?? usual };
};

/** The contacts of a domain of which no more is said than whose it is. */
export const onlyRegistrant = <R extends Registrant>(registrant: R): InRoles<R> => ({
  registrant,
  admin: null,
  tech: null,
  billing: null,
});

/** Empties the roles that nobody has apart from whoever has them usually. */
export const apart = (
  { admin, billing, registrant, tech }: RecordedContacts,
  operator: typeof Registrant.Encoded | null,
): Written => {
  const own = (contact: typeof Registrant.Encoded) => (Equal.equals(contact, operator ?? registrant) ? null : contact);
  return { registrant, admin: own(admin), tech: own(tech), billing: own(billing) };
};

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

/** What is known of a customer, who is who most of them register a domain for. */
export interface Known {
  readonly name: string;
  readonly email: string;
  readonly company?: string;
  readonly phone?: string | null;
  readonly address?: typeof Whereabouts.Encoded | null;
}

/** The customer at an address as whoever a domain is for. */
export const registrantAt = (
  { company = "", email, name, phone = null }: Known,
  address: typeof Address.Encoded,
): typeof Registrant.Encoded => ({
  ...namesOf(name, address.country),
  organization: company,
  email,
  phone: phone ?? "",
  address,
});

const read = Schema.decodeOption(Registrant);

/** The customer as whoever their domains are for, if the account says all that a registry has to be told. */
export const ownRegistrant = ({ address = null, ...known }: Known): Option.Option<Registrant> =>
  address === null || address.lines === undefined ? Option.none() : read(registrantAt(known, address));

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
