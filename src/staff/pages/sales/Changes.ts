/**
 * What becomes of services, by the day on which it happens: what is still to come beside the one that is open, and all
 * changes and cancellations in one list each. Nobody has to do anything for them, as the daily work does.
 */
import { Array, Option, Schema, Stream, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { early, opening, Panes } from "#components/Panes";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Day, Pager } from "#components/Show";
import { Words } from "#components/Words";
import { TransitionId } from "#domain/Ids";
import {
  type TransitionCounts,
  type TransitionEntry,
  type TransitionFilter,
  TransitionKind,
  TransitionPart,
  TransitionSpan,
} from "#domain/Transitions";

import { queries } from "../../Client.ts";
import { CustomerLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { changesAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { Differences } from "./Differences.ts";
import { TransitionPage } from "./TransitionPage.ts";
import { TransitionBadge, transitionTitle } from "./Transitions.ts";

const group = "staffServices";

class ListTransitions extends UiHttpApi.QueryService<ListTransitions>()("staff/ListTransitions", {
  ...queries,
  group,
  endpoint: "transitions",
}) {}
class CountTransitions extends UiHttpApi.QueryService<CountTransitions>()("staff/CountTransitions", {
  ...queries,
  group,
  endpoint: "transitionCounts",
}) {}

/** The parts of the list that have a view each. Of the two kinds it is the latest that people look for. */
const views = {
  open: { state: "open" },
  cancellations: { kind: "cancellation", days: "30" },
  changes: { kind: "change", days: "30" },
  done: { state: "done" },
} as const satisfies Record<keyof TransitionCounts, TransitionFilter>;

/** Which of the views something belongs to that is asked. */
const viewOf = ({ kind, state }: TransitionFilter): keyof typeof views | null =>
  kind === "cancellation"
    ? "cancellations"
    : kind === "change"
      ? "changes"
      : state === "open" || state === "done"
        ? state
        : null;

const Message = UiSchema.TaggedEnum({
  Measured: { isWide: Schema.Boolean },
  /** Nobody has opened one, so the first one of the list is. */
  Reached: { id: TransitionId },
});

export const Changes = Html.component({
  name: "Changes",
  props: Schema.Struct({ route: StaffRoute.subset(["Changes"]) }),
  /** Whether one has room beside the list, which nobody knows before scripts run. */
  model: Schema.Struct({ isWide: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    transitions: {
      query: ListTransitions,
      args: ({ props: { route } }) => ({ query: changesAsked(route.search) }),
    },
    counts: {
      query: CountTransitions,
      args: ({ props: { route } }) => ({ query: Struct.pick(route.search, ["customerId", "serviceId"]) }),
    },
  },
})
  .make({
    init: () => ({ isWide: false }),
    update: {
      Measured: (_, { isWide }) => ({ isWide }),
      Reached: ($, { id }) => $.run(opening(id)),
    },
    subscriptions: ({ model: { isWide }, props: { route }, queries: { transitions } }) => {
      const first = Option.flatMap(AsyncResult.value(transitions), ({ entries }) => Array.head(entries));
      return [
        HtmlSubscription.onMediaQuery(early, (matches) => Message.Measured({ isWide: matches })),
        // The address keeps it from now on, so that it stays once it is no longer to come.
        isWide &&
          viewOf(changesAsked(route.search)) === "open" &&
          route.search.open === undefined &&
          Option.isSome(first) &&
          Subscription.make("first", first.value.id, (id) => Stream.succeed(Message.Reached({ id }))),
      ];
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { sales, titles } = texts;
      const { transitions: own } = sales;
      const { search } = h.props.route;
      const asked = changesAsked(search);
      const filter = Struct.omit(asked, ["before"]);
      const view = viewOf(filter);
      const counts = AsyncResult.value(h.queries.counts);
      const chosen = Struct.pick(filter, ["customerId", "serviceId"]);

      const parts = [
        FilterText({ label: own.search, name: "search", value: filter.search }),
        FilterChoice({
          label: own.kind,
          name: "kind",
          value: filter.kind,
          options: Array.map(TransitionKind.literals, (value) => ({ value, label: own.kinds[value] })),
        }),
        FilterChoice({
          label: sales.state,
          name: "state",
          value: filter.state,
          options: Array.map(TransitionPart.literals, (value) => ({
            value,
            label: value === "open" ? own.views.open : own.states[value],
          })),
        }),
        FilterChoice({
          label: messages.common.spans.label,
          name: "days",
          value: filter.days,
          options: Array.map(TransitionSpan.literals, (value) => ({
            value,
            label: texts.connections.lastDays(format.count(globalThis.Number(value))),
          })),
        }),
      ];

      const nameOf = (entry: TransitionEntry) => transitionTitle(words, texts, entry);
      const pager = (next: TransitionFilter["before"]) =>
        Pager(h, words, search.before, next, (more) => StaffRoute.Changes.href({ search: { ...filter, ...more } }));

      return Page(h, {
        props: { title: titles.Changes },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            SavedViews(h, {
              props: {
                label: own.kind,
                tabs: Array.map(Struct.keys(views), (name) => ({
                  label: own.views[name],
                  count: Option.getOrUndefined(Option.map(counts, (found) => format.number(found[name]))),
                  isCurrent: name === view,
                  href: StaffRoute.Changes.href({ search: { ...chosen, ...views[name] } }),
                })),
                list: "Changes",
                asked: { _tag: "Changes", filter },
                parts,
                saving: search.saving,
              },
            }),
            Selection(h, texts, [filter.customerId, filter.serviceId], StaffRoute.Changes.href()),
            Loaded(h, words, h.queries.transitions, ({ entries, next }) => {
              if (view !== "open") {
                return h.div.class("stack").children(
                  Filter(h, ...parts),
                  Several(
                    h,
                    words,
                    { rows: entries, name: nameOf, actions: false },
                    List(h, words, {
                      label: titles.Changes,
                      rows: entries,
                      name: ({ service }) => serviceTitle(words, texts, service),
                      title: ({ service }) =>
                        service.domain === null ? words.translate(service.product) : format.host(service.domain),
                      href: ({ service }) => StaffRoute.Service.href({ params: { id: service.id } }),
                      first: { name: titles.Service },
                      about: (row, { customer }) => [
                        row.div.class("small").children(CustomerLink(row, words, visit, customer)),
                      ],
                      empty: messages.common.notFound,
                      columns: [
                        {
                          name: own.kinds.change,
                          cell: (row, { what }) =>
                            what._tag === "Change"
                              ? Differences(row, words, what.from, what.to)
                              : row.div(
                                  own.ends(words.translate(what.plan.product)),
                                  row.div.class("faint small").children(messages.vocabulary.endCause[what.cause]),
                                ),
                        },
                        {
                          name: own.askedBy,
                          cell: (_, { askedBy }) =>
                            askedBy === "admin" ? own.staff : messages.vocabulary.actorKind[askedBy],
                        },
                        {
                          name: sales.state,
                          cell: (row, { state, withdrawnOn }) =>
                            row.div(
                              TransitionBadge(row, texts, state),
                              withdrawnOn !== null &&
                                row.div.class("faint small").children(Day(row, words, withdrawnOn)),
                            ),
                        },
                        {
                          name: sales.change.starts,
                          cell: (row, { day }) => (day === null ? null : Day(row, words, day)),
                        },
                        view !== "cancellations" && {
                          name: sales.change.difference,
                          isNumber: true,
                          cell: (_, { due }) => (due === null ? null : format.money(due)),
                        },
                        {
                          name: own.monthly,
                          isNumber: true,
                          cell: (_, { monthly }) => format.moneyChange(monthly),
                        },
                      ],
                    }),
                  ),
                  pager(next ?? undefined),
                );
              }
              const open = search.open ?? Option.getOrNull(Option.map(Array.head(entries), Struct.get("id")));
              return Panes(h, {
                isEarly: true,
                isOffered: search.open === undefined,
                back: { label: own.back, href: StaffRoute.Changes.href({ search: filter }) },
                none: own.none,
                list: (isWide) =>
                  h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      { rows: entries, name: nameOf, actions: false },
                      List(h, words, {
                        label: titles.Changes,
                        rows: entries,
                        name: nameOf,
                        href: ({ id }) => StaffRoute.Changes.href({ search: { ...filter, open: id } }),
                        first: { name: own.kinds.change },
                        open: isWide ? open : undefined,
                        empty: own.none,
                        columns: [
                          { name: titles.Customer, cell: (_, { customer }) => customer.name },
                          {
                            name: titles.Service,
                            cell: (_, { service }) => (service.domain === null ? null : format.host(service.domain)),
                          },
                          {
                            name: sales.change.starts,
                            cell: (row, { day }) => (day === null ? null : Day(row, words, day)),
                          },
                        ],
                      }),
                    ),
                    pager(next ?? undefined),
                  ),
                entry: open === null ? null : TransitionPage(h, { props: { id: open } }),
              });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTransitions.layer, CountTransitions.layer, PatchAddress.layer]));
