/** The tickets that staff work on, those with the latest messages first. The ones that wait for an answer are one step away. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Several } from "#components/Several";
import { Status, Moment, Pager } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { Requester, TicketFilter } from "#domain/Support";
import { statusName } from "#localization/Statuses";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { ticketsAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { choices, choicesLayer, colleaguesIn, departmentsIn, statusesIn } from "./Desk.ts";
import { TicketsActions } from "./Many.ts";

/** Customers write at any time, and colleagues answer. */
const refetchInterval = "30 seconds";

class ListTickets extends UiHttpApi.QueryService<ListTickets>()("staff/ListTickets", {
  ...queries,
  group: "staffTickets",
  endpoint: "list",
  refetchInterval,
}) {}
class CountStates extends UiHttpApi.QueryService<CountStates>()("staff/CountStates", {
  ...queries,
  group: "staffTickets",
  endpoint: "counts",
  refetchInterval,
}) {}

class ListTags extends UiHttpApi.QueryService<ListTags>()("staff/ListTags", {
  ...queries,
  group: "staffTickets",
  endpoint: "tags",
}) {}

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: StaffRoute.subset(["Tickets"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tickets: { query: ListTickets, args: ({ props: { route } }) => ({ query: ticketsAsked(route.search) }) },
    counts: { query: CountStates, args: () => ({}) },
    tags: { query: ListTags, args: () => ({}) },
    ...choices,
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { tickets: own } = texts.support;
      const filter = ticketsAsked(h.props.route.search);
      const { assigneeId, before, customerId, departmentId, search, status, tag } = filter;
      const kept = Struct.omit(filter, ["before", "status"]);
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(kept));
      const counts = Option.getOrElse(AsyncResult.value(h.queries.counts), Array.empty);
      const usual = Option.getOrElse(AsyncResult.value(h.queries.tags), Array.empty);
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), Array.empty);

      const countOf = (isCounted: (status: (typeof counts)[number]) => boolean): number =>
        Array.reduce(counts, 0, (sum, each) => (isCounted(each) ? sum + each.count : sum));
      const view = (value: TicketFilter["status"], label: string, count: number) => ({
        label,
        // The numbers are those of all tickets, and would be wrong beside a list that is narrowed down.
        count: count > 0 && !isNarrowed ? format.number(count) : undefined,
        isCurrent: value === status,
        href: StaffRoute.Tickets.href({ search: { ...kept, status: value ?? "any" } }),
      });
      const Asking = <M>(row: Html.H<M>, asking: Requester) =>
        asking._tag === "Guest"
          ? row.div(asking.name, row.div.class("faint small").children(asking.email))
          : row.div(
              CustomerLink(row, words, visit, asking),
              asking.contact !== null && row.div.class("faint small").children(asking.contact.name),
            );

      const parts = [
        FilterText({ label: messages.common.search, name: "search", value: search }),
        FilterChoice({
          label: own.department,
          name: "departmentId",
          value: departmentId,
          options: departmentsIn(words, departments),
        }),
        FilterChoice({
          label: own.assignee,
          name: "assigneeId",
          value: assigneeId,
          options: colleaguesIn(colleagues, visit.session, own.me),
        }),
        ...(tag !== undefined || Array.isReadonlyArrayNonEmpty(usual)
          ? [
              FilterChoice({
                label: own.tag,
                name: "tag",
                value: tag,
                options: Array.map(Array.union(usual, Array.fromNullishOr(tag)), (value) => ({ value, label: value })),
              }),
            ]
          : []),
      ];
      // The tabs above the list are the same choice.
      const stateChoice = FilterChoice({
        label: own.state,
        name: "status",
        value: status,
        options: [
          { value: "waiting", label: own.waiting },
          { value: "pending", label: own.pending },
          ...statusesIn(words, statuses),
        ],
      });

      const add = {
        label: texts.titles.NewTicket,
        href: StaffRoute.NewTicket.href({ search: customerId === undefined ? {} : { customer: customerId } }),
      };
      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            SavedViews(h, {
              props: {
                label: own.states,
                tabs: [
                  view(
                    "waiting",
                    own.waiting,
                    countOf(({ meaning }) => meaning === "waiting"),
                  ),
                  view(
                    "pending",
                    own.pending,
                    countOf(() => true),
                  ),
                  ...pipe(
                    statuses,
                    Array.map((each) => ({ ...each, count: countOf((counted) => counted.status === each.id) })),
                    // Those that wait are told together, and those without a ticket are not told at all.
                    Array.filter(
                      ({ count, id, meaning }) =>
                        id === status || id === "closed" || (meaning !== "waiting" && count > 0),
                    ),
                    Array.map((each) => view(each.id, statusName(words, each), each.count)),
                  ),
                  ...(search !== undefined || customerId !== undefined || status === undefined
                    ? [view(undefined, own.all, 0)]
                    : []),
                ],
                list: "Tickets",
                asked: { _tag: "Tickets", filter: Struct.omit(filter, ["before"]) },
                parts: [stateChoice, ...parts],
                saving: h.props.route.search.saving,
              },
            }),
            Filter(h, ...parts),
            Loaded(h, words, h.queries.tickets, (tickets) =>
              h.div.class("stack").children(
                customerId !== undefined &&
                  h.p.class("notice row").children(
                    pipe(
                      Array.head(tickets.entries),
                      Option.match({ onNone: () => own.ofOne, onSome: ({ requester: { name } }) => own.of(name) }),
                    ),
                    h.a
                      .attr(
                        "href",
                        StaffRoute.Tickets.href({
                          search: Struct.omit(h.props.route.search, ["before", "customerId", "form", "saving"]),
                        }),
                      )
                      .children(own.everyone),
                  ),
                Several(
                  h,
                  words,
                  {
                    rows: tickets.entries,
                    name: ({ subject }) => subject,
                    actions:
                      visit.may("support.change") &&
                      ((chosen) => [TicketsActions(h, { props: { route: h.props.route, chosen } })]),
                  },
                  List(h, words, {
                    label: texts.titles.Tickets,
                    rows: tickets.entries,
                    name: ({ subject }) => subject,
                    href: ({ id }) => StaffRoute.Ticket.href({ params: { id } }),
                    empty: own.empty,
                    first: { name: own.subject },
                    about: (row, { number, pinned, priority, tags }) => [
                      row.div
                        .class("row faint small")
                        .children(
                          number,
                          priority === "high" && Status(row, "bad", own.high),
                          pinned && Status(row, "warn", own.pinned),
                        ),
                      // Each leads to the tickets of this list that have it.
                      Array.isReadonlyArrayEmpty(tags)
                        ? null
                        : row.div
                            .class("tags")
                            .attrs({ role: "group", "aria-label": texts.support.ticket.tags })
                            .children(
                              ...Array.map(tags, (each) =>
                                row.a
                                  .key(each)
                                  .class("tag")
                                  .attr(
                                    "href",
                                    StaffRoute.Tickets.href({
                                      search: { ...Struct.omit(filter, ["before"]), tag: each },
                                    }),
                                  )
                                  .children(each),
                              ),
                            ),
                    ],
                    columns: [
                      { name: own.requester, cell: (row, { requester }) => Asking(row, requester) },
                      { name: own.department, cell: (_, { department }) => translate(department) },
                      {
                        name: own.assignee,
                        cell: (row, { assignee }) =>
                          assignee === null ? row.span.class("faint").children(own.nobody) : assignee.name,
                      },
                      {
                        name: own.lastReply,
                        cell: (row, { lastReplyAt }) => Moment(row, words, lastReplyAt),
                      },
                      { name: own.state, cell: (row, { status: state }) => TicketBadge(row, words, state) },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(tickets), (more) =>
                  StaffRoute.Tickets.href({
                    search: { ...Struct.omit(h.props.route.search, ["before", "saving"]), ...more },
                  }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, CountStates.layer, ListTags.layer, choicesLayer]));
