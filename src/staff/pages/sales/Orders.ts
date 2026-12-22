/** What customers have ordered. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { OrderStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Several } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LabelTag, ListLabels } from "./Labels.ts";
import { AcceptOrders, CancelOrders, RejectOrders, RemoveOrders } from "./ManyOrders.ts";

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
  queries: {
    orders: { query: ListOrders, args: ({ props: { route } }) => ({ query: route.search }) },
    labels: { query: ListLabels, args: () => ({}) },
  },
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
            Loaded(h, words, h.queries.labels, (labels) =>
              Filter(
                h,
                FilterText({ label: own.orders.search, name: "search", value: search.search }),
                FilterChoice({
                  label: own.state,
                  name: "status",
                  value: search.status,
                  options: Array.map(OrderStatus.literals, (value) => ({
                    value,
                    label: vocabulary.orderStatus[value],
                  })),
                }),
                Array.isReadonlyArrayNonEmpty(labels) &&
                  FilterChoice({
                    label: own.order.label,
                    name: "labelId",
                    value: search.labelId,
                    options: Array.map(labels, ({ id, name }) => ({ value: id, label: name })),
                  }),
              ),
            ),
            Selection(h, texts, [search.customerId], StaffRoute.Orders.href()),
            Loaded(h, words, h.queries.orders, (orders) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  texts,
                  {
                    rows: orders.entries,
                    name: ({ number }) => number,
                    actions:
                      (visit.may("orders.change") || visit.may("orders.delete") || visit.sees("Mailings")) &&
                      ((chosen) => {
                        const subject = Array.map(chosen, Struct.get("id"));
                        const { deeds, questions, removeHint, withdrawHint } = own.orders;
                        return [
                          AcceptOrders(h, { props: { subject, label: deeds.accept, look: "primary" } }),
                          visit.sees("Mailings") &&
                            LinkButton(h, {
                              label: own.several.write,
                              href: StaffRoute.Mailings.href({ search: { orders: subject } }),
                              color: "outlined",
                            }),
                          CancelOrders(h, {
                            props: {
                              subject,
                              label: deeds.cancelled,
                              doubt: { question: questions.cancelled, consequence: withdrawHint },
                            },
                          }),
                          RejectOrders(h, {
                            props: {
                              subject,
                              label: deeds.fraud,
                              look: "bad",
                              doubt: { question: questions.fraud, consequence: withdrawHint },
                            },
                          }),
                          RemoveOrders(h, {
                            props: {
                              subject,
                              label: deeds.remove,
                              look: "bad",
                              doubt: { question: questions.remove, consequence: removeHint },
                            },
                          }),
                        ];
                      }),
                  },
                  List(h, words, texts, {
                    label: titles.Orders,
                    rows: orders.entries,
                    name: ({ number }) => number,
                    href: ({ id }) => StaffRoute.Order.href({ params: { id } }),
                    first: { name: titles.Order },
                    columns: [
                      {
                        name: own.state,
                        isBeside: true,
                        cell: (row, { label, status }) =>
                          row.div.class("row").children(OrderBadge(row, words, status), LabelTag(row, label)),
                      },
                      { name: titles.Customer, cell: (row, { customer }) => CustomerLink(row, words, visit, customer) },
                      { name: own.orderedOn, cell: (row, { placedOn }) => Day(row, words, placedOn) },
                      {
                        name: titles.Invoice,
                        cell: (row, { invoice }) => (invoice === null ? null : InvoiceLink(row, words, visit, invoice)),
                      },
                      { name: document.total, isNumber: true, cell: (_, { total }) => words.format.money(total) },
                    ],
                  }),
                ),
                Pager(h, words, search.before, nextOf(orders), (more) =>
                  StaffRoute.Orders.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListOrders.layer, ListLabels.layer]));
