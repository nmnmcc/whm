/** Who a domain is registered for, or looks after it, as registries want to be told of someone. */
import type { Html } from "effect/ui/html";

import type { Registrant } from "#domain/Registrant";

import { AddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import * as Form from "./Form.ts";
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
      isExpected: true,
    }),
    fields.text(Form.at(registrant, "organization"), { label: person.organization, autocomplete: "organization" }),
    fields.text(Form.at(registrant, "email"), { label: person.email, type: "email", autocomplete: "email" }),
    fields.text(Form.at(registrant, "phone"), {
      label: person.phone,
      hint: person.phoneHint,
      type: "tel",
      autocomplete: "tel",
    }),
    AddressFields(h, words, fields, Form.at(registrant, "address")),
  );
};
