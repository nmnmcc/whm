/** What staff want to be paid for that is no service, of all customers or of one. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { BillableState } from "#domain/Billables";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "./BillableFields.ts";

class ListBillables extends UiHttpApi.QueryService<ListBillables>()("staff/ListBillables", {
  ...queries,
  group: "staffBilling",
  endpoint: "billables",
}) {}

export const Billables = Html.component({
  name: "Billables",
  props: Schema.Struct({ route: StaffRoute.subset(["Billables"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { billables: { query: ListBillables, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billing, sales, titles } = texts;
      const own = billing.billables;
      const { search } = h.props.route;
      const { customerId } = search;
      return Page(h, {
        props: { title: titles.Billables },
        view: (page) =>
          h.section.class("stack").children(
            h.div.class("row-apart").children(
              page.title(h.h1),
              customerId !== undefined &&
                h.a
                  .class("button button-primary")
                  .attr("href", StaffRoute.NewBillable.href({ params: { id: customerId } }))
                  .children(titles.NewBillable),
            ),
            h.p(own.hint),
            Filter(
              h,
              words,
              StaffRoute.Billables.href(),
              FilterText(h, { label: words.messages.document.description, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: sales.state,
                name: "state",
                value: search.state,
                options: Array.map(BillableState.literals, (value) => ({ value, label: own.states[value] })),
              }),
              FilterKept(h, "customerId", customerId),
            ),
            Selection(h, texts, [customerId], StaffRoute.Billables.href()),
            Loaded(h, words, h.queries.billables, (billables) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: billables.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: titles.Billable,
                      cell: ({ description, id }) =>
                        h.a.attr("href", StaffRoute.Billable.href({ params: { id } })).children(description),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    { name: own.plan, needsName: true, cell: ({ plan }) => planText({ texts, words }, plan) },
                    { name: own.cost, isNumber: true, cell: ({ cost }) => words.format.money(cost) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(billables), (more) =>
                  StaffRoute.Billables.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListBillables.layer));
