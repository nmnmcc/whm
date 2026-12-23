/** The fields for the record of a domain, whether it is new or changes. */
import { Array, Option } from "effect";
import type { Html } from "effect/ui/html";

import { nameLanguages } from "#components/domain/NameLanguages";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { WayField } from "#components/PayMethods";
import { RegistrantFields } from "#components/Registrant";
import type { Wording } from "#components/Words";
import type { DomainEdit } from "#domain/Domains";
import { abilitiesIn, canHave } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { type HostName, isInternational } from "#domain/Text";
import { DomainExtra, DomainStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { registrarChoices } from "#localization/Cells";

type Written = Omit<typeof DomainEdit.Encoded, "nextDue"> & { readonly nextDue: string };

/** What the fields depend on besides the record. */
export interface Known {
  /** The name, as far as it is written: only one in other letters than a to z has a language. */
  readonly name: HostName | null;
  readonly currency: Currency;
  /** The currency of the registrar, if the registry wants more for this name. Its renewal is priced in that. */
  readonly premium: { readonly currency: string } | null;
}

export const DomainFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  record: Form.Cell<Written, Whole>,
  { currency, name, premium }: Known,
) => {
  const { vocabulary } = words.messages;
  const { domain: own, domains, ...sales } = texts.sales;
  const extras = Form.at(record, "agreedExtras");
  const renewal = Form.at(record, "premiumRenewal");
  const abilities = abilitiesIn(words.naming.modules, record.value.registrar);
  const extraField = (extra: DomainExtra) => {
    const others = Array.filter(extras.value, (held) => held.extra !== extra);
    return fields.optionalAmount(
      {
        path: `${extras.path}.${extra}`,
        value: Option.getOrNull(
          Option.map(
            Array.findFirst(extras.value, (held) => held.extra === extra),
            ({ agreed }) => agreed,
          ),
        ),
        set: (agreed) => extras.set(agreed === null ? others : [...others, { extra, agreed }]),
      },
      currency,
      { label: own.extraPrice(vocabulary.domainExtra[extra]), hint: own.extraPriceHint },
    );
  };
  return {
    what: [
      fields.select(Form.at(record, "status"), {
        label: sales.state,
        options: Array.map(DomainStatus.literals, (value) => ({ value, label: vocabulary.domainStatus[value] })),
      }),
      name !== null &&
        isInternational(name) &&
        fields.optionalSelect(Form.at(record, "language"), {
          label: own.language,
          hint: own.languageHint,
          none: own.noLanguage,
          options: nameLanguages(words),
        }),
    ],
    where: [
      fields.optionalSelect(Form.at(record, "registrar"), {
        label: domains.registrar,
        none: own.byHand,
        options: registrarChoices(words.naming),
      }),
    ],
    money: [
      premium === null && fields.integer(Form.at(record, "years"), { label: own.years }),
      fields.amount(Form.at(record, "agreed"), currency, { label: sales.price, hint: sales.agreedHint }),
      premium !== null &&
        fields.decimal(
          { ...renewal, value: renewal.value ?? noNumber },
          { label: own.premiumRenewal, hint: own.premiumHint, unit: premium.currency },
        ),
      // Only what the registrar offers, and what the domain has already.
      ...Array.map(
        Array.filter(
          DomainExtra.literals,
          (extra) => canHave(abilities, extra) || Array.some(extras.value, (held) => held.extra === extra),
        ),
        extraField,
      ),
      WayField(fields, words, Form.at(record, "gateway")),
    ],
    dates: [
      fields.optionalDay(Form.at(record, "expiresOn"), { label: domains.expiresOn }),
      fields.day(Form.at(record, "nextDue"), { label: sales.nextDue, hint: sales.nextDueHint }),
    ],
    registrant: fields.group(
      "registrant",
      { label: own.registrant },
      RegistrantFields(h, words, fields, Form.at(record, "registrant")),
    ),
    notes: fields.area(Form.at(record, "notes"), { label: sales.notes, hint: sales.notesHint }),
  };
};
