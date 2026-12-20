import type { Html } from "effect/ui/html";

/** The fields for whom a domain is registered. */
import { AddressFields } from "#components/Address";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Registrant } from "#domain/Registrant";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const RegistrantFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { sales: { domain: own } }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  registrant: Form.Cell<typeof Registrant.Encoded, Whole>,
) =>
  h.fieldset
    .class("stack")
    .children(
      h.legend(own.registrant),
      fields.text(Form.at(registrant, "givenName"), { label: own.givenName }),
      fields.text(Form.at(registrant, "familyName"), { label: own.familyName, isExpected: true }),
      fields.text(Form.at(registrant, "organization"), { label: own.organization }),
      fields.text(Form.at(registrant, "email"), { label: own.email, type: "email" }),
      fields.text(Form.at(registrant, "phone"), { label: own.phone, type: "tel" }),
      AddressFields(h, words, fields, Form.at(registrant, "address")),
    );
