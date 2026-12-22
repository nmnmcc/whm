/** What customers have ordered. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { told } from "#components/Submission";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { OrderStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { ChooseAll, choices, Refusals } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LabelTag, ListLabels } from "./Labels.ts";
import { AcceptOrders, Handling, ManyForm, manyLayer, nothingChosen } from "./ManyOrders.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("staff/ListOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
}) {}

const Message = UiSchema.TaggedEnum({ Handled: { refused: AcceptOrders.success } });

export const Orders = Html.component({
  name: "Orders",
  props: Schema.Struct({ route: StaffRoute.subset(["Orders"]) }),
  model: Schema.Struct({ refused: AcceptOrders.success }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    orders: { query: ListOrders, args: ({ props: { route } }) => ({ query: route.search }) },
    labels: { query: ListLabels, args: () => ({}) },
  },
})
  .make({
    init: () => ({ refused: [] }),
    update: {
      // What was not done stays in the page.
      Handled: ($, { refused }) => {
        const next = $.set({ refused });
        return Array.isReadonlyArrayEmpty(refused)
          ? next.send(ToastProvider, told($.reads.texts.sales.several.done))
          : next;
      },
    },
    view: (h, { refused }) => {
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
                ManyForm(h, {
                  props: {
                    subject: Array.map(orders.entries, ({ id }) => id),
                    initial: nothingChosen,
                    success: null,
                  },
                  onEmit: { Sent: ({ result }) => Message.Handled({ refused: result }) },
                  view: (form) => {
                    const chosen = Array.filter(Array.map(orders.entries, Struct.get("id")), (id) =>
                      Array.contains(form.whole.value.orders, id),
                    );
                    return form.root(h.form.class("stack")).children(
                      orders.entries.length > 1 &&
                        ChooseAll(
                          h,
                          texts,
                          form,
                          Form.at(form.whole, "orders"),
                          Array.map(orders.entries, ({ id }) => id),
                        ),
                      Table(h, words, {
                        rows: orders.entries,
                        key: ({ id }) => id,
                        columns: [
                          ...choices(
                            h,
                            form,
                            Form.at(form.whole, "orders"),
                            ({ number }: (typeof orders.entries)[number]) => own.orders.choose(number),
                          ),
                          {
                            name: titles.Order,
                            cell: ({ id, number }) =>
                              h.a.attr("href", StaffRoute.Order.href({ params: { id } })).children(number),
                          },
                          {
                            name: own.state,
                            cell: ({ label, status }) =>
                              h.div.class("row").children(OrderBadge(h, words, status), LabelTag(h, label)),
                          },
                          { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                          { name: own.orderedOn, cell: ({ placedOn }) => Day(h, words, placedOn) },
                          {
                            name: titles.Invoice,
                            cell: ({ invoice }) => (invoice === null ? null : InvoiceLink(h, words, visit, invoice)),
                          },
                          { name: document.total, isNumber: true, cell: ({ total }) => words.format.money(total) },
                        ],
                      }),
                      Array.isReadonlyArrayNonEmpty(orders.entries) && Handling(h, words, texts, form),
                      visit.sees("Mailings") &&
                        Array.isReadonlyArrayNonEmpty(chosen) &&
                        LinkButton(h, {
                          label: own.several.write,
                          href: StaffRoute.Mailings.href({ search: { orders: chosen } }),
                          color: "outlined",
                        }),
                      // What was refused was left as it was, so it is still in the list.
                      Refusals(
                        h,
                        words,
                        texts,
                        refused,
                        Array.map(orders.entries, ({ id, number }) => ({ id, name: number })),
                      ),
                    );
                  },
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
  .pipe(Component.provide([ListOrders.layer, ListLabels.layer, manyLayer]));
