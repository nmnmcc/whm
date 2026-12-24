/** What some typical customers will pay for a product, with the taxes and discounts of each. */
import { Array, Option, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Within } from "#components/Views";
import { Words } from "#components/Words";
import { Cycle } from "#domain/Cycle";
import { ProductId } from "#domain/Ids";
import { TypicalCustomer } from "#domain/ProductCharges";
import { CurrencyCode } from "#domain/Text";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetProductCharges extends UiHttpApi.QueryService<GetProductCharges>()("staff/GetProductCharges", {
  ...queries,
  group: "catalog",
  endpoint: "productCharges",
}) {}

export const ProductCharges = Html.component({
  name: "ProductCharges",
  props: Schema.Struct({
    id: ProductId,
    /** What is looked at; without them, the shortest cycle and the default currency. */
    search: Schema.Struct({ cycle: Schema.optionalKey(Cycle), currency: Schema.optionalKey(CurrencyCode) }),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    charges: {
      query: GetProductCharges,
      args: ({ props: { id, search } }) => ({
        params: { id },
        query: search.currency === undefined ? {} : { currency: search.currency },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { id, search } = h.props;
      const own = texts.catalog.charges;
      const at = (next: typeof search) =>
        StaffRoute.ProductPrices.href({ params: { id }, search: { ...search, ...next } });
      return Loaded(h, words, h.queries.charges, ({ currency, cycles }) => {
        const found = pipe(
          Array.findFirst(cycles, ({ cycle }) => cycle === search.cycle),
          Option.orElse(() => Array.head(cycles)),
        );
        // What has no price in the currency is not sold in it.
        const { charges, cycle: shown } = Option.getOrElse(found, () => ({ charges: [], cycle: null }));
        // They have no ID here, so that their place tells the rows apart.
        const rows = Array.map(charges, (charge, index) => ({ ...charge, index }));
        return Part(
          h,
          { title: own.title },
          cycles.length > 1 &&
            Within(
              h,
              texts.catalog.products.cycle,
              Array.map(cycles, ({ cycle }) => ({
                label: messages.vocabulary.cycle[cycle],
                isCurrent: cycle === shown,
                href: at({ cycle }),
              })),
            ),
          visit.site.currencies.length > 1 &&
            Within(
              h,
              texts.catalog.options.pricesIn,
              Array.map(visit.site.currencies, ({ code }) => ({
                label: code,
                isCurrent: code === currency.code,
                href: at({ currency: code }),
              })),
            ),
          shown === null
            ? h.p.class("faint").children(texts.catalog.products.notInCurrency)
            : Table(h, words, {
                rows,
                key: ({ index }) => `${index}`,
                empty: { add: null },
                columns: [
                  {
                    name: own.customer,
                    cell: ({ customer }) =>
                      TypicalCustomer.match(customer, {
                        Person: ({ country }) => own.person(country === null ? null : format.country(country)),
                        Company: ({ country }) => own.company(format.country(country)),
                        Member: ({ group }) => own.member(group),
                      }),
                  },
                  {
                    name: own.tax,
                    cell: ({ taxes }) =>
                      Array.isReadonlyArrayEmpty(taxes)
                        ? "–"
                        : format.list(
                            Array.map(taxes, ({ name, rate }) =>
                              rate === 0 ? words.translate(name) : `${words.translate(name)} ${format.rate(rate)}`,
                            ),
                          ),
                  },
                  {
                    name: own.discount,
                    isNumber: true,
                    cell: ({ discount }) => (discount === 0 ? "–" : format.rate(discount)),
                  },
                  { name: own.amount, isNumber: true, cell: ({ total }) => format.money({ amount: total, currency }) },
                ],
              }),
        );
      });
    },
  })
  .pipe(Component.provide(GetProductCharges.layer));
