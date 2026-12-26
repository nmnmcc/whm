/** How a product is ordered, set up and ended, beside what its package holds, where it can be set up, and how that was tried. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DeliveryInputs } from "./DeliveryInputs.ts";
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
import { GetCatalogChoices } from "./Parts.ts";
import { ListPackageServers, Placement, ReadPackages } from "./ServerPackages.ts";
import { SettingStock, StockLine } from "./Stock.ts";
import { ListTrials, Trying, TrialTable } from "./Trials.ts";

export const ProductDelivery = Html.component({
  name: "ProductDelivery",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductDelivery"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...frameQueries,
    choices: { query: GetCatalogChoices, args: () => ({}) },
    servers: { query: ListPackageServers, args: () => ({}) },
    trials: { query: ListTrials, args: ({ props: { route } }) => ({ params: { id: route.params.id } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { choices, servers, trials } = h.queries;
      const { params, search } = h.props.route;
      const own = texts.catalog;
      const here = StaffRoute.ProductDelivery.href({ params });
      return ProductPage(h, h.reads, h.queries, "ProductDelivery", ({ draft, product }) => {
        const { arrivesOn, id, status, stock } = product;
        const values = drafted(product, draft);
        const marks: Marks<never> = (parts) => Waiting(h, words, texts, id, draft, parts);
        return Loaded(h, words, AsyncResult.all({ choices, servers, trials }), (known) => {
          const tried = Part(
            h,
            {
              title: own.trials.title,
              more: Opening(h, {
                key: "try",
                props: {
                  label: own.trials.start,
                  href: StaffRoute.ProductDelivery.href({ params, search: { do: "try" } }),
                  look: "text",
                  needs: "catalog.change",
                },
              }),
            },
            TrialTable(h, words, texts, { id, trials: known.trials, isBrief: true }),
          );
          return h.div.key(id).children(
            DraftForm(h, {
              props: {
                subject: { id, tab: "ProductDelivery" },
                initial: values,
                // Nobody but staff sees a draft, so that nothing of it waits.
                ...(status === "draft" ? {} : { success: own.products.waits }),
              },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const { delivery } = form.whole.value;
                const panel =
                  delivery._tag === "Account"
                    ? Array.findFirst(known.choices.panels, ({ name }) => name === delivery.plan.name)
                    : Option.none();
                return fields.beside(
                  h.div
                    .class("form form-sheet form-pairs")
                    .children(
                      ...DeliveryInputs(
                        h,
                        words,
                        texts,
                        form,
                        known,
                        marks,
                        StockLine(h, words, texts, params, product),
                      ),
                      fields.save(),
                    ),
                  delivery._tag === "Account" &&
                    Option.isSome(panel) &&
                    h.div
                      .class("stack stack-l")
                      .children(...Placement(h, words, texts, panel.value, delivery, known.servers, visit), tried),
                );
              },
            }),
            SettingStock(h, { props: { id, supply: { stock, arrivesOn }, isOpen: search.do === "stock", back: here } }),
            values.delivery._tag === "Account" &&
              Trying(h, {
                props: {
                  id,
                  panel: values.delivery.plan.name,
                  domain: pipe(
                    Array.head(known.trials),
                    Option.match({ onNone: () => null, onSome: ({ domain }) => domain }),
                  ),
                  isOpen: search.do === "try",
                  back: here,
                },
              }),
          );
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ...frameLayers,
      GetCatalogChoices.layer,
      ListPackageServers.layer,
      ReadPackages.layer,
      ListTrials.layer,
      SaveProductDraft.layer,
      UndoProductDraft.layer,
      PostponeProductPart.layer,
    ]),
  );
