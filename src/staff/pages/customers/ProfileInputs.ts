/** The fields for what is written down about a customer, whether the account is new or changes. */
import type { Html } from "effect/ui/html";

import { OptionalAddressFields } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { dialled } from "#components/Phone";
import { blankAddress, currencies, languages, ZoneField } from "#components/Profile";
import { NewCustomer } from "#domain/Accounts";
import { type AskedField, withQuestions } from "#domain/CustomFields";
import { reachable } from "#domain/Phone";
import type { Reading, SiteView } from "#domain/Site";

import type { Reads as Shared } from "./Frame.ts";

interface Reads extends Shared {
  readonly visit: Shared["visit"] & { readonly site: SiteView; readonly reading: Reading };
}

/** What staff write down about a customer, with the custom fields in place of the answers that are sent. */
export const StaffProfile = reachable(withQuestions(NewCustomer.to.fields));

export const ProfileInputs = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  fields: Fields.Fields<M, Whole>,
  /** The part of the form that holds all this. */
  profile: Form.Cell<typeof StaffProfile.Encoded, Whole>,
  /** The custom fields of customers. */
  asked: ReadonlyArray<AskedField>,
) => {
  const own = texts.customers.fields;
  return h.div.class("stack").children(
    fields.text(Form.at(profile, "name"), { label: own.name }),
    fields.text(Form.at(profile, "company"), { label: own.company }),
    fields.text(Form.at(profile, "email"), { label: words.messages.entrance.signIn.email, type: "email" }),
    fields.optionalText(Form.at(profile, "phone"), {
      label: own.phone,
      ...dialled(words, profile.value.phone, profile.value.address),
    }),
    OptionalAddressFields(h, words, fields, Form.at(profile, "address"), {
      blank: blankAddress(visit.reading.region),
      label: own.hasAddress,
    }),
    fields.text(Form.at(profile, "taxId"), { label: own.taxId, hint: own.taxIdHint }),
    fields.select(Form.at(profile, "language"), {
      label: own.language,
      hint: own.languageHint,
      options: languages,
    }),
    ZoneField(h, words, fields, Form.at(profile, "timeZone"), { label: own.timeZone, none: own.timeZoneNone }),
    fields.select(Form.at(profile, "currency"), {
      label: own.currency,
      hint: own.currencyHint,
      options: currencies(words, visit.site.currencies),
    }),
    fields.checkbox(Form.at(profile, "marketing"), { label: own.marketing, hint: own.marketingHint }),
    ...QuestionFields(h, words, fields, Form.at(profile, "questions"), asked),
  );
};
