/** Who a domain is registered for, or looks after it, as registries want to be told of someone, and whom a form proposes. */
import type { Html } from "effect/ui/html";

import type { Address } from "#domain/Address";
import { namesOf, type Registrant } from "#domain/Registrant";
import type { CountryCode } from "#domain/Text";

import { AddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import * as Form from "./Form.ts";
import { dialled } from "./Phone.ts";
import { blankAddress } from "./Profile.ts";
import type { Wording } from "./Words.ts";

export const RegistrantFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  registrant: Form.Cell<typeof Registrant.Encoded, Whole>,
) => {
  const { person } = words.messages.registry;
  return h.div.class("stack").children(
    fields.text(Form.at(registrant, "givenName"), {
      label: person.givenName,
      hint: person.givenNameHint,
      autocomplete: "given-name",
    }),
    fields.text(Form.at(registrant, "familyName"), {
      label: person.familyName,
      autocomplete: "family-name",
    }),
    fields.text(Form.at(registrant, "organization"), { label: person.organization, autocomplete: "organization" }),
    fields.text(Form.at(registrant, "email"), { label: person.email, type: "email", autocomplete: "email" }),
    fields.text(Form.at(registrant, "phone"), {
      label: person.phone,
      ...dialled(words, registrant.value.phone, registrant.value.address),
      autocomplete: "tel",
    }),
    AddressFields(h, words, fields, Form.at(registrant, "address")),
  );
};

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
