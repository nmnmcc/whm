/** What staff want to be paid for that is no service, of all customers or of one. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { BillableState } from "#domain/Billables";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Several } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "./BillableFields.ts";
import { InvoiceBillables, QueueBillables } from "./ManyBillables.ts";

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
      const { before, ...filter } = search;
      const { customerId } = filter;
      const { common } = words.messages;
      return Page(h, {
        props: { title: titles.Billables },
        view: (page) =>
          h.section.class("stack").children(
            customerId === undefined
              ? page.title(h.h1)
              : Heading(h, page.title(h.h1), {
                  label: titles.NewBillable,
                  href: StaffRoute.NewBillable.href({ params: { id: customerId } }),
                }),
            h.p(own.hint),
            Filter(
              h,
              FilterText({ label: words.messages.document.description, name: "search", value: search.search }),
              FilterChoice({
                label: sales.state,
                name: "state",
                value: search.state,
                options: Array.map(BillableState.literals, (value) => ({ value, label: own.states[value] })),
              }),
            ),
            Selection(h, texts, [customerId], StaffRoute.Billables.href()),
            Loaded(h, words, h.queries.billables, (billables) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  texts,
                  {
                    rows: billables.entries,
                    name: ({ description }) => description,
                    actions:
                      visit.may("billing.change") &&
                      ((chosen) => {
                        const subject = Array.map(chosen, Struct.get("id"));
                        return [
                          InvoiceBillables(h, {
                            props: {
                              subject,
                              label: own.invoiceNow,
                              look: "primary",
                              doubt: {
                                question: own.invoiceQuestion(words.format.count(subject.length)),
                                consequence: own.invoiceConsequence,
                              },
                            },
                          }),
                          Array.every(chosen, ({ plan }) => plan?._tag === "Held" || plan?._tag === "On") &&
                            QueueBillables(h, { props: { subject, label: own.nextInvoice } }),
                        ];
                      }),
                  },
                  List(h, words, texts, {
                    label: titles.Billables,
                    rows: billables.entries,
                    name: ({ description }) => description,
                    href: ({ id }) => StaffRoute.Billable.href({ params: { id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? common.nothing : common.notFound,
                    first: { name: titles.Billable },
                    columns: [
                      { name: titles.Customer, cell: (row, { customer }) => CustomerLink(row, words, visit, customer) },
                      { name: own.plan, needsName: true, cell: (_, { plan }) => planText({ texts, words }, plan) },
                      {
                        name: own.cost,
                        isNumber: true,
                        isBeside: true,
                        cell: (_, { cost }) => words.format.money(cost),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(billables), (more) =>
                  StaffRoute.Billables.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListBillables.layer));
