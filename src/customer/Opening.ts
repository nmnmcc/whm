/** What is filled in for a new account, whether or not its owner has signed in here before. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { AddressFields, OptionalAddressFields } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { blankAddress, currencies } from "#components/Profile";
import type { Wording } from "#components/Words";
import type { Address } from "#domain/Address";
import { givenTo, type Question } from "#domain/CustomFields";
import type { CustomerVisit, SiteView } from "#domain/Site";
import type { ProfileField } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** Whoever has looked at prices in a currency most likely wants to pay in it. */
const likelyCurrency = ({ reading, site }: CustomerVisit): string =>
  pipe(
    Array.findFirst(site.currencies, ({ code }) => code === reading.currency),
    Option.orElse(() => Array.head(site.currencies)),
    Option.match({ onNone: () => "", onSome: ({ code }) => code }),
  );

/** Whether the operator has to know something of every customer. */
export const demands = ({ requiredFields }: SiteView, field: ProfileField): boolean =>
  Array.contains(requiredFields, field);

const likelyAddress = ({ reading, site }: CustomerVisit) => blankAddress(reading.region ?? site.companyCountry);

/** What such a form begins with, and the values of custom fields that the address of the page gives. */
export const beginningOf = (visit: CustomerVisit, given: ReadonlyArray<string>) => ({
  company: "",
  address: demands(visit.site, "address") ? likelyAddress(visit) : null,
  phone: null,
  taxId: "",
  language: visit.reading.language,
  timeZone: null,
  marketing: visit.site.consent.box === "ticked",
  currency: likelyCurrency(visit),
  questions: givenTo(visit.site.signUpFields, given),
});

/** Where a customer is, whether they have to say it or may. */
export const OwnAddress = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { account: { profile } }: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  address: Cell<typeof Address.Encoded | null, Whole>,
) => {
  const blank = likelyAddress(visit);
  return demands(visit.site, "address")
    ? AddressFields(h, words, fields, { ...address, value: address.value ?? blank })
    : OptionalAddressFields(h, words, fields, address, { blank, label: profile.hasAddress });
};

interface Cells<Whole> {
  readonly address: Cell<typeof Address.Encoded | null, Whole>;
  readonly company: Cell<string, Whole>;
  readonly phone: Cell<string | null, Whole>;
  readonly taxId: Cell<string, Whole>;
  readonly currency: Cell<string, Whole>;
  readonly marketing: Cell<boolean, Whole>;
  readonly questions: Cell<ReadonlyArray<typeof Question.Encoded>, Whole>;
}

export const AccountFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  { address, company, currency, marketing, phone, questions, taxId }: Cells<Whole>,
) => {
  const {
    account: { profile },
    entrance: { register },
  } = texts;
  const { site } = visit;
  return h.div.class("stack").children(
    OwnAddress(h, words, texts, visit, fields, address),
    fields.text(company, {
      label: profile.company,
      autocomplete: "organization",
      isExpected: demands(site, "company"),
    }),
    // It can be said later, unless it has to be there.
    demands(site, "phone") &&
      fields.optionalText(phone, {
        label: profile.phone,
        hint: profile.phoneHint,
        type: "tel",
        autocomplete: "tel",
        isExpected: true,
      }),
    fields.text(taxId, { label: profile.taxId, hint: profile.taxIdHint, isExpected: demands(site, "taxId") }),
    ...QuestionFields(h, words, fields, questions, site.signUpFields),
    site.currencies.length > 1 &&
      fields.select(currency, {
        label: register.currency,
        hint: register.currencyHint,
        options: currencies(words, site.currencies),
      }),
    site.consent.box !== "absent" &&
      fields.checkbox(marketing, { label: words.translate(site.consent.text) || profile.marketing }),
  );
};
