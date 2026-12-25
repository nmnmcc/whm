/** One promotion: what it takes off and to whom, when it was used, for what, and what that brought in. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Columns } from "#components/Chart";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { PromotionId } from "#domain/Ids";
import type { PromotionUse, PromotionView } from "#domain/Promotions";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { taken } from "../../Taken.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCatalogChoices, ListProducts } from "./Parts.ts";
import { GetPromotion } from "./PromotionForm.ts";
import { domainsOf, lastingOf, periodOf, PromotionState } from "./PromotionParts.ts";

class GetPromotionUse extends UiHttpApi.QueryService<GetPromotionUse>()("staff/GetPromotionUse", {
  ...queries,
  group: "catalog",
  endpoint: "promotionUse",
}) {}
class ListPromotedOrders extends UiHttpApi.QueryService<ListPromotedOrders>()("staff/ListPromotedOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
}) {}
class StopPromotion extends UiHttpApi.CommandService<StopPromotion>()("staff/StopPromotion", {
  ...commands,
  group: "catalog",
  endpoint: "stopPromotion",
}) {}
class RemovePromotion extends UiHttpApi.CommandService<RemovePromotion>()("staff/RemovePromotion", {
  ...commands,
  group: "catalog",
  endpoint: "removePromotion",
}) {}

const Menu = More.make("PromotionDeeds", PromotionId, {
  stop: More.doing({
    command: StopPromotion,
    args: (id) => ({ params: { id }, payload: { isStopped: true } }),
    needs: "catalog.change",
  }),
  resume: More.doing({
    command: StopPromotion,
    args: (id) => ({ params: { id }, payload: { isStopped: false } }),
    needs: "catalog.change",
  }),
  remove: More.doing({
    command: RemovePromotion,
    args: (id) => ({ params: { id } }),
    needs: "catalog.delete",
    backTo: () => StaffRoute.Promotions.href(),
  }),
});

/** As many of its orders are shown. The list of orders has them all. */
const latest = 5;

