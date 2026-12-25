/** The first page of the staff: what waits, of every kind, with what is due first, and what they are at beside it. */
import { Array, Option, pipe, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { IconButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { early, opening, Panes } from "#components/Panes";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Moment, Pager } from "#components/Show";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import { stepsLeft } from "#domain/Health";
import { TodoId } from "#domain/Ids";
import { QueueLook } from "#domain/Vocabulary";
import { needsOfHanding, type QueueEntry, QueueOrder, type Reference, Waiting } from "#domain/Workbench";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { ListGroups } from "../customers/Groups.ts";
import { ListAssignees } from "../planning/Assignees.ts";
import { FinishButton, Finishing, SettleTodos } from "../planning/Finishing.ts";
import { GetFirstSteps } from "./Counts.ts";
import { aboutOf, customerOf, DueText, placeOf, stateOf } from "./Entries.ts";
import { ChoiceOfDue, ChoiceOfWhose, WhoseCondition } from "./Narrowing.ts";
import { Preview } from "./Preview.ts";
import { QueueActions } from "./QueueActions.ts";
import { askedOf, KindChoice, refetchInterval, Shelves } from "./Shelves.ts";
import { StaffOnline } from "./StaffOnline.ts";

class ListQueue extends UiHttpApi.QueryService<ListQueue>()("staff/ListQueue", {
  ...queries,
  group: "planning",
  endpoint: "queue",
  refetchInterval,
}) {}
class LookAtQueue extends UiHttpApi.CommandService<LookAtQueue>()("staff/LookAtQueue", {
  ...commands,
  group: "planning",
  endpoint: "lookAtQueue",
}) {}

/** An entry as the server knows it. Several invoices in one are given away one by one, where they are listed. */
const referenceOf = ({ id, what }: QueueEntry): Option.Option<Reference> =>
  Waiting.guards.Invoices(what) ? Option.none() : Option.some({ id, kind: what._tag });

const Message = UiSchema.TaggedEnum({
  Measured: { isWide: Schema.Boolean },
  /** They go on without the focus in the list, which hears the same keys itself. */
  Turned: { by: Schema.Int },
  Looked: { look: QueueLook },
  Kept: {},
  Failed: { failure: Failure },
});

export const Queue = Html.component({
  name: "Queue",
  props: Schema.Struct({ route: StaffRoute.subset(["Queue"]) }),
  model: Schema.Struct({
    /** Whether an entry has room beside the list, which nobody knows before scripts run. */
    isWide: Schema.Boolean,
    /** What they have just chosen, until the server has it. */
    look: Schema.NullOr(QueueLook),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    queue: {
      query: ListQueue,
      args: ({ props: { route } }) => ({ query: askedOf(Struct.omit(route.search, ["form", "open", "saving"])) }),
    },
    colleagues: {
      query: ListAssignees,
      args: ({ props: { route } }) => ({
        query: route.search.kind === undefined ? {} : { kind: route.search.kind },
      }),
    },
    groups: { query: ListGroups, args: ({ reads: { visit } }) => (visit.sees("Customers") ? {} : undefined) },
    counts: { query: GetCounts, args: () => ({}) },
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ isWide: false, look: null }),
    update: {
      Measured: ($, { isWide }) => $.evolve({ isWide: () => isWide }),
      Turned: ($, { by }) => {
        const entries = Option.match(AsyncResult.value($.queries.queue), {
          onNone: () => [],
          onSome: (found) => found.entries,
        });
        const now = Array.findFirstIndex(entries, ({ id }) => id === $.props.route.search.open);
        const next = Array.get(entries, Option.match(now, { onNone: () => 0, onSome: (index) => index + by }));
        return Option.match(next, { onNone: () => $.model, onSome: ({ id }) => $.run(opening(id)) });
      },
      Looked: ($, { look }) => {
        const next = $.evolve({ look: () => look }).run(
          LookAtQueue.make({ payload: { look } }).pipe(
            Command.match({ onSuccess: () => Message.Kept(), onFailure: (failure) => Message.Failed({ failure }) }),
          ),
        );
        return look === "list"
          ? next.run(PatchAddress.make({ patch: { open: undefined }, isStep: false }).pipe(Command.asNoop))
          : next;
      },
      Kept: ($) => $.model,
      Failed: ($, { failure }) =>
        $.evolve({ look: () => null }).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    subscriptions: ({ model: { isWide }, props: { route } }) => [
      HtmlSubscription.onMediaQuery(early, (matches) => Message.Measured({ isWide: matches })),
      isWide &&
        route.search.open !== undefined &&
        HtmlSubscription.shortcuts([
          { key: "j", message: Message.Turned({ by: 1 }), repeat: true },
          { key: "k", message: Message.Turned({ by: -1 }), repeat: true },
        ]),
    ],
    view: (h, { isWide, look: wished }) => {
      const { reads } = h;
      const { texts, visit, words } = reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { overview, planning, titles } = texts;
      const { queue: own } = overview;
      const { todos } = planning;
      const { route } = h.props;
      const { before, form: _, open: opened, saving: __, ...filter } = route.search;
      // Whoever comes by a link to an entry sees that one, whatever they have chosen for themselves.
      const look = opened === undefined ? (wished ?? visit.session?.queueLook ?? "list") : "beside";
      const sorting = QueueOrder.sorting(route.search);

      const left = pipe(
        AsyncResult.value(h.queries.steps),
        Option.map((steps) => stepsLeft(steps).length),
        Option.getOrElse(() => 0),
      );
      const isLate = Option.exists(AsyncResult.value(h.queries.counts), ({ daily }) => daily?.isLate === true);
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), () => []);
      const groups = Option.getOrElse(AsyncResult.value(h.queries.groups), () => []);

      /** Whether they may give it away, and say until when it has to be done. */
      const isTheirs = (entry: QueueEntry) =>
        Option.exists(referenceOf(entry), ({ kind }) => {
          const need = needsOfHanding[kind];
          return need === "any" || visit.may(need);
        });
      const nameOf = (entry: QueueEntry) => placeOf(reads, entry).name;

      const search = FilterText({ label: own.search, name: "search", value: filter.search });
      const rest = [
        ChoiceOfDue(texts, filter.due),
        ...(Array.isReadonlyArrayNonEmpty(groups)
          ? [
              FilterChoice({
                label: texts.customers.fields.group,
                name: "groupId",
                value: filter.groupId,
                options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
              }),
            ]
          : []),
      ];
      const narrowing = Filter(
        h,
        search,
        ChoiceOfWhose(texts, colleagues, filter.assignee),
        ...rest,
        FilterOrder(sorting, { due: todos.dueOn }),
      );
      const conditions = [search, KindChoice(texts, filter.kind), WhoseCondition(texts, colleagues), ...rest];

      const actions = (chosen: ReadonlyArray<QueueEntry>) => {
        const references = Array.getSomes(Array.map(chosen, referenceOf));
        const done = Array.flatMap(chosen, ({ id, what }) => (Waiting.guards.Todo(what) ? [TodoId.make(id)] : []));
        return [
          Array.isReadonlyArrayNonEmpty(references) && QueueActions(h, { props: { route, chosen: references } }),
          done.length === chosen.length &&
            Array.isReadonlyArrayNonEmpty(done) &&
            FinishButton(h, { props: { todos: done } }),
        ];
      };

      const shown = Struct.omit(route.search, ["form", "open", "saving"]);
      const { queue: result } = h.queries;
      const waiting = Option.match(AsyncResult.value(result), { onNone: () => [], onSome: ({ entries }) => entries });
      // Somebody may just be done with the first one, as long as the list is asked for anew.
      const open = opened ?? (AsyncResult.isWaiting(result) ? undefined : waiting[0]?.id);
      const at = Array.findFirstIndex(waiting, ({ id }) => id === open);
      const after = Option.flatMap(at, (index) =>
        Option.orElse(Array.get(waiting, index + 1), () => Array.get(waiting, index - 1)),
      );
      const kindOf = ({ what }: QueueEntry) =>
        vocabulary.queueKind[Waiting.guards.Invoices(what) ? "Invoice" : what._tag];

      /** All that waits. Where what they are at stands beside it, that says all but the name, whose it is and the day. */
      const list = (hasBeside: boolean) =>
        Loaded(h, words, h.queries.queue, ({ entries, next }) =>
          h.div.class("stack").children(
            Several(
              h,
              words,
              { rows: Array.filter(entries, isTheirs), name: nameOf, actions },
              List(h, words, {
                label: titles.Queue,
                rows: entries,
                name: nameOf,
                href: (entry) =>
                  hasBeside
                    ? StaffRoute.Queue.href({ search: { ...route.search, open: entry.id } })
                    : placeOf(reads, entry).href,
                open: hasBeside ? (open ?? null) : undefined,
                canChoose: isTheirs,
                sorting,
                empty: Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(filter, ["kind", "order"])))
                  ? overview.quiet
                  : common.notFound,
                first: { name: own.subject },
                about: (row, entry) => {
                  const about = hasBeside
                    ? Array.join(Array.filter([kindOf(entry), customerOf(reads, entry)], Predicate.isNotNull), " · ")
                    : aboutOf(reads, entry);
                  return [about === "" ? null : row.div.class("small faint").children(about)];
                },
                columns: [
                  !hasBeside && {
                    name: own.kind,
                    cell: (row, entry) => row.span.class("words").children(kindOf(entry)),
                  },
                  !hasBeside && { name: titles.Customer, cell: (_row, entry) => customerOf(reads, entry) },
                  !hasBeside && { name: texts.sales.state, cell: (row, entry) => stateOf(row, reads, entry) },
                  !hasBeside && { name: todos.assignee, cell: (_row, { assignee }) => assignee?.name ?? null },
                  !hasBeside && { name: own.since, cell: (row, { since }) => Moment(row, words, since) },
                  {
                    name: todos.dueOn,
                    by: "due",
                    isNumber: true,
                    cell: (row, { due }) => due && DueText(row, words, due),
                  },
                ],
              }),
            ),
            Pager(h, words, before, next ?? undefined, (more) =>
              StaffRoute.Queue.href({ search: { ...filter, ...more } }),
            ),
          ),
        );

      return Page(h, {
        props: { title: titles.Queue },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: { label: titles.NewTodo, href: StaffRoute.Todos.href({ search: { edit: "new" } }) },
                }),
                h.div
                  .class("segments looks")
                  .attrs({ role: "group", "aria-label": own.look.label })
                  .children(
                    ...Array.map(QueueLook.literals, (one) =>
                      IconButton(h, {
                        icon: one === "list" ? "menu" : "board",
                        label: own.look[one],
                        onPress: Message.Looked({ look: one }),
                      })
                        .key(one)
                        .attr("aria-pressed", `${one === look}`),
                    ),
                  ),
              ],
            }),
            left > 0 &&
              h.p
                .class("notice")
                .children(
                  texts.health.first.left(format.count(left)),
                  " ",
                  h.a.attr("href", StaffRoute.FirstSteps.href()).children(texts.health.first.go),
                ),
            isLate &&
              h.p
                .class("notice notice-bad")
                .children(
                  texts.logs.daily.late,
                  " ",
                  visit.sees("DailyWork") &&
                    h.a.attr("href", StaffRoute.DailyWork.href()).children(texts.logs.daily.see),
                ),
            Shelves(h, { props: { route, parts: conditions } }),
            look === "list" && narrowing,
            filter.kind === "Invoice" &&
              visit.sees("Invoices") &&
              h.p(
                h.a
                  .attr("href", StaffRoute.Invoices.href({ search: { status: "overdue", group: "customer" } }))
                  .children(own.byCustomer),
              ),
            filter.kind === "Order" &&
              visit.sees("Orders") &&
              h.p(h.a.attr("href", StaffRoute.Orders.href({ search: { status: "pending" } })).children(own.byOrder)),
            Finishing(
              h,
              look === "list"
                ? list(false)
                : Panes(h, {
                    isEarly: true,
                    isOffered: opened === undefined,
                    back: { label: own.back, href: StaffRoute.Queue.href({ search: shown }) },
                    none: overview.quiet,
                    list: (hasBeside) => h.div.class("stack").children(narrowing, list(hasBeside)),
                    // Where there is no room beside the list, what nobody has opened is not even loaded.
                    entry:
                      open === undefined || (opened === undefined && !isWide)
                        ? null
                        : Preview(h, {
                            key: open,
                            props: {
                              next: StaffRoute.Queue.href({
                                search: Option.match(after, {
                                  onNone: () => shown,
                                  onSome: ({ id }) => ({ ...shown, open: id }),
                                }),
                              }),
                              isOffered: opened === undefined,
                              entry: Option.getOrNull(Option.flatMap(at, (index) => Array.get(waiting, index))),
                            },
                          }),
                  }),
            ),
            StaffOnline(h, {}),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListQueue.layer,
      ListAssignees.layer,
      ListGroups.layer,
      GetCounts.layer,
      GetFirstSteps.layer,
      SettleTodos.layer,
      LookAtQueue.layer,
      PatchAddress.layer,
    ]),
  );
