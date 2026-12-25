/** The tickets that staff work on, those that are to be answered first at the top, with what is done to several at once. */
import { Array, DateTime, Equal, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText, ofView } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Several } from "#components/Several";
import { Day, Moment, Pager, Status } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { Requester, TicketFilter } from "#domain/Support";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { ticketsAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { choices, choicesLayer, colleaguesIn, departmentsIn, statusesIn } from "./Desk.ts";
import { TicketsActions } from "./Many.ts";

/** What tells the usual views of the list from each other. */
const kinds = ["status", "assigneeId"] as const;
type Kind = Pick<TicketFilter, (typeof kinds)[number]>;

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
      const { common, vocabulary } = messages;
      const { newTicket, tickets: own } = texts.support;
      const { route } = h.props;
      const filter = ticketsAsked(route.search);
      const { assigneeId, before, customerId, departmentId, search, status, tag } = filter;
      const kept = Struct.omit(filter, ["before", ...kinds]);
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(kept));
      const counts = Option.getOrNull(AsyncResult.value(h.queries.counts));
      const usualTags = Option.getOrElse(AsyncResult.value(h.queries.tags), Array.empty);
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), Array.empty);
      const now = Struct.pick(filter, kinds);

      const view = (label: string, count: number | undefined, kind: Kind) => ({
        label,
        // The numbers are those of all tickets, and would be wrong beside a list that is narrowed down.
        count: isNarrowed || count === undefined ? undefined : format.number(count),
        isCurrent: Equal.equals(now, kind),
        href: StaffRoute.Tickets.href({ search: { ...kept, status: "any", ...kind } }),
      });
      const tabs = [
        view(own.waiting, counts?.waiting, { status: "waiting" }),
        ...(visit.session === null
          ? []
          : [view(own.mine, counts?.mine, { status: "pending", assigneeId: visit.session.id })]),
        view(own.unassigned, counts?.unassigned, { status: "pending", assigneeId: "nobody" }),
        view(own.resting, counts?.resting, { status: "resting" }),
        view(own.pending, counts?.all, { status: "pending" }),
        view(own.closed, undefined, { status: "closed" }),
        // Whoever looks for something finds it in all of them.
        ...(status === undefined ? [view(own.all, undefined, {})] : []),
      ];

      const states = [
        { value: "waiting", label: own.waiting },
        { value: "resting", label: own.resting },
        { value: "pending", label: own.pending },
        ...statusesIn(words, statuses),
      ];
      const isOfTab = Array.some(tabs, ({ isCurrent }) => isCurrent);
      const parts = (byState: ReturnType<typeof FilterChoice>) => [
        FilterText({ label: own.search, name: "search", value: search }),
        FilterChoice({
          label: own.department,
          name: "departmentId",
          value: departmentId,
          options: departmentsIn(words, departments),
        }),
        ofView(
          isOfTab,
          FilterChoice({
            label: own.assignee,
            name: "assigneeId",
            value: assigneeId,
            options: [{ value: "nobody", label: own.nobody }, ...colleaguesIn(colleagues, visit.session, own.me)],
          }),
        ),
        ofView(isOfTab, byState),
        ...(tag !== undefined || Array.isReadonlyArrayNonEmpty(usualTags)
          ? [
              FilterChoice({
                label: own.tag,
                name: "tag",
                value: tag,
                options: Array.map(Array.union(usualTags, Array.fromNullishOr(tag)), (value) => ({
                  value,
                  label: value,
                })),
              }),
            ]
          : []),
      ];
      const choice = { label: own.state, name: "status" };
      // The list has those that wait unless it is asked for others, so that going back to them clears the choice.
      const usual = ticketsAsked(Struct.omit(route.search, ["status"])).status;
      const ofState =
        usual === undefined
          ? FilterChoice({ ...choice, value: status, options: states })
          : FilterChoice({
              ...choice,
              none: own.waiting,
              value: status === usual ? undefined : (status ?? "any"),
              options: [{ value: "any", label: common.all }, ...Array.filter(states, ({ value }) => value !== usual)],
            });

      const Asking = <M>(row: Html.H<M>, asking: Requester) =>
        asking._tag === "Guest"
          ? row.div(asking.name, row.div.class("faint small").children(asking.email))
          : row.div(
              CustomerLink(row, words, visit, asking),
              asking.contact !== null && row.div.class("faint small").children(asking.contact.name),
            );

      const add = {
        label: texts.titles.NewTicket,
        href: StaffRoute.NewTicket.href({ search: customerId === undefined ? {} : { customer: customerId } }),
        isSide: true,
      };
      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            SavedViews(h, {
              props: {
                label: own.states,
                tabs,
                list: "Tickets",
                asked: { _tag: "Tickets", filter: Struct.omit(filter, ["before"]) },
                parts: parts(FilterChoice({ ...choice, value: status, options: states })),
                saving: route.search.saving,
              },
            }),
            Filter(h, ...parts(ofState)),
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
                          search: Struct.omit(route.search, ["before", "customerId", "form", "saving"]),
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
                      ((chosen) => [TicketsActions(h, { props: { route, chosen, departments, statuses } })]),
                  },
                  List(h, words, {
                    label: texts.titles.Tickets,
                    rows: tickets.entries,
                    name: ({ subject }) => subject,
                    href: ({ id }) => StaffRoute.Ticket.href({ params: { id } }),
                    empty: own.empty,
                    first: { name: own.ticket },
                    about: (row, { number, pinned }) => [
                      row.div.class("row faint small").children(number, pinned && Status(row, "warn", own.pinned)),
                    ],
                    columns: [
                      { name: texts.titles.Customer, cell: (row, { requester }) => Asking(row, requester) },
                      { name: own.department, cell: (_, { department }) => translate(department) },
                      { name: own.state, cell: (row, { status: state }) => TicketBadge(row, words, state) },
                      { name: own.assignee, cell: (_, { assignee }) => assignee?.name ?? null },
                      { name: newTicket.priority, cell: (_, { priority }) => vocabulary.priority[priority] },
                      {
                        name: own.dueAt,
                        isNumber: true,
                        isBeside: true,
                        cell: (row, { dueAt }) =>
                          dueAt === null
                            ? null
                            : row.span
                                .class(DateTime.isLessThan(dueAt, words.openedAt) && "late")
                                .children(Moment(row, words, dueAt)),
                      },
                      {
                        name: own.closesAt,
                        isNumber: true,
                        cell: (row, { closesAt }) =>
                          closesAt === null ? null : Day(row, words, format.dayOf(closesAt)),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(tickets), (more) =>
                  StaffRoute.Tickets.href({
                    search: { ...Struct.omit(route.search, ["before", "saving"]), ...more },
                  }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, CountStates.layer, ListTags.layer, choicesLayer]));
