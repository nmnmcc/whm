/** The tickets that staff work on, those with the latest messages first. The ones that wait for an answer are one step away. */
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment, Pager } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Requester, TicketFilter } from "#domain/Support";
import { statusName } from "#localization/Statuses";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { choices, choicesLayer, colleaguesIn, departmentsIn } from "./Desk.ts";
import { Choice, Handling, manyLayer, ManyForm, nothingChosen } from "./Many.ts";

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

/** Whoever looks for something, or for the tickets of a customer, also wants the closed ones. Others see what is open. */
const searchOf = (search: TicketFilter): TicketFilter =>
  search.status === undefined && search.search === undefined && search.customerId === undefined
    ? { ...search, status: "pending" }
    : search;

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: StaffRoute.subset(["Tickets"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tickets: { query: ListTickets, args: ({ props: { route } }) => ({ query: searchOf(route.search) }) },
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
      const filter = searchOf(h.props.route.search);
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
      const tab = (value: TicketFilter["status"], label: string, count: number) =>
        h.a
          .key(value ?? "all")
          .attrs({
            href: StaffRoute.Tickets.href({ search: value === undefined ? kept : { ...kept, status: value } }),
            "aria-current": value === status ? "page" : undefined,
          })
          // The numbers are those of all tickets, and would be wrong beside a list that is narrowed down.
          .children(label, count > 0 && !isNarrowed && h.span.class("count").children(format.number(count)));
      const requester = (asking: Requester) =>
        asking._tag === "Guest"
          ? h.div(asking.name, h.div.class("faint small").children(asking.email))
          : h.div(
              CustomerLink(h, words, visit, asking),
              asking.contact !== null && h.div.class("faint small").children(asking.contact.name),
            );

      const add = {
        label: texts.titles.NewTicket,
        href: StaffRoute.NewTicket.href({ search: customerId === undefined ? {} : { customer: customerId } }),
      };
      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.nav
              .class("tabs")
              .attr("aria-label", own.states)
              .children(
                tab(
                  "waiting",
                  own.waiting,
                  countOf(({ meaning }) => meaning === "waiting"),
                ),
                tab(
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
                  Array.map((each) => tab(each.id, statusName(words, each), each.count)),
                ),
                (search !== undefined || customerId !== undefined) && tab(undefined, own.all, 0),
              ),
            Filter(
              h,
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
              (tag !== undefined || Array.isReadonlyArrayNonEmpty(usual)) &&
                FilterChoice({
                  label: own.tag,
                  name: "tag",
                  value: tag,
                  options: Array.map(Array.union(usual, Array.fromNullishOr(tag)), (value) => ({
                    value,
                    label: value,
                  })),
                }),
            ),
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
                          search: Struct.omit(h.props.route.search, ["before", "customerId"]),
                        }),
                      )
                      .children(own.everyone),
                  ),
                ManyForm(h, {
                  props: { subject: Array.map(tickets.entries, ({ id }) => id), initial: nothingChosen },
                  view: (form) =>
                    form.root(h.form.class("stack")).children(
                      Table(h, words, {
                        rows: tickets.entries,
                        key: ({ id }) => id,
                        empty: { text: own.empty, add: null },
                        columns: [
                          {
                            name: own.subject,
                            cell: ({ id, number, pinned, priority, subject, tags }) =>
                              h.div(
                                h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
                                h.div.class("stack stack-s").children(
                                  h.div
                                    .class("row faint small")
                                    .children(
                                      number,
                                      priority === "high" && Badge(h, "bad", own.high),
                                      pinned && Badge(h, "warn", own.pinned),
                                    ),
                                  // Each leads to the tickets of this list that have it.
                                  Array.isReadonlyArrayNonEmpty(tags) &&
                                    ChipSet(h, {
                                      props: {
                                        label: texts.support.ticket.tags,
                                        chips: Array.map(tags, (each) =>
                                          ChipSetItem.Assist({
                                            value: each,
                                            label: each,
                                            href: StaffRoute.Tickets.href({
                                              search: { ...Struct.omit(filter, ["before"]), tag: each },
                                            }),
                                          }),
                                        ),
                                      },
                                      onEmit: () => undefined,
                                    }),
                                ),
                              ),
                          },
                          { name: own.requester, cell: (ticket) => requester(ticket.requester) },
                          { name: own.department, cell: ({ department }) => translate(department) },
                          { name: own.state, cell: (ticket) => TicketBadge(h, words, ticket.status) },
                          {
                            name: own.assignee,
                            needsName: true,
                            cell: ({ assignee }) =>
                              assignee === null ? h.span.class("faint").children(own.nobody) : assignee.name,
                          },
                          {
                            name: own.lastReply,
                            needsName: true,
                            cell: ({ lastReplyAt }) => Moment(h, words, lastReplyAt),
                          },
                          // Last, as the first cell of a row names it. Who may change nothing has nothing to choose.
                          ...(form.maySend
                            ? [
                                {
                                  name: null,
                                  cell: (ticket: (typeof tickets.entries)[number]) => Choice(h, texts, form, ticket),
                                },
                              ]
                            : []),
                        ],
                      }),
                      Array.isReadonlyArrayNonEmpty(tickets.entries) &&
                        form.maySend &&
                        Handling(h, h.reads, form, visit.may("support.delete")),
                    ),
                }),
                Pager(h, words, before, nextOf(tickets), (more) =>
                  StaffRoute.Tickets.href({ search: { ...Struct.omit(h.props.route.search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, CountStates.layer, ListTags.layer, choicesLayer, manyLayer]));
