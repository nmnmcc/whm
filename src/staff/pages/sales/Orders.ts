/** What customers have ordered. Those that wait are a queue, with the order that comes next beside it. */
import { Array, DateTime, Number, Option, Schema, Stream, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterOrder, FilterSpan, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { type Column, List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { early, opening, Panes } from "#components/Panes";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Breaking, Day, Empty, Pager, Status } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { Words, type Wording } from "#components/Words";
import { OrderId } from "#domain/Ids";
import {
  OrderSequence,
  OrderState,
  paymentOf,
  PaymentState,
  type StaffOrderEntry,
  type StaffOrderFilter,
} from "#domain/Orders";
import type { Purchase, Purchases } from "#domain/Purchases";
import { addressIn } from "#domain/Site";
import { contentsName } from "#localization/Ordered";
import { placesName } from "#localization/Purchases";

import { addresses, queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink } from "../../Links.ts";
import { OrderForm, StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LabelTag, ListLabels } from "./Labels.ts";
import { OrdersActions } from "./ManyOrders.ts";
import { OrderLabels } from "./OrderLabels.ts";
import { OrderWork, refetchInterval } from "./OrderWork.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("staff/ListOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
  refetchInterval,
}) {}
class CountOrders extends UiHttpApi.QueryService<CountOrders>()("staff/CountOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "counts",
  refetchInterval,
}) {}

/** Of those that wait, whoever has waited longest comes first, unless someone asks for another order. */
const filterOf = (search: Extract<StaffRoute, { readonly _tag: "Orders" }>["search"]): StaffOrderFilter => {
  const filter = Struct.omit(search, ["edit", "form", "open", "saving"]);
  return filter.status === "pending" && filter.order === undefined
    ? { ...filter, order: { by: "placed", isDescending: false } }
    : filter;
};

const isNamed = (purchase: Purchase) =>
  purchase._tag === "Domain" || (purchase._tag === "Service" && purchase.domain !== null);

const isOrderForm = Schema.is(OrderForm);

/** The domains that an order is for. What has none is told by what it is. */
const hostsIn = (words: Wording, { count, first }: Purchases) => {
  const named = Array.filter(first, isNamed);
  return Array.isReadonlyArrayEmpty(named)
    ? null
    : placesName(words, { first: named, count: count - (first.length - named.length) });
};

const Message = UiSchema.TaggedEnum({
  Measured: { isWide: Schema.Boolean },
  /** The queue begins with this order. */
  Reached: { id: OrderId },
});

