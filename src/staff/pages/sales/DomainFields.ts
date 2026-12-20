/** The fields for the record of a domain, whether it is new or changes. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { DomainEdit } from "#domain/Domains";
import { RegistrarName } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { DomainStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { RegistrantFields } from "./RegistrantFields.ts";
import { WayField } from "./WayField.ts";

type Written = Omit<typeof DomainEdit.Encoded, "nextDue"> & { readonly nextDue: string };

export const DomainFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  record: Form.Cell<Written, Whole>,
  currency: Currency,
) => {
  const { vocabulary } = words.messages;
  const { domain: own, domains, ...sales } = texts.sales;
  return [
    fields.select(Form.at(record, "status"), {
      label: sales.state,
      options: Array.map(DomainStatus.literals, (value) => ({ value, label: vocabulary.domainStatus[value] })),
    }),
    fields.optionalSelect(Form.at(record, "registrar"), {
      label: domains.registrar,
      none: own.byHand,
      options: Array.map(RegistrarName.literals, (value) => ({ value, label: moduleName(value, words.messages) })),
    }),
    fields.optionalDay(Form.at(record, "expiresOn"), { label: domains.expiresOn }),
    fields.day(Form.at(record, "nextDue"), { label: sales.nextDue, hint: sales.nextDueHint }),
    fields.integer(Form.at(record, "years"), { label: own.years }),
    fields.amount(Form.at(record, "agreed"), currency, { label: sales.price, hint: sales.agreedHint }),
    WayField(words, texts, fields, Form.at(record, "gateway")),
    fields.checkbox(Form.at(record, "idProtection"), { label: own.idProtection }),
    fields.area(Form.at(record, "notes"), { label: sales.notes, hint: sales.notesHint }),
    RegistrantFields(h, words, texts, fields, Form.at(record, "registrant")),
  ];
};
