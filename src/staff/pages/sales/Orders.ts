/** What customers have ordered. Those that wait are a queue, with the order that comes next beside it. */
import { Array, Number, Option, Schema, Stream, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { early, opening, Panes } from "#components/Panes";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Day, Pager } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { OrderSequence, PaymentState, type StaffOrderEntry, type StaffOrderFilter } from "#domain/Orders";
import { OrderStatus } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { LabelTag, ListLabels } from "./Labels.ts";
import { AcceptOrders, CancelOrders, RejectOrders, RemoveOrders } from "./ManyOrders.ts";
import { OrderWork, refetchInterval } from "./OrderWork.ts";

class ListOrders extends UiHttpApi.QueryService<ListOrders>()("staff/ListOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
  refetchInterval,
}) {}

/** Of those that wait, whoever has waited longest comes first, unless someone asks for another order. */
const filterOf = (search: Extract<StaffRoute, { readonly _tag: "Orders" }>["search"]): StaffOrderFilter => {
  const filter = Struct.omit(search, ["edit", "form", "open", "saving"]);
  return filter.status === "pending" && filter.order === undefined
    ? { ...filter, order: { by: "placed", isDescending: false } }
    : filter;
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
    counts: { query: GetCounts, args: () => ({}) },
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
      const parts = [
        FilterText({ label: own.orders.search, name: "search", value: search.search }),
        FilterChoice({
          label: own.state,
          name: "status",
          value: search.status,
          options: Array.map(OrderStatus.literals, (value) => ({ value, label: vocabulary.orderStatus[value] })),
        }),
        FilterChoice({
          label: own.orders.payment,
          name: "payment",
          value: search.payment,
          options: Array.map(PaymentState.literals, (value) => ({ value, label: own.orders.payments[value] })),
        }),
        ...(Array.isReadonlyArrayNonEmpty(labels)
          ? [
              FilterChoice({
                label: own.order.label,
                name: "labelId",
                value: search.labelId,
                options: Array.map(labels, ({ id, name }) => ({ value: id, label: name })),
              }),
            ]
          : []),
      ];
      const filters = Loaded(h, words, h.queries.labels, () =>
        Filter(
          h,
          ...parts,
          FilterOrder(sorting, { customer: titles.Customer, placed: own.orderedOn, total: document.total }),
        ),
      );

      const actions = (chosen: ReadonlyArray<StaffOrderEntry>) => {
        const subject = Array.map(chosen, Struct.get("id"));
        const { deeds, questions, removeHint, withdrawHint } = own.orders;
        const isWithdrawn = Array.every(chosen, ({ status }) => status === "cancelled" || status === "fraud");
        return [
          !isWithdrawn && AcceptOrders(h, { props: { subject, label: deeds.accept, look: "main" } }),
          visit.sees("Mailings") &&
            LinkButton(h, {
              label: own.writeToCustomers,
              href: StaffRoute.Mailings.href({ search: { orders: subject } }),
            }),
          !isWithdrawn &&
            CancelOrders(h, {
              props: {
                subject,
                label: deeds.cancelled,
                doubt: { question: questions.cancelled, consequence: withdrawHint },
              },
            }),
          !isWithdrawn &&
            RejectOrders(h, {
              props: {
                subject,
                label: deeds.fraud,
                look: "bad",
                doubt: { question: questions.fraud, consequence: withdrawHint },
              },
            }),
          isWithdrawn &&
            RemoveOrders(h, {
              props: {
                subject,
                label: deeds.remove,
                doubt: { question: questions.remove, consequence: removeHint },
              },
            }),
        ];
      };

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
            Heading(h, page.title(h.h1), {
              label: titles.NewOrder,
              isSide: isQueue,
              href:
                search.customerId === undefined
                  ? StaffRoute.Orders.href({ search: { ...Struct.omit(search, ["form", "saving"]), edit: "new" } })
                  : StaffRoute.NewOrder.href({ params: { id: search.customerId } }),
            }),
            ForWhom(h, { props: { of: "NewOrder", isOpen: search.edit === "new" } }),
            SavedViews(h, {
              props: {
                label: own.state,
                tabs: stateViews(words, {
                  names: { pending: vocabulary.orderStatus.pending },
                  counts: Option.match(AsyncResult.value(h.queries.counts), {
                    onNone: () => ({}),
                    onSome: ({ pendingOrders }) => ({ pending: pendingOrders }),
                  }),
                  now: search.status,
                  href: (status) => StaffRoute.Orders.href({ search: status === undefined ? {} : { status } }),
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
                actions:
                  (visit.may("orders.change") || visit.may("orders.delete") || visit.sees("Mailings")) && actions,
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
                        {
                          name: own.orderedOn,
                          by: "placed",
                          cell: (row, { placedOn }) => Day(row, words, placedOn),
                        },
                        {
                          name: titles.Invoice,
                          cell: (row, { invoice }) =>
                            invoice === null ? null : InvoiceLink(row, words, visit, invoice),
                        },
                        {
                          name: own.orders.provider,
                          cell: (_, { gateway }) => (gateway === null ? null : moduleName(gateway, words.naming)),
                        },
                        {
                          name: own.state,
                          cell: (row, { label, status }) =>
                            row.div.class("row").children(OrderBadge(row, words, status), LabelTag(row, label)),
                        },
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
                        columns: [
                          {
                            name: titles.Customer,
                            by: "customer",
                            cell: (_, { customer }) => customer.name,
                          },
                          {
                            name: own.orderedOn,
                            by: "placed",
                            cell: (row, { placedOn }) => Day(row, words, placedOn),
                          },
                          { name: own.order.label, cell: (row, { label }) => LabelTag(row, label) },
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
                    ...(search.form === undefined ? {} : { form: search.form }),
                    queue: {
                      search: filter,
                      // One that is gone from the queue is followed by the first of those that still wait.
                      previous: Option.match(place, { onNone: () => null, onSome: (index) => idAt(index - 1) }),
                      next: idAt(Option.match(place, { onNone: () => 0, onSome: Number.increment })),
                      place: Option.match(place, {
                        onNone: () => null,
                        onSome: (index) => ({ at: index + 1, of: entries.length }),
                      }),
                    },
                  },
                }),
              });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListOrders.layer, ListLabels.layer, GetCounts.layer, PatchAddress.layer]));
