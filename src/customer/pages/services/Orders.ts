/** What the customer has ordered. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { InvoiceBadge, OrderBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { OrderStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("customer/ListOrders", {
  ...queries,
  group: "orders",
  endpoint: "list",
}) {}

/** Nobody is asked to look for what they were suspected of. */
const sought = Array.filter(OrderStatus.literals, (status) => status !== "fraud");

export const Orders = Html.component({
  name: "Orders",
  props: Schema.Struct({ route: CustomerRoute.subset(["Orders"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { orders: { query: ListOrders, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { list, orders: own } = texts.services;
      const { before, ...search } = h.props.route.search;
      const mayPay = visit.session !== null && mayAccess(visit.session, "billing");
      return Page(h, {
        props: { title: texts.titles.Orders },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              FilterChoice({
                label: list.status,
                name: "status",
                value: search.status,
                options: Array.map(sought, (value) => ({ value, label: vocabulary.orderStatus[value] })),
              }),
            ),
            Loaded(h, words, h.queries.orders, (orders) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: orders.entries,
                  key: ({ id }) => id,
                  empty:
                    search.status === undefined
                      ? { text: own.empty, add: { label: list.order, href: CustomerRoute.Store.href() } }
                      : { text: own.none, add: null },
                  columns: [
                    {
                      name: own.order,
                      cell: ({ id, number }) =>
                        h.a.attr("href", CustomerRoute.Order.href({ params: { id } })).children(number),
                    },
                    { name: list.status, cell: ({ status }) => OrderBadge(h, words, status) },
                    { name: document.day, cell: ({ placedOn }) => Day(h, words, placedOn) },
                    {
                      name: own.invoice,
                      cell: ({ invoice }) =>
                        invoice === null
                          ? null
                          : h.div
                              .class("row")
                              .children(
                                mayPay
                                  ? h.a
                                      .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                      .children(invoice.number)
                                  : invoice.number,
                                InvoiceBadge(h, words, invoice.status),
                              ),
                    },
                    { name: document.total, cell: ({ total }) => words.format.money(total), isNumber: true },
                  ],
                }),
                Pager(h, words, before, nextOf(orders), (more) =>
                  CustomerRoute.Orders.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListOrders.layer));
