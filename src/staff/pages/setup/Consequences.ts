/** What the rules of a form lead to, as they stand there at the moment. */
import { Array, Option, Schema, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { WrittenAddress } from "#components/Address";
import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { Currency } from "#domain/Money";
import type { SettingsForm } from "#domain/Settings";
import { charges, compute, isFree } from "#domain/Tax";
import { taxation } from "#domain/TaxRules";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Texts } from "../../Texts.ts";
import { ListTaxRules } from "./Parts.ts";

type Values = typeof SettingsForm.Encoded;

/** The name and the address of the company, as a document begins with them. */
export const Letterhead = <M>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  { companyAddress, companyName, companyTaxId }: Values,
) =>
  h.aside.class("card stack stays").children(
    h.h2(setup.settings.letterhead),
    h.div.class("stack").children(
      h.p(h.strong(companyName)),
      // What is not an address yet is not written.
      companyAddress !== null &&
        Option.match(Schema.decodeOption(Address)(companyAddress), {
          onNone: () => null,
          onSome: (address) => WrittenAddress(h, { props: { address } }),
        }),
      companyTaxId !== "" && h.p(companyTaxId),
    ),
  );

/** What somebody pays at home for something that costs a hundred, with the tax rules that there are. */
export const TaxExample = Html.component({
  name: "TaxExample",
  props: Schema.Struct({
    /** Where the company is. */
    home: Address.mapFields(Struct.pick(["area", "country"])),
    currency: Currency,
    taxCompound: Schema.Boolean,
    taxInclusive: Schema.Boolean,
    taxPerLine: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { rules: { query: ListTaxRules, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { example } = texts.setup.settings;
      const { currency, home, ...rules } = h.props;
      const place = words.format.country(home.country);
      const money = (amount: Amount) => words.format.money({ amount, currency });
      const price = Amount.make(100 * 10 ** currency.decimals);
      const lines = [{ amount: price, taxable: true }];
      return h.section.class("stack").children(
        h.h2(example.title),
        Loaded(h, words, h.queries.rules, (all) => {
          const policy = taxation(all, { ...rules, taxes: true, companyAddress: home }, {}).policyFor({
            address: null,
            taxExempt: false,
            taxId: "",
            confirmedTaxId: null,
          });
          return isFree(policy)
            ? h.p(example.untaxed(place))
            : h.div
                .class("stack")
                .children(
                  h.p(example.about(place)),
                  Facts(h, [
                    [example.line, money(price)],
                    ...Array.map(
                      charges(policy, lines, words.translate),
                      ({ amount, name, rate }) => [`${name} ${words.format.rate(rate)}`, money(amount)] as const,
                    ),
                    [example.total, h.strong(money(compute(policy, lines).total))],
                  ]),
                );
        }),
      );
    },
  })
  .pipe(Component.provide([ListTaxRules.layer]));
