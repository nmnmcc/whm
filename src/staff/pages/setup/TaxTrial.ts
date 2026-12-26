/** What customers would pay for a product, each kind of them in some countries, by the tax rules as they are now. */
import { Array, Option, Order, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Amount } from "#domain/Amount";
import { ProductId } from "#domain/Ids";
import { Currency } from "#domain/Money";
import { PaidCycle } from "#domain/Prices";
import { charges, isFree } from "#domain/Tax";
import { taxation, TaxRuleView } from "#domain/TaxRules";
import { buyers, paid } from "#domain/TaxTrial";
import { CountryCode } from "#domain/Text";
import { countries } from "#localization/Names";

import { Texts } from "../../Texts.ts";
import { ListProducts } from "../catalog/Parts.ts";

/** So many other countries are shown until somebody chooses one. */
const others = 2;

/** What decides the taxes besides the rules. */
export const Calculation = Schema.Struct({
  taxes: Schema.Boolean,
  taxCompound: Schema.Boolean,
  taxInclusive: Schema.Boolean,
  taxPerLine: Schema.Boolean,
});

export const TaxTrial = Html.component({
  name: "TaxTrial",
  props: Schema.Struct({
    /** Where the operator is. */
    home: Schema.Struct({ country: CountryCode, area: Schema.String }),
    currency: Currency,
    calculation: Calculation,
    rules: Schema.Array(TaxRuleView),
    product: Schema.optionalKey(ProductId),
    country: Schema.optionalKey(CountryCode),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    products: { query: ListProducts, args: () => ({}) },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.taxRules;
      const { format, messages, translate } = words;
      const { calculation, country, currency, home, product, rules } = h.props;
      const money = (amount: Amount) => format.money({ amount, currency });

      return Loaded(
        h,
        words,
        AsyncResult.all({ places: h.queries.places, products: h.queries.products }),
        ({ places, products }) => {
          /** What has a price at all, with the one of its shortest cycle. */
          const priced = Array.getSomes(
            Array.map(products, ({ id, name, prices }) =>
              pipe(
                PaidCycle.literals,
                Array.findFirst((cycle) => Array.findFirst(prices, (each) => each.cycle === cycle)),
                Option.map(({ price }) => ({ id, name: translate(name), price })),
              ),
            ),
          );
          const nameOf = ({ name, price: amount }: (typeof priced)[number]) => `${name} · ${money(amount)}`;
          const [usual] = priced;
          const chosen = Option.orElse(
            Array.findFirst(priced, ({ id }) => id === product),
            () => Array.head(priced),
          );
          const price = Option.match(chosen, {
            // Without products it is told by something that costs a hundred.
            onNone: () => Amount.make(100 * 10 ** currency.decimals),
            onSome: (found) => found.price,
          });
          /** Those where most customers are. */
          const frequent = pipe(
            rules,
            Array.filter(({ area, level }) => area === null && level === 1),
            Array.sortBy(Order.mapInput(Order.flip(Order.Number), ({ customers }) => customers)),
            Array.map((rule) => Option.fromNullOr(rule.country)),
            Array.getSomes,
            Array.dedupe,
            Array.filter((other) => other !== home.country),
            Array.take(others),
          );
          const elsewhere =
            country === undefined ? frequent : Array.filter([country], (other) => other !== home.country);
          const taxes = taxation(rules, { ...calculation, companyAddress: home }, {});

          const tried = Array.map(buyers(home.country, [home.country, ...elsewhere]), (buyer) => ({
            ...buyer,
            ...paid(taxes, buyer.country === home.country ? { ...buyer, area: home.area } : buyer, price),
          }));

          return Part(
            h,
            { title: own.trial },
            Filter(
              h,
              usual !== undefined &&
                FilterChoice({
                  label: setup.currencies.product,
                  name: "product",
                  value: product,
                  none: nameOf(usual),
                  options: Array.map(Array.drop(priced, 1), (each) => ({ value: each.id, label: nameOf(each) })),
                }),
              FilterChoice({
                label: messages.common.country,
                name: "country",
                value: country,
                none: format.list(Array.map([home.country, ...frequent], (code) => format.country(code))),
                options: countries(format, places.countries),
              }),
            ),
            Table(h, words, {
              rows: tried,
              key: (row) => `${row.country} ${row.kind}`,
              empty: { add: null },
              columns: [
                { name: titles.Customer, cell: (row) => own.buyers[row.kind](format.country(row.country)) },
                {
                  name: own.rule,
                  cell: ({ policy, totals }) =>
                    policy.reverseCharge
                      ? messages.document.reverseCharge
                      : isFree(policy)
                        ? "–"
                        : format.list(
                            Array.map(
                              charges(policy, [{ amount: price, taxable: true }], translate, totals),
                              ({ name, rate }) => `${name} ${format.rate(rate)}`,
                            ),
                          ),
                },
                { name: own.net, isNumber: true, cell: ({ totals }) => money(totals.subtotal) },
                {
                  name: own.tax,
                  isNumber: true,
                  cell: ({ totals: { tax1, tax2 } }) => money(Amount.make(tax1 + tax2)),
                },
                { name: own.total, isNumber: true, cell: ({ totals }) => h.strong(money(totals.total)) },
              ],
            }),
          );
        },
      );
    },
  })
  .pipe(Component.provide([ListProducts.layer]));
