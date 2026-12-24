/** The tickets of the account, those that wait for its customer first, with a search over all that was said in them. */
import { Array, Number, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { serviceChoice } from "#components/ServiceChoices";
import { Several } from "#components/Several";
import { Moment, Pager } from "#components/Show";
import { OwnTicketBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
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
class SumUpTickets extends UiHttpApi.QueryService<SumUpTickets>()("customer/SumUpTickets", {
  ...queries,
  group: "tickets",
  endpoint: "summary",
}) {}

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: CustomerRoute.subset(["Tickets"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    tickets: { query: ListTickets, args: ({ props }) => ({ query: props.route.search }) },
    summary: {
      query: SumUpTickets,
      args: ({ props }) => ({ query: Struct.omit(props.route.search, ["before", "turn"]) }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { tickets: own } = texts.support;
      const { before, ...kept } = h.props.route.search;
      const { turn, ...sought } = kept;
      const title = texts.titles.Tickets;
      const summary = AsyncResult.value(h.queries.summary);
      const write = { label: texts.titles.NewTicket, href: CustomerRoute.NewTicket.href() };
      const view = (label: string, to: TicketTurn | undefined, count: number | null) => ({
        label,
        count: count === null ? undefined : format.number(count),
        isCurrent: to === turn,
        href: CustomerRoute.Tickets.href({ search: to === undefined ? sought : { ...sought, turn: to } }),
      });
      const counts = Option.getOrNull(Option.map(summary, Struct.get("counts")));
      const all =
        counts === null
          ? null
          : pipe(
              TicketTurn.literals,
              Array.map((each) => counts[each]),
              Number.sumAll,
            );
      const choices = Option.getOrElse(summary, () => ({ departments: [], services: [], years: [] }));

      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), write),
            Views(h, own.state, [
              view(common.any, undefined, all),
              ...Array.map(TicketTurn.literals, (each) =>
                view(vocabulary.ticketTurn[each], each, counts === null ? null : counts[each]),
              ),
            ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: sought.search }),
              FilterChoice({
                label: own.department,
                name: "department",
                value: sought.department,
                options: Array.map(choices.departments, ({ id, name }) => ({ value: id, label: translate(name) })),
              }),
              FilterChoice({
                label: texts.support.question.service,
                name: "service",
                value: sought.service,
                options: Array.map(choices.services, (service) => serviceChoice(words, service)),
              }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: sought.year,
                options: Array.map(choices.years, (value) => ({ value, label: value })),
              }),
            ),
            Loaded(h, words, h.queries.tickets, (tickets) => {
              const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(kept));
              return h.div.class("stack").children(
                Several(
                  h,
                  words,
                  { rows: tickets.entries, name: ({ subject }) => subject, actions: false },
                  List(h, words, {
                    label: title,
                    rows: tickets.entries,
                    empty: isNarrowed ? common.notFound : own.empty,
                    add: isNarrowed ? null : write,
                    name: ({ subject }) => subject,
                    href: ({ number }) => CustomerRoute.Ticket.href({ params: { number } }),
                    first: { name: own.subject },
                    columns: [
                      { name: own.number, cell: (_, { number }) => number },
                      {
                        name: texts.support.question.service,
                        cell: (_, { service }) => (service === null ? null : serviceChoice(words, service).label),
                      },
                      { name: own.department, cell: (_, { department }) => translate(department) },
                      {
                        name: own.state,
                        isBeside: true,
                        cell: (within, { status }) => OwnTicketBadge(within, words, status),
                      },
                      {
                        name: own.lastReply,
                        cell: (within, { lastReplyAt }) => Moment(within, words, lastReplyAt),
                      },
                      {
                        name: own.rating,
                        cell: (_, { rating }) => (rating === null ? null : vocabulary.rating[rating]),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(tickets), (more) =>
                  CustomerRoute.Tickets.href({ search: { ...kept, ...more } }),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, SumUpTickets.layer]));
