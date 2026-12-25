/** The pages on which a product is changed. What is saved on them waits until somebody publishes it. */
import { Match, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  drafted,
  DraftForm,
  type Marks,
  PostponeProductPart,
  SaveProductDraft,
  UndoProductDraft,
  Waiting,
} from "./Drafts.ts";
import { frameLayers, frameQueries, ProductPage } from "./Frame.ts";
import { MatchInputs } from "./MatchInputs.ts";
import { GetCatalogChoices, GetProductMatches, ListCurrencies, ListOptionGroups, ListProducts } from "./Parts.ts";
import { PaymentInputs } from "./PaymentInputs.ts";
import { ProductCharges } from "./ProductCharges.ts";
import { ProductCommissions } from "./ProductCommissions.ts";
import { UsagePricing } from "./UsagePricing.ts";

const all = { args: () => ({}) };

export const ProductTab = Html.component({
  name: "ProductTab",
  props: Schema.Struct({
    route: StaffRoute.subset(["ProductPrices", "ProductMatch"]),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...frameQueries,
    currencies: { query: ListCurrencies, ...all },
    products: { query: ListProducts, ...all },
    optionGroups: { query: ListOptionGroups, ...all },
    choices: { query: GetCatalogChoices, ...all },
    matches: {
      query: GetProductMatches,
      args: ({ props: { route } }) => (route._tag === "ProductMatch" ? { params: { id: route.params.id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { choices, currencies, optionGroups, products } = h.queries;
      const { route } = h.props;
      const { _tag: tab } = route;
      return ProductPage(h, h.reads, h.queries, tab, ({ draft, groups, product }) => {
        const { id, status } = product;
        const values = drafted(product, draft);
        const marks: Marks<never> = (parts) => Waiting(h, words, texts, id, draft, parts);
        return Loaded(h, words, AsyncResult.all({ choices, currencies, optionGroups, products }), (known) =>
          h.div
            .key(`${id} ${tab}`)
            .class("stack stack-l")
            .children(
              DraftForm(h, {
                props: {
                  subject: { id, tab },
                  initial: values,
                  // Nobody but staff sees a draft, so that nothing of it waits.
                  ...(status === "draft" ? {} : { success: texts.catalog.products.waits }),
                },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.sheet(
                    ...Match.value(tab).pipe(
                      Match.when("ProductPrices", () =>
                        PaymentInputs(
                          h,
                          words,
                          texts,
                          form,
                          known.currencies,
                          marks,
                          route._tag === "ProductPrices" &&
                            values.payment._tag !== "Free" &&
                            ProductCharges(h, { props: { id, search: route.search } }),
                        ),
                      ),
                      Match.when("ProductMatch", () =>
                        MatchInputs(
                          h,
                          words,
                          texts,
                          form,
                          product,
                          { ...known, groups, matches: AsyncResult.value(h.queries.matches) },
                          marks,
                        ),
                      ),
                      Match.exhaustive,
                    ),
                    fields.save(),
                  );
                },
              }),
              tab === "ProductPrices" && UsagePricing(h, { props: { id } }),
              tab === "ProductPrices" && visit.site.affiliates && ProductCommissions(h, { props: { id } }),
            ),
        );
      });
    },
  })
  .pipe(
    Component.provide([
      ...frameLayers,
      GetProductMatches.layer,
      ListCurrencies.layer,
      ListProducts.layer,
      ListOptionGroups.layer,
      GetCatalogChoices.layer,
      SaveProductDraft.layer,
      UndoProductDraft.layer,
      PostponeProductPart.layer,
    ]),
  );
