/** The tickets of the account, those that wait for its customer first, with a search over all that was said in them. */
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { PatchAddress } from "#components/Searching";
import { Moment, Pager } from "#components/Show";
import { OwnTicketBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { TicketTurn } from "#domain/Support";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListTickets extends UiHttpApi.QueryService<ListTickets>()("customer/ListTickets", {
  ...queries,
  group: "tickets",
  endpoint: "list",
}) {}
class CountTickets extends UiHttpApi.QueryService<CountTickets>()("customer/CountTickets", {
  ...queries,
  group: "tickets",
  endpoint: "counts",
}) {}

const Message = UiSchema.TaggedEnum({
  /** Without one, all are shown. */
  Turned: { to: Schema.UndefinedOr(Schema.String) },
});

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: CustomerRoute.subset(["Tickets"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    tickets: { query: ListTickets, args: ({ props }) => ({ query: props.route.search }) },
    counts: {
      query: CountTickets,
      args: ({ props }) => {
        const { search } = props.route.search;
        return { query: search === undefined ? {} : { search } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Turned: ($, { to }) =>
        $.run(PatchAddress.make({ patch: { before: undefined, turn: to }, isStep: true }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { tickets: own } = texts.support;
      const { before, ...kept } = h.props.route.search;
      const { search, turn } = kept;
      const isNarrowed = search !== undefined || turn !== undefined;
      const write = { label: texts.titles.NewTicket, href: CustomerRoute.NewTicket.href() };

      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), write),
            Option.match(AsyncResult.value(h.queries.counts), {
              onNone: () => null,
              onSome: (counts) =>
                // Who has never written has nothing to look for.
                (isNarrowed || Array.some(TicketTurn.literals, (each) => counts[each] > 0)) &&
                h.div.class("stack stack-s").children(
                  Filter(h, FilterText({ label: own.search, name: "search", value: search })),
                  ChipSet(h, {
                    props: {
                      label: own.state,
                      chips: Array.map(TicketTurn.literals, (each) =>
                        ChipSetItem.Filter({
                          value: each,
                          label: own.turns[each](words.format.number(counts[each])),
                          selected: each === turn,
                        }),
                      ),
                    },
                    onEmit: (event) =>
                      event._tag === "Toggled"
                        ? Message.Turned({ to: event.value === turn ? undefined : event.value })
                        : undefined,
                  }),
                ),
            }),
            Loaded(h, words, h.queries.tickets, (tickets) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: tickets.entries,
                  key: ({ id }) => id,
                  empty: isNarrowed ? { text: own.none, add: null } : { text: own.empty, add: write },
                  columns: [
                    {
                      name: own.subject,
                      cell: ({ number, status, subject }) => {
                        const link = h.a
                          .attr("href", CustomerRoute.Ticket.href({ params: { number } }))
                          .children(subject);
                        return status.meaning === "resting" ? h.strong(link) : link;
                      },
                    },
                    { name: own.department, cell: ({ department }) => words.translate(department) },
                    { name: own.state, cell: ({ status }) => OwnTicketBadge(h, words, status) },
                    { name: own.lastReply, needsName: true, cell: ({ lastReplyAt }) => Moment(h, words, lastReplyAt) },
                  ],
                }),
                Pager(h, words, before, nextOf(tickets), (more) =>
                  CustomerRoute.Tickets.href({ search: { ...kept, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, CountTickets.layer, PatchAddress.layer]));
