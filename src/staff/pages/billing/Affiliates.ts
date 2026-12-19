/** Customers who bring others, with what they have earned. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListAffiliates extends UiHttpApi.QueryService<ListAffiliates>()("staff/ListAffiliates", {
  ...queries,
  group: "staffAffiliates",
  endpoint: "list",
}) {}

export const Affiliates = Html.component({
  name: "Affiliates",
  props: Schema.Struct({ route: StaffRoute.subset(["Affiliates"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { affiliates: { query: ListAffiliates, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { billing, titles } = texts;
      const own = billing.affiliates;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Affiliates },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Affiliates.href(),
              FilterText(h, { label: own.search, name: "search", value: search.search }),
            ),
            Loaded(h, words, h.queries.affiliates, (affiliates) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: affiliates.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: titles.Affiliate,
                      cell: ({ customer, id }) =>
                        h.a.attr("href", StaffRoute.Affiliate.href({ params: { id } })).children(customer.name),
                    },
                    { name: own.code, cell: ({ code }) => h.code(code) },
                    {
                      name: own.visitors,
                      isNumber: true,
                      needsName: true,
                      cell: ({ visitors }) => format.number(visitors),
                    },
                    {
                      name: own.maturing,
                      isNumber: true,
                      needsName: true,
                      cell: ({ maturing }) => format.money(maturing),
                    },
                    {
                      name: own.payable,
                      isNumber: true,
                      needsName: true,
                      cell: ({ payable }) => format.money(payable),
                    },
                    {
                      name: own.paidOut,
                      isNumber: true,
                      needsName: true,
                      cell: ({ paidOut }) => format.money(paidOut),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(affiliates), (more) =>
                  StaffRoute.Affiliates.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListAffiliates.layer));
