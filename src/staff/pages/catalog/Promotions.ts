/** The codes for a discount: what each takes off, for what and how long, and what came of it. */
import { Array, HashMap, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Several } from "#components/Several";
import { Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { PromotionId } from "#domain/Ids";
import type { PromotionIncome } from "#domain/Promotions";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { taken } from "../../Taken.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProducts } from "./Parts.ts";
import { domainsOf, lastingOf, periodOf, PromotionState } from "./PromotionParts.ts";

class ListPromotions extends UiHttpApi.QueryService<ListPromotions>()("staff/ListPromotions", {
  ...queries,
  group: "catalog",
  endpoint: "promotions",
}) {}
class CountPromotions extends UiHttpApi.QueryService<CountPromotions>()("staff/CountPromotions", {
  ...queries,
  group: "catalog",
  endpoint: "promotionCounts",
}) {}
class ListIncomes extends UiHttpApi.QueryService<ListIncomes>()("staff/ListPromotionIncomes", {
  ...queries,
  group: "catalog",
  endpoint: "promotionIncomes",
}) {}

/** So many products are named. More of them are counted. */
const mostNames = 2;

export const Promotions = Html.component({
  name: "Promotions",
  props: Schema.Struct({ route: StaffRoute.subset(["Promotions"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    promotions: { query: ListPromotions, args: ({ props: { route } }) => ({ query: route.search }) },
    counts: {
      query: CountPromotions,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["before", "state"]) }),
    },
    incomes: {
      query: ListIncomes,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.may("reports.promotions") ? { query: route.search } : undefined,
    },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, titles } = texts;
      const { format, messages } = words;
      const own = catalog.promotions;
      const { search } = h.props.route;
      const add = { label: titles.NewPromotion, href: StaffRoute.NewPromotion.href() };
      const counts = Option.getOrUndefined(AsyncResult.value(h.queries.counts));
      const products = Option.getOrElse(AsyncResult.value(h.queries.products), Array.empty);
      const incomes = HashMap.fromIterable(
        Array.map(
          Option.getOrElse(AsyncResult.value(h.queries.incomes), Array.empty<PromotionIncome>),
          (one) => [one.id, one] as const,
        ),
      );
      const broughtBy = (id: PromotionId, figure: "income" | "off") =>
        Option.match(HashMap.get(incomes, id), { onNone: () => "–", onSome: (one) => format.money(one[figure]) });
      const isNarrowed = Struct.keys(Struct.omit(search, ["before", "state"])).length > 0;

      return Page(h, {
        props: { title: titles.Promotions },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Views(
              h,
              catalog.state,
              stateViews(words, {
                names: own.views,
                counts: counts ?? {},
                all: counts?.all,
                now: search.state,
                href: (state) =>
                  StaffRoute.Promotions.href({
                    search: { ...Struct.omit(search, ["before", "state"]), ...(state && { state }) },
                  }),
              }),
            ),
            Filter(
              h,
              FilterText({ label: own.code, name: "search", value: search.search }),
              FilterChoice({
                label: titles.Product,
                name: "product",
                value: search.product,
                options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
              }),
              FilterChoice({
                label: own.discount,
                name: "kind",
                value: search.kind,
                options: Array.map(Struct.keys(own.kinds), (kind) => ({ value: kind, label: own.kinds[kind] })),
              }),
            ),
            Loaded(h, words, h.queries.promotions, (promotions) =>
              h.div.class("stack").children(
                counts?.all === 0 && !isNarrowed
                  ? Empty(h, { text: messages.common.nothing, add })
                  : Several(
                      h,
                      words,
                      { rows: promotions.entries, name: ({ code }) => code, actions: false },
                      List(h, words, {
                        label: titles.Promotions,
                        rows: promotions.entries,
                        name: ({ code }) => code,
                        title: ({ code }) => code,
                        href: ({ id }) => StaffRoute.Promotion.href({ params: { id } }),
                        empty: messages.common.notFound,
                        first: { name: own.code },
                        columns: [
                          {
                            name: own.discount,
                            cell: (row, one) =>
                              row.div.children(
                                taken(words, catalog, visit.site.currencies, one.discount),
                                row.div.class("faint small").children(lastingOf(words, catalog, one)),
                              ),
                          },
                          {
                            name: own.appliesTo,
                            cell: (_, one) =>
                              one.domains !== null
                                ? domainsOf(words, catalog, one.domains)
                                : Array.isReadonlyArrayEmpty(one.products)
                                  ? own.allProducts
                                  : format.list([
                                      ...Array.map(Array.take(one.products, mostNames), words.translate),
                                      ...(one.products.length > mostNames
                                        ? [messages.common.moreEffects(format.number(one.products.length - mostNames))]
                                        : []),
                                    ]),
                          },
                          { name: own.period, cell: (_, one) => periodOf(words, catalog, one) },
                          {
                            name: own.uses,
                            isNumber: true,
                            cell: (_, { maxUses, uses }) =>
                              maxUses === null
                                ? format.number(uses)
                                : own.usesOf(format.number(uses), format.number(maxUses)),
                          },
                          ...(visit.may("reports.promotions")
                            ? [
                                {
                                  name: own.income,
                                  isNumber: true,
                                  cell: (_: unknown, { id }: { readonly id: PromotionId }) => broughtBy(id, "income"),
                                },
                                {
                                  name: own.given,
                                  isNumber: true,
                                  cell: (_: unknown, { id }: { readonly id: PromotionId }) => broughtBy(id, "off"),
                                },
                              ]
                            : []),
                          { name: catalog.state, cell: (row, { standing }) => PromotionState(row, catalog, standing) },
                        ],
                      }),
                    ),
                Pager(h, words, search.before, nextOf(promotions), (more) =>
                  StaffRoute.Promotions.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPromotions.layer, CountPromotions.layer, ListIncomes.layer, ListProducts.layer]));