export const Promotion = Html.component({
  name: "Promotion",
  props: Schema.Struct({ route: StaffRoute.subset(["Promotion"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    promotion: { query: GetPromotion, args: ({ props: { route } }) => ({ params: route.params }) },
    products: { query: ListProducts, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
    use: {
      query: GetPromotionUse,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.may("reports.promotions") ? { params: route.params } : undefined,
    },
    orders: {
      query: ListPromotedOrders,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Orders") ? { query: { promotionId: route.params.id } } : undefined,
    },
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
      const { choices, orders, products, promotion: wanted, use } = h.queries;

      const Used = ({ income, off, sold, span: { parts, step } }: PromotionUse) => [
        Array.some(parts, ({ orders: count }) => count > 0) &&
          Part(
            h,
            { title: step === "day" ? own.byDay : own.byMonth },
            Columns(
              h,
              titles.Orders,
              Array.map(parts, ({ from, orders: count }) => ({
                label: step === "day" ? format.dayInShort(from) : format.monthInShort(from),
                value: count,
                written: format.number(count),
              })),
            ),
          ),
        Part(
          h,
          { title: own.items },
          Table(h, words, {
            rows: sold,
            key: ({ cycle, extension, product, years }) =>
              `${product === null ? "" : words.translate(product)} ${extension ?? ""} ${cycle ?? ""} ${years ?? ""}`,
            empty: { text: messages.common.none, add: null },
            columns: [
              {
                name: titles.Product,
                cell: ({ extension, product }) =>
                  product !== null ? words.translate(product) : extension === null ? "–" : format.host(extension),
              },
              {
                name: catalog.products.cycle,
                cell: ({ cycle, years }) =>
                  cycle !== null
                    ? messages.vocabulary.cycle[cycle]
                    : years === null
                      ? "–"
                      : catalog.extensions.years(format.count(years)),
              },
              { name: titles.Orders, isNumber: true, cell: ({ orders: count }) => format.number(count) },
              { name: own.given, isNumber: true, cell: (line) => format.money(line.off) },
              { name: own.income, isNumber: true, cell: (line) => format.money(line.income) },
            ],
            sums: Array.isReadonlyArrayNonEmpty(sold)
              ? [
                  { label: own.given, value: format.money(off), isTotal: false },
                  { label: own.income, value: format.money(income), isTotal: true },
                ]
              : [],
          }),
        ),
      ];

      const conditions = (promotion: PromotionView) => {
        const named = Array.filter(Option.getOrElse(AsyncResult.value(products), Array.empty), ({ id }) =>
          Array.contains(promotion.products, id),
        );
        const groups = Array.filter(
          Option.match(AsyncResult.value(choices), {
            onNone: () => [],
            onSome: ({ customerGroups }) => customerGroups,
          }),
          ({ id }) => Array.contains(promotion.groups, id),
        );
        const { yes } = messages.common;
        return Part(
          h,
          { title: own.limits },
          Facts(h, [
            [
              own.appliesTo,
              promotion.domains !== null
                ? domainsOf(words, catalog, promotion.domains)
                : Array.isReadonlyArrayEmpty(promotion.products)
                  ? own.allProducts
                  : format.list(Array.map(named, ({ name }) => words.translate(name))),
            ],
            [
              own.cycles,
              Array.isReadonlyArrayEmpty(promotion.cycles)
                ? null
                : format.list(Array.map(promotion.cycles, (cycle) => messages.vocabulary.cycle[cycle])),
            ],
            [
              titles.CustomerGroups,
              Array.isReadonlyArrayEmpty(groups) ? null : format.list(Array.map(groups, ({ name }) => name)),
            ],
            [own.oncePerCustomer, promotion.oncePerCustomer ? yes : null],
            [own.newCustomersOnly, promotion.newCustomersOnly ? yes : null],
            [own.presentCustomersOnly, promotion.presentCustomersOnly ? yes : null],
            [own.notes, promotion.notes === "" ? null : promotion.notes],
          ]),
        );
      };

      return LoadedPage(h, words, wanted, (promotion) => {
        const { code, id, maxUses, standing, uses } = promotion;
        const lasting = lastingOf(words, catalog, promotion);
        const found = Option.getOrNull(AsyncResult.value(use));
        const mayChange = visit.may("catalog.change");
        return Page(h, {
          props: { title: code },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: PromotionState(h, catalog, standing),
                actions: [
                  Menu(h, {
                    props: {
                      subject: id,
                      shown: 2,
                      entries: [
                        mayChange && {
                          label: messages.common.edit,
                          icon: "edit",
                          isMain: true,
                          href: StaffRoute.EditPromotion.href({ params: { id } }),
                        },
                        standing === "stopped"
                          ? { name: "resume", label: own.resume, icon: "renew" }
                          : standing === "running" || standing === "planned"
                            ? {
                                name: "stop",
                                label: own.end,
                                icon: "pause",
                                doubt: { question: own.endQuestion(code), consequence: own.endConsequence },
                              }
                            : false,
                        mayChange && {
                          label: catalog.products.duplicate,
                          icon: "copy",
                          href: StaffRoute.NewPromotion.href({ search: { from: id } }),
                        },
                        uses === 0 && {
                          name: "remove",
                          label: messages.common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: catalog.question(code), consequence: catalog.consequence },
                        },
                      ],
                    },
                  }),
                ],
                figures: Figures(h, [
                  [
                    own.discount,
                    h.div.children(
                      h.div(taken(words, catalog, visit.site.currencies, promotion.discount)),
                      lasting !== null && h.div.class("faint small").children(lasting),
                    ),
                  ],
                  [own.period, periodOf(words, catalog, promotion)],
                  [
                    own.uses,
                    maxUses === null ? format.number(uses) : own.usesOf(format.number(uses), format.number(maxUses)),
                  ],
                  [own.income, found && format.money(found.income)],
                  [own.given, found && format.money(found.off)],
                  [own.renewing, found === null || !promotion.recurring ? null : format.number(found.renewing)],
                ]),
                aside: [conditions(promotion)],
              },
              visit.may("reports.promotions") &&
                Loaded(h, words, use, (known) => h.div.class("stack stack-l").children(...Used(known))),
              visit.sees("Orders") &&
                uses > 0 &&
                Part(
                  h,
                  {
                    title: titles.Orders,
                    more: h.a
                      .attr("href", StaffRoute.Orders.href({ search: { promotionId: id } }))
                      .children(messages.common.all),
                  },
                  Loaded(h, words, orders, ({ entries }) =>
                    Table(h, words, {
                      rows: Array.take(entries, latest),
                      key: (order) => order.id,
                      empty: { text: messages.common.none, add: null },
                      columns: [
                        {
                          name: titles.Order,
                          cell: (order) =>
                            h.a
                              .attr("href", StaffRoute.Order.href({ params: { id: order.id } }))
                              .children(order.number),
                        },
                        { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                        { name: texts.sales.orderedOn, cell: ({ placedOn }) => format.day(placedOn) },
                        {
                          name: catalog.charges.amount,
                          isNumber: true,
                          cell: ({ total }) => format.money(total),
                        },
                      ],
                    }),
                  ),
                ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetPromotion.layer,
      ListProducts.layer,
      GetCatalogChoices.layer,
      GetPromotionUse.layer,
      ListPromotedOrders.layer,
      StopPromotion.layer,
      RemovePromotion.layer,
    ]),
  );
