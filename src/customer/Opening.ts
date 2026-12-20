/** What is filled in for a new account, whether or not its owner has signed in here before. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { currencies } from "#components/Profile";
import type { Wording } from "#components/Words";
import type { Address } from "#domain/Address";
import type { CustomerVisit, SiteView } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** Whoever has looked at prices in a currency most likely wants to pay in it. */
export const likelyCurrency = ({ reading, site }: CustomerVisit): string =>
  pipe(
    Array.findFirst(site.currencies, ({ code }) => code === reading.currency),
    Option.orElse(() => Array.head(site.currencies)),
    Option.match({ onNone: () => "", onSome: ({ code }) => code }),
  );

interface Cells<Whole> {
  readonly address: Cell<typeof Address.Encoded, Whole>;
  readonly company: Cell<string, Whole>;
  readonly taxId: Cell<string, Whole>;
  readonly currency: Cell<string, Whole>;
  readonly marketing: Cell<boolean, Whole>;
}

export const AccountFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { account: { profile }, entrance: { register } }: CustomerTexts,
  site: SiteView,
  fields: Fields<M, Whole>,
  { address, company, currency, marketing, taxId }: Cells<Whole>,
) => {
  return h.div.class("stack").children(
    AddressFields(h, words, fields, address),
    fields.text(company, { label: profile.company, autocomplete: "organization" }),
    fields.text(taxId, { label: profile.taxId, hint: profile.taxIdHint }),
    site.currencies.length > 1 &&
      fields.select(currency, {
        label: register.currency,
        hint: register.currencyHint,
        options: currencies(words, site.currencies),
      }),
    fields.checkbox(marketing, { label: profile.marketing }),
  );
};
