/** The tickets of the account, those with the latest messages first. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { OwnTicketBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListTickets extends UiHttpApi.QueryService<ListTickets>()("customer/ListTickets", {
  ...queries,
  group: "tickets",
  endpoint: "list",
}) {}

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: CustomerRoute.subset(["Tickets"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { tickets: { query: ListTickets, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { tickets: own } = texts.support;
      const { before } = h.props.route.search;
      const write = { label: texts.titles.NewTicket, href: CustomerRoute.NewTicket.href() };
      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), write),
            Loaded(h, words, h.queries.tickets, (tickets) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: tickets.entries,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: write },
                  columns: [
                    {
                      name: own.subject,
                      cell: ({ number, subject }) =>
                        h.a.attr("href", CustomerRoute.Ticket.href({ params: { number } })).children(subject),
                    },
                    { name: own.department, cell: ({ department }) => words.translate(department) },
                    { name: own.state, cell: ({ status }) => OwnTicketBadge(h, words, status) },
                    { name: own.lastReply, needsName: true, cell: ({ lastReplyAt }) => Moment(h, words, lastReplyAt) },
                  ],
                }),
                Pager(h, words, before, nextOf(tickets), (search) => CustomerRoute.Tickets.href({ search })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListTickets.layer));
