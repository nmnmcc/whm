/**
 * The work on one order: what it is, what is worth a look, and what can be
 * done. It is a page of its own and stands beside the queue, where the next
 * order takes its place once one is done. Then it stays the same part of the
 * page, so that whoever presses its keys or buttons goes on from there.
 */
import { Array, Effect, Option, Schema, Stream } from "effect";
import { IpNetwork } from "effect/net";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, Subscription, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button, IconButton, LinkButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Front } from "#components/Front";
import type { IconName } from "#components/Icon";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Menu, MenuButton, MenuPart } from "#components/Menu";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Day, Empty, Facts } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { BlockInput } from "#domain/Blocks";
import { OrderId } from "#domain/Ids";
import { networkOfVisitor } from "#domain/Network";
import { type Acceptance, StaffOrderFilter, type StaffOrderView, WithdrawnStatus } from "#domain/Orders";
import { moduleName } from "#localization/Cells";

import { commands, outside, queries, removals } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { OrderForm, StaffRoute } from "../../routes.ts";
import { taken } from "../../Taken.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { RetryButton } from "../logs/Retry.ts";
import { TroubleText } from "../logs/TroubleText.ts";
import { LabelTag } from "./Labels.ts";
import { AcceptOrder, Ending, OrderForms } from "./OrderForms.ts";
import { Fates, Items, Signals } from "./OrderParts.ts";

const group = "staffOrders";

/** Customers order at any time, and colleagues work on the same orders. */
export const refetchInterval = "30 seconds";

class GetOrder extends UiHttpApi.QueryService<GetOrder>()("staff/GetOrder", {
  ...queries,
  group,
  endpoint: "get",
  refetchInterval,
}) {}
class LookUpNames extends UiHttpApi.QueryService<LookUpNames>()("staff/LookUpNames", {
  ...outside,
  group,
  endpoint: "names",
}) {}
class ReopenOrder extends UiHttpApi.CommandService<ReopenOrder>()("staff/ReopenOrder", {
  ...commands,
  group,
  endpoint: "reopen",
}) {}
class RemoveOrder extends UiHttpApi.CommandService<RemoveOrder>()("staff/RemoveOrder", {
  ...removals,
  group,
  endpoint: "remove",
}) {}
class BlockVisitor extends UiHttpApi.CommandService<BlockVisitor>()("staff/BlockVisitor", {
  ...commands,
  group: "setup",
  endpoint: "addBlock",
}) {}

/** An order, and where to go on without it. */
const Subject = Schema.Struct({ id: OrderId, onward: Schema.String });
type Subject = typeof Subject.Type;

const about = ({ id }: Pick<Subject, "id">) => ({ params: { id } });

const OrderMenu = More.make("OrderMenu", Subject, {
  ...watching(({ id }: Subject) => ({ _tag: "Order", id })),
  reopen: More.doing({ command: ReopenOrder, args: about, needs: "orders.change" }),
  remove: More.doing({
    command: RemoveOrder,
    args: about,
    needs: "orders.delete",
    backTo: ({ onward }: Subject) => onward,
  }),
});

/** What can be done about the address that an order came from. */
const VisitorMenu = More.make("VisitorMenu", BlockInput, {
  block: More.doing({
    command: BlockVisitor,
    args: (payload: BlockInput) => ({ payload }),
    needs: "settings.change",
  }),
});

const Message = UiSchema.TaggedEnum({
  Accepted: { isEverything: Schema.Boolean },
  Began: { form: OrderForm },
  Turned: { to: Schema.Literals(["next", "previous"]) },
  Done: { id: OrderId, number: Schema.String, ...Ending.fields },
  Failed: { failure: Failure },
  /** A form that leaves the order where it is. */
  Finished: {},
  TookBack: {},
  Reopened: { id: OrderId },
  Rested: {},
});

const { Order: address, Orders: list } = Router.navigable(StaffRoute);

/** Accepts an order with everything in it, whether its time has come or not. */
const everything = ({ waiting }: StaffOrderView): Acceptance => ({
  services: Array.map(waiting.services, ({ id, server, username }) => ({
    id,
    isSetUp: true,
    isWelcomed: true,
    serverId: server?.id ?? null,
    username,
  })),
  domains: Array.map(waiting.domains, ({ id, registrar }) => ({ id, isOrdered: true, registrar })),
});

