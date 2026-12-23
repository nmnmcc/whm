/** What registrars ask for each extension, beside what it costs customers. Prices can be made from it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Order, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { type ExtensionCost, PriceAdoption, type RegistrarCosts, type Yearly } from "#domain/Costs";
import { abilitiesIn, RegistrarName } from "#domain/Modules";
import { moduleName } from "#localization/Cells";

import { commands, outside } from "../../Client.ts";
import { MarkupFields } from "../../MarkupFields.ts";
import { CostsShown, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { categoriesOf } from "./ExtensionForm.ts";
import { GetCatalogChoices } from "./Parts.ts";

class ListCosts extends UiHttpApi.QueryService<ListCosts>()("staff/ListCosts", {
  ...outside,
  group: "catalog",
  endpoint: "registrarCosts",
}) {}
class AdoptPrices extends UiHttpApi.CommandService<AdoptPrices>()("staff/AdoptPrices", {
  ...commands,
  group: "catalog",
  endpoint: "adoptPrices",
}) {}

const AdoptForm = Form.about("AdoptForm", RegistrarName, {
  input: PriceAdoption,
  command: AdoptPrices,
  args: (payload, registrar) => ({ params: { registrar }, payload }),
});

const kinds = ["register", "transfer", "renew", "redemption"] as const satisfies ReadonlyArray<keyof Yearly>;

/** Whether something costs the operator more than it brings. */
const isLoss = ({ costs, offer }: ExtensionCost, kind: keyof Yearly): boolean => {
  const price = offer?.prices[kind] ?? null;
  const cost = costs[kind];
  return price !== null && cost !== null && price < cost;
};

const shows: Readonly<Record<typeof CostsShown.Type, (entry: ExtensionCost) => boolean>> = {
  losses: (entry) => Array.some(kinds, (kind) => isLoss(entry, kind)),
  fresh: ({ offer }) => offer === null,
  onSale: ({ offer }) => offer !== null,
};

export const ExtensionCosts = Html.component({
  name: "ExtensionCosts",
  props: Schema.Struct({ route: StaffRoute.subset(["ExtensionCosts"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    choices: { query: GetCatalogChoices, args: () => ({}) },
    costs: {
      query: ListCosts,
      args: ({ props }) => {
        const { registrar } = props.route.search;
        return registrar === undefined ? undefined : { params: { registrar } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { extensions: own } = texts.catalog;
      const { costs: ask } = own;
      const { registrar, show } = h.props.route.search;

      const Costs = (
        name: RegistrarName,
        choices: CatalogChoices,
        { currency, extensions, withoutRate }: RegistrarCosts,
      ) => {
        const label = moduleName(name, words.naming);
        const rows = pipe(
          extensions,
          Array.filter((entry) => show === undefined || shows[show](entry)),
          Array.sortBy(Order.mapInput(Order.String, ({ extension }: ExtensionCost) => extension)),
        );
        const shown = Array.map(rows, ({ extension }) => extension);
        const categories = categoriesOf(words, choices);
        return h.div.class("stack").children(
          h.p.children(ask.about(label, currency.code)),
          withoutRate.length > 0 &&
            h.p.class("notice notice-warn").children(ask.withoutRate(label, format.list(withoutRate))),
          AdoptForm(h, {
            props: {
              subject: name,
              success: ask.done,
              initial: {
                extensions: [],
                markup: { _tag: "Share", rate: 20_000 },
                ending: null,
                years: 10,
                redemption: true,
                authCodeRequired: true,
                categories: [],
              },
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const chosen = fields.cell("extensions");
              return fields.sections(
                Table(h, words, {
                  rows,
                  key: ({ extension }) => extension,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.extension,
                      cell: ({ extension }) =>
                        fields.checkbox(
                          {
                            path: `extensions.${extension}`,
                            value: Array.contains(chosen.value, extension),
                            set: (isChosen) =>
                              chosen.set(
                                isChosen
                                  ? [...chosen.value, extension]
                                  : Array.filter(chosen.value, (other) => other !== extension),
                              ),
                          },
                          { label: format.host(extension) },
                        ),
                    },
                    {
                      name: ask.now,
                      needsName: true,
                      cell: ({ offer }) =>
                        offer === null
                          ? null
                          : offer.registrar === null
                            ? own.noRegistrar
                            : moduleName(offer.registrar, words.naming),
                    },
                    ...Array.map(kinds, (kind) => ({
                      name: kind === "redemption" ? ask.redemption : own[kind],
                      isNumber: true,
                      needsName: true,
                      cell: (entry: ExtensionCost) => {
                        const price = entry.offer?.prices[kind] ?? null;
                        const cost = entry.costs[kind];
                        return h.div(
                          price !== null && h.div(format.money({ amount: price, currency })),
                          cost !== null &&
                            h.div.class("faint small").children(ask.cost(format.money({ amount: cost, currency }))),
                          isLoss(entry, kind) && Badge(h, "bad", ask.loss),
                        );
                      },
                    })),
                  ],
                }),
                h.div.class("form").children(
                  shown.length > 0 &&
                    fields.checkbox(
                      {
                        path: "extensions.all",
                        value: Array.every(shown, (extension) => Array.contains(chosen.value, extension)),
                        set: (all) =>
                          chosen.set(all ? Array.union(chosen.value, shown) : Array.difference(chosen.value, shown)),
                      },
                      { label: ask.all },
                    ),
                  ...MarkupFields(fields, texts, fields.cell("markup"), currency),
                  fields.optionalInteger(fields.cell("ending"), { label: ask.ending, hint: ask.endingHint }),
                  fields.integer(fields.cell("years"), { label: ask.years }),
                  fields.checkbox(fields.cell("redemption"), {
                    label: ask.withRedemption,
                    hint: ask.withRedemptionHint,
                  }),
                  h.h2(ask.fresher),
                  fields.checkbox(fields.cell("authCodeRequired"), {
                    label: own.authCodeRequired,
                    hint: own.authCodeHint,
                  }),
                  categories.length > 0 &&
                    fields.checks(fields.cell("categories"), { label: own.categories, options: categories }),
                  h.p.class("notice").children(ask.hint(label)),
                  fields.submit(ask.send),
                ),
              );
            },
          }),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ExtensionCosts },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(h.a.attr("href", StaffRoute.Extensions.href()).children(texts.titles.Extensions)),
            Loaded(h, words, h.queries.choices, (choices) => {
              const telling = Array.filter(choices.registrars, (name) =>
                Array.contains(abilitiesIn(words.naming.modules, name) ?? [], "prices"),
              );
              return Array.isReadonlyArrayEmpty(telling)
                ? h.p.class("notice").children(ask.none)
                : h.div.class("stack").children(
                    h.div.class("row").children(
                      ...Array.map(telling, (name) =>
                        LinkButton(h, {
                          label: moduleName(name, words.naming),
                          color: name === registrar ? "tonal" : "outlined",
                          href: StaffRoute.ExtensionCosts.href({ search: { registrar: name } }),
                        })
                          .key(name)
                          .attr("aria-current", name === registrar ? "page" : undefined),
                      ),
                    ),
                    registrar !== undefined &&
                      Filter(
                        h,
                        FilterChoice({
                          label: ask.show,
                          name: "show",
                          value: show,
                          options: Array.map(CostsShown.literals, (value) => ({ value, label: ask[value] })),
                        }),
                      ),
                    registrar !== undefined &&
                      Loaded(h, words, h.queries.costs, (costs) => Costs(registrar, choices, costs)),
                  );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetCatalogChoices.layer, ListCosts.layer, AdoptPrices.layer]));
