/** All that the customer has ordered: new products, renewals, and changes of what there was before. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterSpan, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { OrderPart } from "#domain/Orders";
import { contentsName } from "#localization/Ordered";
import { placesName, purchaseName } from "#localization/Purchases";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { OrderState } from "./OrderState.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("customer/ListOrders", {
  ...queries,
  group: "orders",
  endpoint: "list",
}) {}
class SumUpOrders extends UiHttpApi.QueryService<SumUpOrders>()("customer/SumUpOrders", {
  ...queries,
  group: "orders",
  endpoint: "summary",
}) {}

export const Orders = Html.component({
  name: "Orders",
  props: Schema.Struct({ route: CustomerRoute.subset(["Orders"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    orders: { query: ListOrders, args: ({ props }) => ({ query: props.route.search }) },
    summary: { query: SumUpOrders, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, document } = words.messages;
      const { orders: own } = texts;
      const { before, ...filter } = h.props.route.search;
      const mayPay = visit.session !== null && mayAccess(visit.session, "billing");
      const summary = Option.getOrNull(AsyncResult.value(h.queries.summary));
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(filter, ["part"])));
      const order = { label: texts.services.list.order, href: CustomerRoute.Store.href() };
      const view = (label: string, part?: OrderPart) => ({
        label,
        href: CustomerRoute.Orders.href({ search: part === undefined ? {} : { part } }),
        isCurrent: filter.part === part,
        ...(summary === null
          ? {}
          : { count: words.format.number(part === undefined ? summary.all : summary.parts[part]) }),
      });

      return Page(h, {
        props: { title: texts.titles.Orders, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                LinkButton(h, { ...order, icon: "add", look: "main" }),
                LinkButton(h, {
                  label: texts.products.export,
                  icon: "download",
                  href: addresses.orders.file({ query: filter }),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            Views(h, own.part, [
              view(own.all),
              view(own.parts.open, "open"),
              view(own.parts.done, "done"),
              view(own.parts.withdrawn, "withdrawn"),
            ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: own.product,
                name: "about",
                value: filter.about,
                options: Array.flatMap(summary?.products ?? [], (product) =>
                  product._tag === "Words" ? [] : [{ value: product.id, label: purchaseName(words, product) }],
                ),
              }),
              FilterSpan({
                label: document.day,
                from: { name: "from", value: filter.from },
                until: { name: "until", value: filter.until },
              }),
            ),
            Loaded(h, words, h.queries.orders, (found) =>
              Array.isReadonlyArrayEmpty(found.entries)
                ? Empty(h, isNarrowed ? { text: common.notFound } : { text: own.empty, add: order })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      { rows: found.entries, name: ({ number }) => number, actions: false },
                      List(h, words, {
                        label: texts.titles.Orders,
                        rows: found.entries,
                        name: ({ number }) => number,
                        href: ({ id }) => CustomerRoute.Order.href({ params: { id } }),
                        first: { name: own.order },
                        columns: [
                          { name: own.contents, cell: (_, { contents }) => contentsName(words, contents) },
                          { name: own.product, cell: (_, { about }) => placesName(words, about) },
                          { name: document.day, cell: (within, { placedOn }) => Day(within, words, placedOn) },
                          { name: own.part, cell: (within, entry) => OrderState(within, words, entry) },
                          {
                            name: own.invoice,
                            cell: (within, { invoice }) =>
                              invoice === null
                                ? null
                                : mayPay
                                  ? within.a
                                      .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                      .children(invoice.number)
                                  : invoice.number,
                          },
                          {
                            name: document.amount,
                            cell: (_, { total }) => words.format.money(total),
                            isNumber: true,
                          },
                        ],
                      }),
                    ),
                    Pager(h, words, before, nextOf(found), (more) =>
                      CustomerRoute.Orders.href({ search: { ...filter, ...more } }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListOrders.layer, SumUpOrders.layer]));