const waitingIn = ({ waiting }: StaffOrderView) => [...waiting.services, ...waiting.domains];

const isWithdrawn = Schema.is(WithdrawnStatus);

/** What is told of one order takes the place of what was told of the one before. */
const toast = "order";

/**
 * Whether an order can be accepted at this moment. While one is being accepted, and when the next has only just taken its
 * place, whoever presses twice would accept one that they have not seen.
 */
const Pace = Schema.Literals(["ready", "underway", "resting"]);

/** The queue with an order open in it, if there is one. */
const showing = (queue: { readonly search: StaffOrderFilter } | null, open: OrderId | null) => ({
  ...queue?.search,
  ...(open === null ? {} : { open }),
});

export const OrderWork = Html.component({
  name: "OrderWork",
  props: Schema.Struct({
    /** The order. Nothing, if the queue has none. */
    id: Schema.NullOr(OrderId),
    form: Schema.optionalKey(OrderForm),
    /** The queue that it stands beside, and what comes before and after it there. */
    queue: Schema.NullOr(
      Schema.Struct({
        search: StaffOrderFilter,
        previous: Schema.NullOr(OrderId),
        next: Schema.NullOr(OrderId),
        /** Which one of how many it is, unless it has left the queue. */
        place: Schema.NullOr(Schema.Struct({ at: Schema.Int, of: Schema.Int })),
      }),
    ),
  }),
  model: Schema.Struct({
    /** Whether the other ways to accept are shown. */
    pace: Pace,
    /** What can be taken back. */
    last: Schema.NullOr(OrderId),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights },
  queries: {
    order: { query: GetOrder, args: ({ props: { id } }) => (id === null ? undefined : { params: { id } }) },
    /** The one that comes next is there before anybody asks for it. */
    ahead: {
      query: GetOrder,
      args: ({ props: { queue } }) =>
        queue === null || queue.next === null ? undefined : { params: { id: queue.next } },
    },
    watched: { query: ListWatched, args: () => ({}) },
    names: { query: LookUpNames, args: ({ props: { id } }) => (id === null ? undefined : { params: { id } }) },
  },
})
  .make({
    init: () => ({ pace: "ready", last: null }),
    update: ($, message) => {
      const { model } = $;
      const { form: shown, id, queue } = $.props;
      const { rights, texts, words } = $.reads;
      const own = texts.sales.order;
      const order = Option.getOrNull(AsyncResult.value($.queries.order));
      const isWaiting = order !== null && order.id === id && order.status === "pending" && rights.may("orders.change");

      /** Shows an order of the queue. The way back leads out of the queue, and not through all that was looked at. */
      const goTo = (open: OrderId | null) => list.replace({ search: showing(queue, open) }).pipe(Command.asNoop);
      /** Opens a form in front of the order, or closes it. */
      const put = (which?: OrderForm) => {
        const form = which === undefined ? {} : { form: which };
        return (
          queue === null
            ? id === null
              ? list.push()
              : address.push({ params: { id }, search: form })
            : list.push({ search: { ...queue.search, ...(id === null ? {} : { open: id }), ...form } })
        ).pipe(Command.asNoop);
      };
      const ready = { ...model, pace: Pace.make("ready") };
      const goOn = queue === null ? null : goTo(queue.next ?? queue.previous);

      const accept = (isEverything: boolean) => {
        if (!isWaiting || model.pace !== "ready") return model;
        const { number } = order;
        const begins = Array.some(waitingIn(order), ({ waitsFor }) => isEverything || waitsFor === "acceptance");
        return $.set({ ...model, pace: "underway" }).run(
          AcceptOrder.make({
            params: { id: order.id },
            payload: isEverything ? everything(order) : { services: [], domains: [] },
          }).pipe(
            Command.match({
              onSuccess: () => Message.Done({ id: order.id, number, deed: "accepted", isUndoable: !begins }),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        );
      };

      return Message.match(message, {
        Accepted: ({ isEverything }) => accept(isEverything),
        Began: ({ form }) => (isWaiting ? $.run(put(form)) : model),
        Turned: ({ to }) => (queue === null || queue[to] === null ? model : $.run(goTo(queue[to]))),
        Done: ({ deed, id: done, isUndoable, number }) => {
          const said = own.told[deed](number);
          const next = $.set({ pace: "resting", last: isUndoable ? done : null }).send(
            ToastProvider,
            isUndoable ? undoable(words, toast, said) : told(said),
          );
          // Whoever has gone on meanwhile stays where they are.
          if (done !== id) return next;
          return goOn === null ? (shown === undefined ? next : next.run(put())) : next.run(goOn);
        },
        Rested: () => ready,
        Failed: ({ failure }) => $.set(ready).send(ToastProvider, told(explain(failure, words))),
        Finished: () => $.run(put()),
        TookBack: () => {
          const { last } = model;
          return last === null
            ? model
            : $.set({ ...model, last: null }).run(
                ReopenOrder.make(about({ id: last })).pipe(
                  Command.match({
                    onSuccess: () => Message.Reopened({ id: last }),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              );
        },
        Reopened: ({ id: again }) => {
          const next = $.set(model).send(ToastProvider, told(words.messages.common.undone));
          return queue === null ? next : next.run(goTo(again));
        },
      });
    },
    subscriptions: ({ model: { pace }, props: { id, queue } }) => [
      undone(toast, () => Message.TookBack()),
      pace === "resting" &&
        Subscription.make("resting", id, () =>
          Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), Message.Rested())),
        ),
      HtmlSubscription.shortcuts([
        { key: "a", message: Message.Accepted({ isEverything: false }) },
        { key: "c", message: Message.Began({ form: "cancel" }) },
        { key: "f", message: Message.Began({ form: "fraud" }) },
        ...(queue === null
          ? []
          : [
              { key: "j", message: Message.Turned({ to: "next" }), repeat: true },
              { key: "k", message: Message.Turned({ to: "previous" }), repeat: true },
            ]),
      ]),
    ],
    view: (h) => {
      const { rights, texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { catalog, sales, titles } = texts;
      const { order: own, orders } = sales;
      const { form, id, queue } = h.props;
      const mayChange = rights.may("orders.change");
      const names = Option.getOrElse(AsyncResult.value(h.queries.names), Array.empty);

      if (id === null) return Empty(h, { text: orders.allDone });

      const at = (which?: OrderForm) => {
        const search = which === undefined ? {} : { form: which };
        return queue === null
          ? StaffRoute.Order.href({ params: { id }, search })
          : StaffRoute.Orders.href({ search: { ...queue.search, open: id, ...search } });
      };

      const accepting = (order: StaffOrderView) => {
        const waiting = waitingIn(order);
        const ways = h.id("ways");
        const looks = { label: orders.deeds.accept, onPress: Message.Accepted({ isEverything: false }) };
        return h.div
          .key("accept")
          .attrs({ role: "group", "aria-label": own.accept, "aria-keyshortcuts": "a" })
          .children(
            Array.isReadonlyArrayEmpty(waiting)
              ? Button(h, { ...looks, look: "main" })
              : h.div.class("split").children(
                  Button(h, { ...looks, look: "main" }),
                  Menu(h, {
                    props: { id: ways, label: own.ways.title, icon: "down" },
                    slots: {
                      button: null,
                      entries: MenuPart(
                        h,
                        null,
                        Array.some(waiting, ({ waitsFor }) => waitsFor !== "acceptance") &&
                          MenuButton(h, {
                            menu: ways,
                            label: own.ways.everything,
                            icon: "check",
                            onPress: Message.Accepted({ isEverything: true }),
                          }),
                        MenuButton(h, {
                          menu: ways,
                          label: own.ways.choose,
                          icon: "settings",
                          onPress: Message.Began({ form: "accept" }),
                        }),
                      ),
                    },
                  }),
                ),
          );
      };

      const more = ({ domains, number, services, status }: StaffOrderView) =>
        OrderMenu(h, {
          props: {
            subject: {
              id,
              onward: StaffRoute.Orders.href({ search: showing(queue, queue?.next ?? queue?.previous ?? null) }),
            },
            entries: [
              mayChange &&
                status === "pending" && {
                  label: own.fraud,
                  icon: "shield",
                  href: at("fraud"),
                  shortcut: "f",
                  isBad: true,
                },
              mayChange && status === "active" && { label: own.cancel, icon: "close", href: at("cancel"), isBad: true },
              mayChange && status === "active" && { label: own.fraud, icon: "shield", href: at("fraud"), isBad: true },
              mayChange && { label: own.label, icon: "coupon", href: at("label") },
              watchEntryOf(texts, h.queries.watched, id),
              mayChange &&
                visit.may("billing") &&
                Array.isReadonlyArrayNonEmpty(services) && {
                  label: titles.Affiliate,
                  icon: "handshake",
                  href: at("affiliate"),
                },
              // An order that only renews or changes something is over together with its invoice.
              status !== "pending" &&
                !(isWithdrawn(status) && services.length + domains.length === 0) && {
                  name: "reopen",
                  label: own.reopen,
                  icon: "undo",
                  doubt: { question: own.reopenQuestion(number), consequence: own.reopenConsequence },
                },
              isWithdrawn(status) && {
                name: "remove",
                label: own.remove,
                icon: "delete",
                isBad: true,
                doubt: { question: own.removeQuestion(number), consequence: own.removeConsequence },
              },
            ],
          },
        });

      /** The address from which it was ordered, with what can be done about it. */
      const visitor = ({ ip, number }: StaffOrderView) =>
        Option.match(Option.flatMap(Option.fromNullOr(ip), networkOfVisitor), {
          onNone: () => null,
          onSome: (network) =>
            h.div.class("row").children(
              ip,
              VisitorMenu(h, {
                props: {
                  subject: { network, reason: own.title(number), until: null },
                  label: own.visitor.title,
                  entries: [
                    {
                      label: own.visitor.orders,
                      icon: "domain",
                      href: StaffRoute.Orders.href({ search: { network } }),
                    },
                    {
                      name: "block",
                      label: own.visitor.block,
                      icon: "lock",
                      isBad: true,
                      doubt: {
                        question: own.visitor.question(IpNetwork.format(network)),
                        consequence: own.visitor.consequence,
                      },
                      success: own.visitor.blocked,
                    },
                  ],
                },
              }),
            ),
        });

      /** Where it comes from. */
      const source = (order: StaffOrderView) =>
        Part(
          h,
          { title: own.source },
          Facts(h, [
            [words.messages.entrance.signIn.email, order.email],
            [orders.placedBy, order.placedBy === null ? null : orders.placers[order.placedBy.as](order.placedBy.name)],
            [sales.ip, visitor(order)],
            [
              titles.Promotion,
              order.promotion === null
                ? null
                : own.promotion({
                    code: order.promotion.code,
                    taken: taken(words, catalog, [order.total.currency], order.promotion.discount),
                  }),
            ],
            [titles.Affiliate, order.affiliate === null ? null : CustomerLink(h, words, visit, order.affiliate)],
          ]),
        );

      /** What one has to know before accepting it. */
      const aside = (order: StaffOrderView) =>
        [
          source(order),
          order.notes !== "" && Part(h, { title: own.notes }, h.p.class("written").children(order.notes)),
          CustomerBeside(h, { props: { customer: order.customer } }),
        ] as const;

      const failed = ({ failures }: StaffOrderView) =>
        Array.isReadonlyArrayNonEmpty(failures) &&
        Part(
          h,
          { title: own.failed },
          ...Array.map(failures, (failure) =>
            h.div
              .key(failure.id)
              .class("notice notice-bad stack stack-s")
              .children(
                h.strong(failure.subject),
                TroubleText(h, { texts, words }, failure.trouble),
                RetryButton(h, { key: failure.id, props: { subject: failure.id, label: common.retry } }),
              ),
          ),
        );

      /** The forms in front of it. One for which it is too late is not there. */
      const front = (order: StaffOrderView) => {
        const isOffered =
          form !== undefined &&
          mayChange &&
          (form === "accept"
            ? order.status === "pending"
            : form === "cancel" || form === "fraud"
              ? !isWithdrawn(order.status)
              : true);
        const titleOf = {
          accept: own.accept,
          cancel: own.cancel,
          fraud: own.fraud,
          label: own.label,
          affiliate: titles.Affiliate,
        };
        return Front(h, {
          key: "form",
          props: { name: "form", title: isOffered ? own.about({ deed: titleOf[form], order: order.number }) : null },
          slots: {
            form: isOffered
              ? OrderForms(h, {
                  key: form,
                  props: { order, form, back: at() },
                  onEmit: {
                    Ended: ({ deed, isUndoable }) =>
                      Message.Done({ id: order.id, number: order.number, deed, isUndoable }),
                    Finished: () => Message.Finished(),
                  },
                })
              : null,
          },
        });
      };

      const head = <Title extends View.Children<typeof Message.Type>[number]>(order: StaffOrderView, title: Title) => ({
        title,
        state: h.span.class("row").children(OrderBadge(h, words, order.status), LabelTag(h, order.label)),
        actions: [
          mayChange && order.status === "pending" && accepting(order),
          mayChange &&
            order.status === "pending" &&
            LinkButton(h, { label: orders.deeds.cancelled, href: at("cancel") }).attr("aria-keyshortcuts", "c"),
          more(order),
        ],
        figures: Figures(h, [
          [titles.Customer, CustomerLink(h, words, visit, order.customer)],
          [sales.orderedOn, Day(h, words, order.placedOn)],
          [titles.Invoice, order.invoice === null ? null : InvoiceLink(h, words, visit, order.invoice)],
          [orders.provider, order.gateway === null ? null : moduleName(order.gateway, words.naming)],
          [words.messages.document.total, words.format.money(order.total)],
        ]),
      });

      const parts = (order: StaffOrderView) => [
        failed(order),
        (order.status === "pending" || Array.isReadonlyArrayNonEmpty(order.signals)) && Signals(h, h.reads, order),
        order.status === "pending" && Fates(h, h.reads, order),
        Items(h, h.reads, order, names),
      ];

      /** The keys, for whoever has some. Screen readers hear of them at what they do. */
      const keys = (isPending: boolean) =>
        h.p
          .class("keys")
          .attr("aria-hidden", "true")
          .children(
            ...Array.flatMap(
              [
                ...(isPending && mayChange
                  ? [
                      ["A", orders.deeds.accept],
                      ["C", orders.deeds.cancelled],
                      ["F", orders.deeds.fraud],
                    ]
                  : []),
                ...(queue === null
                  ? []
                  : [
                      ["J", own.next],
                      ["K", own.previous],
                    ]),
              ],
              ([key, does]) => [h.span.key(`${key}`).children(h.kbd(key), " ", does)],
            ),
          );

      if (queue === null) {
        return LoadedPage(h, words, h.queries.order, (order) =>
          Page(h, {
            props: { title: own.title(order.number) },
            view: (page) =>
              h.div.class("as-is").children(
                Detail(
                  h,
                  {
                    ...head(order, page.title(h.h1)),
                    notices: [order.status === "pending" && keys(true)],
                    aside: aside(order),
                  },
                  ...parts(order),
                ),
                front(order),
              ),
          }),
        );
      }

      const turning = (to: "next" | "previous", icon: IconName, key: string) =>
        IconButton(h, {
          icon,
          label: own[to],
          isOff: queue[to] === null,
          onPress: Message.Turned({ to }),
        }).attr("aria-keyshortcuts", key);

      return h.article.class("stack stack-l").children(
        h.div
          .key("turning")
          .class("row turning")
          .children(
            turning("previous", "up", "k"),
            turning("next", "down", "j"),
            queue.place !== null &&
              h.span
                .class("faint")
                .children(
                  own.place({ at: words.format.number(queue.place.at), of: words.format.number(queue.place.of) }),
                ),
            keys(Option.exists(AsyncResult.value(h.queries.order), ({ status }) => status === "pending")),
          ),
        Loaded(h, words, h.queries.order, (order) =>
          h.div.class("as-is").children(
            Detail(
              h,
              {
                ...head(
                  order,
                  h.h2(
                    h.a
                      .attr("href", StaffRoute.Order.href({ params: { id: order.id } }))
                      .children(own.title(order.number)),
                  ),
                ),
                aside: aside(order),
              },
              ...parts(order),
            ),
            front(order),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetOrder.layer,
      ListWatched.layer,
      WatchRecord.layer,
      LookUpNames.layer,
      ReopenOrder.layer,
      RemoveOrder.layer,
      BlockVisitor.layer,
      AcceptOrder.layer,
    ]),
  );