export const Orders = Html.component({
  name: "Orders",
  props: Schema.Struct({ route: StaffRoute.subset(["Orders"]) }),
  /** Whether an order has room beside the list, which nobody knows before scripts run. */
  model: Schema.Struct({ isWide: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    orders: { query: ListOrders, args: ({ props: { route } }) => ({ query: filterOf(route.search) }) },
    labels: { query: ListLabels, args: () => ({}) },
    counts: {
      query: CountOrders,
      args: ({ props: { route } }) => ({
        query: Struct.omit(filterOf(route.search), ["before", "order", "status"]),
      }),
    },
  },
})
  .make({
    init: () => ({ isWide: false }),
    update: {
      Measured: (_, { isWide }) => ({ isWide }),
      Reached: ($, { id }) => $.run(opening(id)),
    },
    subscriptions: ({ model: { isWide }, props: { route }, queries: { orders } }) => {
      const { open, status } = route.search;
      const first = Option.flatMap(AsyncResult.value(orders), ({ entries }) => Array.head(entries));
      return [
        HtmlSubscription.onMediaQuery(early, (matches) => Message.Measured({ isWide: matches })),
        // The address keeps it from now on, so that it stays when a colleague is done with it first.
        isWide &&
          status === "pending" &&
          open === undefined &&
          Option.isSome(first) &&
          Subscription.make("first", first.value.id, (id) => Stream.succeed(Message.Reached({ id }))),
      ];
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, document, vocabulary } = words.messages;
      const { sales: own, titles } = texts;
      const { search } = h.props.route;
      const filter = filterOf(search);
      const isQueue = search.status === "pending";
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(filter, ["before", "order", "status"])));

      const sorting = OrderSequence.sorting(filter);
      const labels = Option.getOrElse(AsyncResult.value(h.queries.labels), Array.empty);
      const states: Readonly<Record<OrderState, string>> = {
        ...vocabulary.orderStatus,
        failed: own.services.states.failed,
        unpaid: own.orders.unpaid,
      };
      const counts = AsyncResult.value(h.queries.counts);
      const hasLabels = Array.isReadonlyArrayNonEmpty(labels);
      const mayLabel = visit.may("settings.change");
      const isLabelling = search.form === "labels" && mayLabel && AsyncResult.isSuccess(h.queries.labels);
      const parts = [
        FilterText({ label: own.orders.search, name: "search", value: search.search }),
        FilterChoice({
          label: own.state,
          name: "status",
          value: search.status,
          options: Array.map(OrderState.literals, (value) => ({ value, label: states[value] })),
        }),
        FilterChoice({
          label: own.orders.payment,
          name: "payment",
          value: search.payment,
          options: Array.map(PaymentState.literals, (value) => ({ value, label: own.orders.payments[value] })),
        }),
        ...(hasLabels
          ? [
              FilterChoice({
                label: own.order.label,
                name: "labelId",
                value: search.labelId,
                options: Array.map(labels, ({ id, name }) => ({ value: id, label: name })),
              }),
            ]
          : []),
        FilterSpan({
          label: own.orderedOn,
          from: { name: "placedFrom", value: search.placedFrom },
          until: { name: "placedUntil", value: search.placedUntil },
        }),
      ];
      const filters = Loaded(h, words, h.queries.labels, () =>
        Filter(
          h,
          ...parts,
          FilterOrder(sorting, { customer: titles.Customer, placed: own.orderedOn, total: document.total }),
        ),
      );

      /** The parts of an order that the list and the queue tell alike. */
      const contents: Column<StaffOrderEntry, never> = {
        name: own.orders.contents,
        cell: (row, entry) => {
          const hosts = hostsIn(words, entry.about);
          return row.div.children(
            contentsName(words, entry.contents),
            hosts !== null && row.div.class("faint small").children(Breaking(row, hosts)),
          );
        },
      };
      const placed: Column<StaffOrderEntry, "placed"> = {
        name: own.orderedOn,
        by: "placed",
        // Where there is little room, the time stands below the day.
        cell: (row, { placedAt }) =>
          row.div.children(
            Day(row, words, words.format.dayOf(placedAt)),
            " ",
            row.time.attr("datetime", DateTime.formatIso(placedAt)).children(words.format.time(placedAt)),
          ),
      };
      const payment: Column<StaffOrderEntry, never> = {
        name: own.orders.payment,
        cell: (row, order) => {
          const state = paymentOf(order);
          return state === "none" ? null : row.span.class("short").children(own.orders.payments[state]);
        },
      };
      const label: Column<StaffOrderEntry, never> = {
        name: own.order.label,
        cell: (row, order) => LabelTag(row, order.label),
      };

      const adding = {
        label: titles.NewOrder,
        href:
          search.customerId === undefined
            ? StaffRoute.Orders.href({ search: { ...Struct.omit(search, ["form", "saving"]), edit: "new" } })
            : StaffRoute.NewOrder.href({ params: { id: search.customerId } }),
      };
      /** Nothing of the queue is there, and nothing is open that was just done. */
      const isBare =
        isQueue &&
        search.open === undefined &&
        search.before === undefined &&
        Option.exists(AsyncResult.value(h.queries.orders), ({ entries }) => Array.isReadonlyArrayEmpty(entries));

      const shared = {
        label: titles.Orders,
        name: ({ number }: StaffOrderEntry) => number,
        sorting,
        first: { name: titles.Order },
        empty: isQueue && !isNarrowed ? own.orders.allDone : common.notFound,
      };

      return Page(h, {
        props: { title: titles.Orders },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                (!isBare || isNarrowed) && Opening(h, { props: { ...adding, icon: "add", look: "side" } }),
                !isQueue &&
                  LinkButton(h, {
                    label: texts.reports.exports.export,
                    icon: "download",
                    look: "side",
                    href: addressIn(
                      visit.site,
                      addresses.staffOrders.file({ query: Struct.omit(filter, ["before", "order"]) }),
                    ),
                  }).attrs({ rel: "external", download: "" }),
                !isQueue &&
                  mayLabel &&
                  LinkButton(h, {
                    label: own.labels.title,
                    look: "side",
                    href: StaffRoute.Orders.href({
                      search: { ...Struct.omit(search, ["edit", "saving"]), form: "labels" },
                    }),
                  }),
              ],
            }),
            ForWhom(h, { props: { of: "NewOrder", isOpen: search.edit === "new" } }),
            Front(h, {
              key: "labels",
              props: { name: "form", title: isLabelling ? own.labels.title : null },
              slots: {
                form:
                  isLabelling &&
                  OrderLabels(h, {
                    props: { labels, back: StaffRoute.Orders.href({ search: Struct.omit(search, ["form"]) }) },
                  }),
              },
            }),
            SavedViews(h, {
              props: {
                label: own.state,
                tabs: stateViews(words, {
                  names: {
                    pending: states.pending,
                    failed: states.failed,
                    unpaid: states.unpaid,
                    cancelled: states.cancelled,
                  },
                  counts: Option.getOrElse(counts, () => ({})),
                  all: Option.getOrUndefined(Option.map(counts, Struct.get("all"))),
                  now: search.status,
                  href: (status) =>
                    StaffRoute.Orders.href({
                      search: {
                        ...Struct.omit(search, ["before", "edit", "form", "open", "saving", "status"]),
                        ...(status && { status }),
                      },
                    }),
                }),
                list: "Orders",
                asked: { _tag: "Orders", filter: Struct.omit(filter, ["before"]) },
                parts,
                saving: search.saving,
              },
            }),
            Loaded(h, words, h.queries.orders, ({ entries, next }) => {
              const several = {
                rows: entries,
                name: ({ number }: StaffOrderEntry) => number,
                actions: (chosen: ReadonlyArray<StaffOrderEntry>) => [
                  Array.isReadonlyArrayNonEmpty(chosen) &&
                    OrdersActions(h, { props: { route: h.props.route, chosen, labels } }),
                ],
              };
              const pager = Pager(h, words, search.before, next ?? undefined, (more) =>
                StaffRoute.Orders.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
              );
              const selection = Selection(
                h,
                texts,
                [search.customerId, search.network === undefined ? undefined : "network"],
                StaffRoute.Orders.href({ search: Struct.omit(filter, ["before", "customerId", "network"]) }),
              );
              if (!isQueue) {
                return h.div.class("stack").children(
                  filters,
                  selection,
                  Several(
                    h,
                    words,
                    several,
                    List(h, words, {
                      ...shared,
                      rows: entries,
                      href: ({ id }) => StaffRoute.Order.href({ params: { id } }),
                      columns: [
                        {
                          name: titles.Customer,
                          by: "customer",
                          cell: (row, { customer, placedBy }) =>
                            row.div.children(
                              CustomerLink(row, words, visit, customer),
                              // Most customers place their orders themselves.
                              placedBy !== null &&
                                placedBy.as !== "owner" &&
                                row.div.class("faint small").children(own.orders.placers[placedBy.as](placedBy.name)),
                            ),
                        },
                        contents,
                        placed,
                        {
                          name: own.state,
                          cell: (row, { state }) =>
                            state === "failed" || state === "unpaid"
                              ? Status(row, state === "failed" ? "bad" : "warn", states[state])
                              : OrderBadge(row, words, state),
                        },
                        ...(hasLabels ? [label] : []),
                        payment,
                        {
                          name: document.total,
                          by: "total",
                          isNumber: true,
                          cell: (_, { total }) => words.format.money(total),
                        },
                      ],
                    }),
                  ),
                  pager,
                );
              }
              if (isBare) {
                return h.div.class("stack").children(
                  filters,
                  selection,
                  Empty(h, {
                    text: shared.empty,
                    // The way to a new order is not what whoever looks for one of those that wait needs.
                    add: isNarrowed ? null : { ...adding, look: "main" },
                  }),
                );
              }
              const open = search.open ?? Option.getOrNull(Option.map(Array.head(entries), Struct.get("id")));
              const place = Array.findFirstIndex(entries, ({ id }) => id === open);
              const idAt = (index: number) => Option.getOrNull(Option.map(Array.get(entries, index), Struct.get("id")));
              return Panes(h, {
                isEarly: true,
                isOffered: search.open === undefined,
                back: { label: own.orders.back, href: StaffRoute.Orders.href({ search: filter }) },
                none: own.orders.allDone,
                list: (isWide) =>
                  h.div.class("stack").children(
                    filters,
                    selection,
                    Several(
                      h,
                      words,
                      several,
                      List(h, words, {
                        ...shared,
                        rows: entries,
                        href: ({ id }) => StaffRoute.Orders.href({ search: { ...filter, open: id } }),
                        open: isWide ? open : undefined,
                        title: ({ number }) => own.order.title(number),
                        about: (row, order) => {
                          const state = paymentOf(order);
                          return [
                            row.div
                              .class("faint small")
                              .children(
                                Array.join(
                                  [
                                    order.customer.name,
                                    contentsName(words, order.contents),
                                    ...(state === "none" ? [] : [own.orders.payments[state]]),
                                  ],
                                  " · ",
                                ),
                              ),
                            ...(order.label === null ? [] : [row.div.children(LabelTag(row, order.label))]),
                          ];
                        },
                        columns: [
                          {
                            name: document.total,
                            by: "total",
                            cell: (_, { total }) => words.format.money(total),
                          },
                        ],
                      }),
                    ),
                    pager,
                  ),
                entry: OrderWork(h, {
                  props: {
                    id: open,
                    ...(isOrderForm(search.form) ? { form: search.form } : {}),
                    queue: {
                      search: filter,
                      // One that is gone from the queue is followed by the first of those that still wait.
                      previous: Option.match(place, { onNone: () => null, onSome: (index) => idAt(index - 1) }),
                      next: idAt(Option.match(place, { onNone: () => 0, onSome: Number.increment })),
                    },
                  },
                }),
              });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListOrders.layer, ListLabels.layer, CountOrders.layer, PatchAddress.layer]));
