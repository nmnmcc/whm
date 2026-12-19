/** What customers have ordered. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { OrderStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("staff/ListOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
}) {}

export const Orders = Html.component({
  name: "Orders",
  props: Schema.Struct({ route: StaffRoute.subset(["Orders"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { orders: { query: ListOrders, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { sales: own, titles } = texts;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Orders },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Orders.href(),
              FilterText(h, { label: own.orders.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: own.state,
                name: "status",
                value: search.status,
                options: Array.map(OrderStatus.literals, (value) => ({ value, label: vocabulary.orderStatus[value] })),
              }),
              FilterKept(h, "customerId", search.customerId),
            ),
            Selection(h, texts, [search.customerId], StaffRoute.Orders.href()),
            Loaded(h, words, h.queries.orders, (orders) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: orders.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: titles.Order,
                      cell: ({ id, number }) =>
                        h.a.attr("href", StaffRoute.Order.href({ params: { id } })).children(number),
                    },
                    { name: own.state, cell: ({ status }) => OrderBadge(h, words, status) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    { name: own.orderedOn, cell: ({ placedOn }) => Day(h, words, placedOn) },
                    {
                      name: titles.Invoice,
                      cell: ({ invoice }) => (invoice === null ? null : InvoiceLink(h, words, visit, invoice)),
                    },
                    { name: document.total, isNumber: true, cell: ({ total }) => words.format.money(total) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(orders), (more) =>
                  StaffRoute.Orders.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListOrders.layer));
