/**
 * The work on one order: what it is, what there is to know of it, and what can
 * be done. It is a page of its own and stands beside the queue, where it stays
 * once it is done, so that everybody sees what came of it.
 */
import { Array, Option, Schema, Struct } from "effect";
import { IpNetwork } from "effect/net";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button, LinkButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Menu, MenuButton, MenuPart } from "#components/Menu";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Detail, Figures, Head, Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Day, Empty, Facts, Moment } from "#components/Show";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { BlockInput } from "#domain/Blocks";
import { OrderId } from "#domain/Ids";
import { networkOfVisitor } from "#domain/Network";
import { type Acceptance, paymentOf, StaffOrderFilter, type StaffOrderView, WithdrawnStatus } from "#domain/Orders";
import { moduleName, paymentName } from "#localization/Cells";

import { commands, outside, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { History } from "../../History.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { OrderForm, StaffRoute } from "../../routes.ts";
import { taken } from "../../Taken.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { RetrySomeButton } from "../logs/Retry.ts";
import { LabelTag } from "./Labels.ts";
import { OrderCourse } from "./OrderCourse.ts";
import { AcceptOrder, Ending, OrderForms } from "./OrderForms.ts";
import { Checks, Items, StateBadge } from "./OrderParts.ts";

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
  ...commands,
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
      }),
    ),
  }),
  model: Schema.Struct({
    /** Whether it is being accepted, which happens once however often somebody presses. */
    isUnderway: Schema.Boolean,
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
    /** Where its names lead is worth a look before it is accepted. */
    names: {
      query: LookUpNames,
      args: ({ props: { id }, queries: { order } }) => {
        const found = Option.getOrNull(AsyncResult.value(order));
        return id !== null && found?.id === id && found.status === "pending" ? { params: { id } } : undefined;
      },
    },
  },
})
  .make({
    init: () => ({ isUnderway: false, last: null }),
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

      const accept = (isEverything: boolean) => {
        if (!isWaiting || model.isUnderway) return model;
        const { number } = order;
        const begins = Array.some(waitingIn(order), ({ waitsFor }) => isEverything || waitsFor === "acceptance");
        return $.set({ ...model, isUnderway: true }).run(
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
          const next = $.set({ isUnderway: false, last: isUndoable ? done : null }).send(
            ToastProvider,
            isUndoable ? undoable(words, toast, said) : told(said),
          );
          // Whoever has gone on meanwhile stays where they are.
          return done !== id || shown === undefined ? next : next.run(put());
        },
        Failed: ({ failure }) =>
          $.set({ ...model, isUnderway: false }).send(ToastProvider, told(explain(failure, words))),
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
    subscriptions: ({ props: { queue } }) => [
      undone(toast, () => Message.TookBack()),
      HtmlSubscription.shortcuts([
        { key: "a", message: Message.Accepted({ isEverything: false }) },
        { key: "r", message: Message.Began({ form: "refuse" }) },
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
      const none = h.span.class("faint").children("–");

      if (id === null) return Empty(h, { text: orders.allDone });

      const { write } = texts.customers.customer;
      const writing = StaffRoute.Mailings.href({ search: { orders: [id] } });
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
              mayChange && status === "active" && { label: own.cancel, icon: "close", href: at("refuse"), isBad: true },
              mayChange && { label: own.label, icon: "coupon", href: at("label") },
              watchEntryOf(texts, h.queries.watched, id),
              // On its own page an accepted order has a button for that.
              visit.sees("Mailings") &&
                (queue !== null || status === "pending") && { label: write, icon: "mail", href: writing },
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
            [orders.placedBy, order.placedBy === null ? none : orders.placers[order.placedBy.as](order.placedBy.name)],
            [sales.ip, visitor(order) ?? none],
            [
              titles.Promotion,
              order.promotion === null
                ? none
                : own.promotion({
                    code: order.promotion.code,
                    taken: taken(words, catalog, [order.total.currency], order.promotion.discount),
                  }),
            ],
            [titles.Affiliate, order.affiliate === null ? none : CustomerLink(h, words, visit, order.affiliate)],
            [own.label, order.label === null ? none : LabelTag(h, order.label)],
          ]),
        );

      const notesOf = ({ notes }: StaffOrderView) =>
        notes !== "" && Part(h, { title: own.notes }, h.p.class("written").children(notes));

      /** What else is known of it, for which the queue has no room. */
      const aside = (order: StaffOrderView) =>
        [source(order), notesOf(order), CustomerBeside(h, { props: { customer: order.customer } })] as const;

      /** Has all of it done again that a server or a registrar did not do. */
      const again = ({ failures, status }: StaffOrderView) => {
        const ids = Array.map(failures, Struct.get("id"));
        return (
          Array.isReadonlyArrayNonEmpty(ids) &&
          RetrySomeButton(h, {
            props: { subject: { ids }, label: common.retry, look: status === "pending" ? "side" : "main" },
          })
        );
      };

      /** The forms in front of it. One for which it is too late is not there. */
      const front = (order: StaffOrderView) => {
        const isOffered =
          form !== undefined &&
          mayChange &&
          (form === "accept" ? order.status === "pending" : form === "refuse" ? !isWithdrawn(order.status) : true);
        const titleOf = {
          accept: own.accept,
          refuse: order.status === "pending" ? own.refuse : own.cancel,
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

      const head = (order: StaffOrderView) => ({
        state: h.span
          .class("row")
          .children(StateBadge(h, h.reads, order.state), queue !== null && LabelTag(h, order.label)),
        actions: [
          mayChange && order.status === "pending" && accepting(order),
          again(order),
          mayChange &&
            order.status === "pending" &&
            LinkButton(h, { label: orders.deeds.refuse, href: at("refuse") }).attr("aria-keyshortcuts", "r"),
          visit.sees("Mailings") &&
            queue === null &&
            order.status !== "pending" &&
            LinkButton(h, { label: write, href: writing }),
          more(order),
        ],
      });

      const figures = (order: StaffOrderView) => {
        const { customer, gateway, invoice, payment, placedAt, placedOn, total } = order;
        const { naming } = words;
        const paidWith =
          payment !== null && payment.paidBy !== null
            ? paymentName(payment.paidBy, naming)
            : gateway === null
              ? null
              : moduleName(gateway, naming);
        return Figures(h, [
          [titles.Customer, CustomerLink(h, words, visit, customer)],
          // Beside the queue there is no timeline that would say when it was.
          [sales.orderedOn, queue === null ? Day(h, words, placedOn) : Moment(h, words, placedAt)],
          [titles.Invoice, invoice === null ? null : InvoiceNumber(h, words, visit, invoice)],
          [orders.payment, payment === null ? orders.payments[paymentOf(order)] : Day(h, words, payment.paidOn)],
          [common.payMethods.method, paidWith],
          [words.messages.document.total, words.format.money(total)],
        ]);
      };

      if (queue === null) {
        return LoadedPage(h, words, h.queries.order, (order) =>
          Page(h, {
            props: { title: own.title(order.number) },
            view: (page) =>
              h.div.class("as-is").children(
                Detail(
                  h,
                  {
                    ...head(order),
                    title: page.title(h.h1),
                    figures: figures(order),
                    timeline: OrderCourse(h, h.reads, order),
                    across: Items(h, h.reads, order, names),
                    aside: aside(order),
                  },
                  Checks(h, h.reads, order),
                  History(h, { props: { kind: "Order", id: order.id } }),
                ),
                front(order),
              ),
          }),
        );
      }

      return Loaded(h, words, h.queries.order, (order) =>
        h.div.class("as-is").children(
          h.article.class("stack stack-l").children(
            Head(h, {
              ...head(order),
              title: h.h2(
                h.a.attr("href", StaffRoute.Order.href({ params: { id: order.id } })).children(own.title(order.number)),
              ),
            }),
            figures(order),
            Items(h, h.reads, order, names),
            order.status === "pending" && Checks(h, h.reads, order),
            notesOf(order),
          ),
          front(order),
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
