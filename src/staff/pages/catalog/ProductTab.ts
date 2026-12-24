/** The pages on which a product is changed. What is saved on them waits until somebody publishes it. */
import { Match, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ContentInputs } from "./ContentInputs.ts";
import { DeliveryInputs } from "./DeliveryInputs.ts";
import { drafted, DraftForm, type Marks, SaveProductDraft, UndoProductDraft, Waiting } from "./Drafts.ts";
import { frameLayers, frameQueries, ProductPage } from "./Frame.ts";
import { MatchInputs } from "./MatchInputs.ts";
import {
  GetCatalogChoices,
  GetProductGroup,
  GetProductMatches,
  ListCurrencies,
  ListOptionGroups,
  ListProducts,
} from "./Parts.ts";
import { PaymentInputs } from "./PaymentInputs.ts";
import { SetProductStock, StockForm, StockInputs } from "./Stock.ts";
import { Trials } from "./Trials.ts";
import { UsagePricing } from "./UsagePricing.ts";

const all = { args: () => ({}) };

export const ProductTab = Html.component({
  name: "ProductTab",
  props: Schema.Struct({
    route: StaffRoute.subset(["ProductContent", "ProductPrices", "ProductDelivery", "ProductMatch"]),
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
    /** The group in which it stands now, with what it has there. */
    group: {
      query: GetProductGroup,
      args: ({ props: { route }, queries: { product } }) =>
        route._tag === "ProductContent"
          ? pipe(
              AsyncResult.value(product),
              Option.flatMapNullishOr(({ place }) => place),
              Option.match({ onNone: () => undefined, onSome: ({ groupId: id }) => ({ params: { id } }) }),
            )
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { choices, currencies, optionGroups, products } = h.queries;
      const { route } = h.props;
      const { _tag: tab } = route;
      return ProductPage(h, h.reads, h.queries, tab, ({ draft, groups, product }) => {
        const { id, status } = product;
        const values = drafted(product, draft);
        const { delivery } = values;
        const marks: Marks<never> = (parts) => Waiting(h, words, texts, id, draft, parts);
        return Loaded(h, words, AsyncResult.all({ choices, currencies, optionGroups, products }), (known) =>
          h.div
            .key(`${id} ${tab}`)
            .class("stack stack-l")
            .children(
              tab === "ProductDelivery" &&
                StockForm(h, {
                  props: { subject: id, initial: { stock: product.stock } },
                  view: (form) => StockInputs(h, words, texts, form),
                }),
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
                      Match.when("ProductContent", () =>
                        ContentInputs(
                          h,
                          words,
                          texts,
                          form,
                          product,
                          { groups, group: Option.getOrNull(AsyncResult.value(h.queries.group)) },
                          marks,
                        ),
                      ),
                      Match.when("ProductPrices", () => PaymentInputs(h, words, texts, form, known.currencies, marks)),
                      Match.when("ProductDelivery", () => DeliveryInputs(h, words, texts, form, known.choices, marks)),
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
              route._tag === "ProductDelivery" &&
                delivery._tag === "Account" &&
                Trials(h, { props: { id, panel: delivery.plan.name, isTrying: route.search.do === "try" } }),
            ),
        );
      });
    },
  })
  .pipe(
    Component.provide([
      ...frameLayers,
      GetProductGroup.layer,
      GetProductMatches.layer,
      ListCurrencies.layer,
      ListProducts.layer,
      ListOptionGroups.layer,
      GetCatalogChoices.layer,
      SaveProductDraft.layer,
      UndoProductDraft.layer,
      SetProductStock.layer,
    ]),
  );
