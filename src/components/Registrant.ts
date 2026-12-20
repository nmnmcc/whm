/** Who a domain is probably registered for, as a form proposes it. */
import type { Address } from "#domain/Address";
import { namesOf, type Registrant } from "#domain/Registrant";
import type { CountryCode } from "#domain/Text";

import { blankAddress } from "./Profile.ts";

/** What is known of the customer, who is who most of them register a domain for. */
export interface Known {
  readonly name: string;
  readonly email: string;
  readonly company?: string;
  readonly phone?: string | null;
  readonly address?: typeof Address.Encoded | null;
}

/** The country is where they probably are, if their address does not say it. */
export const registrantOf = (
  { address = null, company = "", email, name, phone = null }: Known,
  country: CountryCode | null,
): typeof Registrant.Encoded => ({
  ...namesOf(name, address?.country ?? country ?? ""),
  organization: company,
  email,
  phone: phone ?? "",
  address: address ?? blankAddress(country),
});
