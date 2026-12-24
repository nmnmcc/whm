/** Who wants which service to end. A service shows how that goes on, and lets staff stop it. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListCancelRequests extends UiHttpApi.QueryService<ListCancelRequests>()("staff/ListCancelRequests", {
  ...queries,
  group: "staffServices",
  endpoint: "cancelRequests",
}) {}

export const CancelRequests = Html.component({
  name: "CancelRequests",
  props: Schema.Struct({ route: StaffRoute.subset(["CancelRequests"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { requests: { query: ListCancelRequests, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { endCause } = words.messages.vocabulary;
      const { sales, titles } = texts;
      const own = sales.cancelRequests;

      return Page(h, {
        props: { title: titles.CancelRequests },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.requests, (requests) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: requests.entries,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: null },
                  columns: [
                    { name: titles.Service, cell: ({ service }) => ServiceLink(h, words, visit, service) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: own.requestedOn, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                    {
                      name: own.end,
                      cell: ({ endsOn }) => Day(h, words, endsOn),
                    },
                    {
                      name: sales.reason,
                      cell: ({ cause, reason }) =>
                        h.span
                          .class("stack")
                          .children(endCause[cause], reason !== "" && h.small.class("written").children(reason)),
                    },
                  ],
                }),
                Pager(h, words, h.props.route.search.before, nextOf(requests), (search) =>
                  StaffRoute.CancelRequests.href({ search }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListCancelRequests.layer));
