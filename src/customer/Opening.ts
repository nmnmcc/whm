/** What is filled in for a new account, whether or not its owner has signed in here before. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { AddressFields, OptionalAddressFields } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { dialled } from "#components/Phone";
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

/** The same visit for an account with domains, of whose owner every registry wants to know how to reach them. */
export const reachableIn = (visit: CustomerVisit): CustomerVisit => ({
  ...visit,
  site: { ...visit.site, requiredFields: Array.union(visit.site.requiredFields, ["address", "phone"]) },
});

/**
 * The address that a form begins with. If there has to be one, its fields are there, with the country that the browser
 * tells. No other country is proposed, as people may not notice that it is wrong.
 */
export const beginningAddress = (
  { reading, site }: CustomerVisit,
  known: typeof Address.Encoded | null,
): typeof Address.Encoded | null => known ?? (demands(site, "address") ? blankAddress(reading.region) : null);

/** What such a form begins with, and the values of custom fields that the address of the page gives. */
export const beginningOf = (visit: CustomerVisit, given: ReadonlyArray<string>) => ({
  company: "",
  address: beginningAddress(visit, null),
  phone: null,
  taxId: "",
  language: visit.reading.language,
  timeZone: null,
  // Only what somebody ticks themselves is consent.
  marketing: false,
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
) =>
  address.value !== null && demands(visit.site, "address")
    ? AddressFields(h, words, fields, { ...address, value: address.value })
    : OptionalAddressFields(h, words, fields, address, {
        blank: blankAddress(visit.reading.region),
        label: profile.hasAddress,
      });

interface Cells<Whole> {
  readonly address: Cell<typeof Address.Encoded | null, Whole>;
  readonly company: Cell<string, Whole>;
  readonly phone: Cell<string | null, Whole>;
  readonly taxId: Cell<string, Whole>;
  /** Nothing where it is settled already, as it is for the prices of an order. */
  readonly currency: Cell<string, Whole> | null;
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
      isDemanded: demands(site, "company"),
    }),
    // It can be said later, unless it has to be there.
    demands(site, "phone") &&
      fields.optionalText(phone, {
        label: profile.phone,
        ...dialled(words, phone.value, address.value),
        autocomplete: "tel",
        isDemanded: true,
      }),
    fields.text(taxId, { label: profile.taxId, hint: profile.taxIdHint, isDemanded: demands(site, "taxId") }),
    ...QuestionFields(h, words, fields, questions, site.signUpFields),
    currency !== null &&
      site.currencies.length > 1 &&
      fields.select(currency, {
        label: register.currency,
        hint: register.currencyHint,
        options: currencies(words, site.currencies),
      }),
    site.consent.isAsked &&
      fields.checkbox(marketing, { label: words.translate(site.consent.text) || profile.marketing }),
  );
};
