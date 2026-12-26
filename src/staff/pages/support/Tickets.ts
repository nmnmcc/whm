/**
 * The tickets that staff work on, those that are to be answered first at the top. They open beside the list, one after
 * the other, or stand in a table, where several are worked on at once.
 */
import { Array, type DateTime, Equal, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { BriefFilter, Filter, FilterChoice, FilterText, isSaid, ofView } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { early, nextAfter, opening, Panes, turnedBy, turning } from "#components/Panes";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Day, Empty, Pager, Status } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Choices } from "#components/Views";
import { Words } from "#components/Words";
import { yearOf } from "#domain/CalendarDate";
import type { TicketId } from "#domain/Ids";
import type { Requester, StaffTicketEntry, TicketFilter } from "#domain/Support";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { ticketsAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { choices, choicesLayer, colleaguesIn, departmentsIn, DueBy, statusesIn } from "./Desk.ts";
import { OpenTicket } from "./Inbox.ts";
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

const Message = UiSchema.TaggedEnum({
  Measured: { isWide: Schema.Boolean },
  /** They go on without the focus in the list, which hears the same keys itself. */
  Turned: { by: Schema.Int },
});

export const Tickets = Html.component({
  name: "Tickets",
  props: Schema.Struct({ route: StaffRoute.subset(["Tickets"]) }),
  /** Whether a ticket has room beside the list, which nobody knows before scripts run. */
  model: Schema.Struct({ isWide: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tickets: { query: ListTickets, args: ({ props: { route } }) => ({ query: ticketsAsked(route.search) }) },
    counts: { query: CountStates, args: () => ({}) },
    tags: { query: ListTags, args: () => ({}) },
    ...choices,
  },
})
  .make({
    init: () => ({ isWide: false }),
    update: {
      Measured: (_, { isWide }) => ({ isWide }),
      Turned: ($, { by }) => {
        const entries = Option.match(AsyncResult.value($.queries.tickets), {
          onNone: () => [],
          onSome: (found) => found.entries,
        });
        return Option.match(turnedBy(entries, $.props.route.search.open, by), {
          onNone: () => $.model,
          onSome: ({ id }) => $.run(opening(id)),
        });
      },
    },
    subscriptions: ({ model: { isWide }, props: { route } }) => [
      HtmlSubscription.onMediaQuery(early, (matches) => Message.Measured({ isWide: matches })),
      isWide &&
        route.search.as === undefined &&
        route.search.open !== undefined &&
        turning((by) => Message.Turned({ by })),
    ],
    view: (h, { isWide }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { newTicket, tickets: own } = texts.support;
      const { route } = h.props;
      const { as, open: opened } = route.search;
      const looks = as === undefined ? {} : { as };
      const filter = ticketsAsked(route.search);
      const { assigneeId, before, conditions, customerId, departmentId, order, search, status, tag } = filter;
      const kept = Struct.omit(filter, ["before", ...kinds]);
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(kept, ["order"])));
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
        href: StaffRoute.Tickets.href({ search: { ...looks, ...kept, status: "any", ...kind } }),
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
      const text = FilterText({ label: own.search, name: "search", value: search });
      const choicesOf = (byState: ReturnType<typeof FilterChoice>) => [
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
      // Open ones stand as they are to be answered, and all others by the last message.
      const isOpenWork =
        conditions !== undefined || status === "waiting" || status === "resting" || status === "pending";
      const byLast = { value: "lastReply" as const, label: own.lastReply };
      const byPriority = { value: "priority" as const, label: newTicket.priority };
      const ofOrder = ofView(
        true,
        FilterChoice({
          label: common.order.label,
          name: "order",
          none: isOpenWork ? own.dueAt : own.lastReply,
          value: order,
          options: isOpenWork ? [byLast, byPriority] : [byPriority],
        }),
      );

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
      };
      const parts = [text, ...choicesOf(FilterChoice({ ...choice, value: status, options: states }))];
      const shown = Struct.omit(route.search, ["form", "open", "saving"]);
      const { tickets: result } = h.queries;
      const pager = (next: TicketId | undefined) =>
        Pager(h, words, before, next, (more) =>
          StaffRoute.Tickets.href({ search: { ...Struct.omit(shown, ["before"]), ...more } }),
        );

      /** What the list is in the order of is what a ticket has beside its name. */
      const placed = <M>(row: Html.H<M>, { dueAt, lastReplyAt, priority }: StaffTicketEntry) => {
        const { dayOf, instantInShort } = format;
        const brief = (at: DateTime.Utc) =>
          yearOf(dayOf(at)) === yearOf(dayOf(words.openedAt)) ? instantInShort(at) : format.day(dayOf(at));
        if (order === "priority") return row.span(vocabulary.priority[priority]);
        if (order === "lastReply" || !isOpenWork) return row.span(brief(lastReplyAt));
        return dueAt === null ? null : DueBy(row, words, dueAt, brief);
      };

      const waiting = Option.match(AsyncResult.value(result), { onNone: () => [], onSome: ({ entries }) => entries });
      // Somebody may just be done with the first one, as long as the list is asked for anew.
      const open = opened ?? (AsyncResult.isWaiting(result) ? undefined : waiting[0]?.id);

      const split = Panes(h, {
        isEarly: true,
        isSlim: true,
        isOffered: opened === undefined,
        back: { label: own.everyone, href: StaffRoute.Tickets.href({ search: shown }) },
        list: (hasBeside) =>
          h.div.class("inbox").children(
            BriefFilter(
              h,
              FilterText({ label: common.search, name: "search", value: search }),
              ofOrder,
              // What else somebody has asked for in the table, or a view.
              ...Array.filter(
                choicesOf(ofState),
                (part) => isSaid(part) && !(isOfTab && part._tag === "Choice" && part.isOfView),
              ),
            ),
            Loaded(h, words, result, (found) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  { rows: found.entries, name: ({ subject }) => subject, actions: false },
                  List(h, words, {
                    label: texts.titles.Tickets,
                    rows: found.entries,
                    name: ({ subject }) => subject,
                    href: ({ id }) =>
                      hasBeside
                        ? StaffRoute.Tickets.href({ search: { ...shown, open: id } })
                        : StaffRoute.Ticket.href({ params: { id } }),
                    open: hasBeside ? (open ?? null) : undefined,
                    empty: common.notFound,
                    first: { name: own.ticket },
                    about: (row, entry) => [
                      row.div
                        .class("row-apart small faint")
                        .children(row.span(entry.requester.name), placed(row, entry)),
                    ],
                    columns: [],
                  }),
                ),
                pager(nextOf(found)),
              ),
            ),
          ),
        // Where there is no room beside the list, what nobody has opened is not even loaded.
        entry:
          open === undefined || (opened === undefined && !isWide)
            ? null
            : OpenTicket(h, {
                key: open,
                props: {
                  id: open,
                  isOffered: opened === undefined,
                  next: StaffRoute.Tickets.href({
                    search: Option.match(nextAfter(waiting, open), {
                      onNone: () => shown,
                      onSome: ({ id }) => ({ ...shown, open: id }),
                    }),
                  }),
                },
              }),
      });

      const table = h.div.class("stack").children(
        Filter(h, text, ...choicesOf(ofState), order !== undefined && ofOrder),
        Loaded(h, words, result, (tickets) =>
          h.div.class("stack").children(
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
                assign: "hand",
                name: ({ subject }) => subject,
                href: ({ id }) => StaffRoute.Ticket.href({ params: { id } }),
                empty: common.notFound,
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
                    cell: (row, { dueAt }) => (dueAt === null ? null : DueBy(row, words, dueAt)),
                  },
                  {
                    name: own.closesAt,
                    isNumber: true,
                    cell: (row, { closesAt }) => (closesAt === null ? null : Day(row, words, format.dayOf(closesAt))),
                  },
                ],
              }),
            ),
            pager(nextOf(tickets)),
          ),
        ),
      );
      const isEmpty =
        !isNarrowed &&
        opened === undefined &&
        before === undefined &&
        Option.exists(AsyncResult.value(result), ({ entries }) => entries.length === 0);

      return Page(h, {
        props: { title: texts.titles.Tickets },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                h.div.class("looks").children(
                  Choices(h, own.look.label, [
                    {
                      label: own.look.split,
                      isCurrent: as === undefined,
                      href: StaffRoute.Tickets.href({ search: Struct.omit(shown, ["as"]) }),
                    },
                    {
                      label: own.look.table,
                      isCurrent: as === "table",
                      href: StaffRoute.Tickets.href({ search: { ...shown, as: "table" } }),
                    },
                  ]),
                ),
                Opening(h, { props: { ...add, look: "side", icon: "add" } }),
              ],
            }),
            SavedViews(h, {
              props: {
                label: own.states,
                tabs,
                list: "Tickets",
                asked: { _tag: "Tickets", filter: Struct.omit(filter, ["before"]) },
                parts,
                ...looks,
                saving: route.search.saving,
              },
            }),
            customerId !== undefined &&
              h.p
                .class("notice row")
                .children(
                  pipe(
                    Array.head(waiting),
                    Option.match({ onNone: () => own.ofOne, onSome: ({ requester: { name } }) => own.of(name) }),
                  ),
                  h.a
                    .attr("href", StaffRoute.Tickets.href({ search: Struct.omit(shown, ["before", "customerId"]) }))
                    .children(own.everyone),
                ),
            isEmpty ? Empty(h, { text: own.empty, add }) : as === "table" ? table : split,
          ),
      });
    },
  })
  .pipe(Component.provide([ListTickets.layer, CountStates.layer, ListTags.layer, PatchAddress.layer, choicesLayer]));
