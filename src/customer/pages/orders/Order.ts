/**
 * An order: how it stands, how it is paid, what is in it with what each costs, and what happened to it. Whoever orders
 * comes here at once, so all that is left to do for them is here as well.
 */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { OwnInvoiceView } from "#domain/Invoices";
import { moduleName } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { OpenLinks } from "../billing/OpenLinks.ts";
import { canBePaid } from "../billing/OwnInvoice.ts";
import { Payment } from "../billing/Payment.ts";
import { ShareForm } from "../billing/ShareForm.ts";
import { GetTransfer, Payee, Remarks, TransferCode, Withdraw, WithdrawTransfer } from "../billing/Transferring.ts";
import { Ask } from "../support/Ask.ts";
import { FirstKeys, GetKeys, hasNoKey } from "./FirstKeys.ts";
import { CancelButton } from "./GetOrder.ts";
import { NotesForm } from "./NotesForm.ts";
import { OrderContents } from "./OrderContents.ts";
import { OrderState } from "./OrderState.ts";

/** An order while somebody looks at it who has just placed it: it goes on by itself once it is paid. */
class WatchOrder extends UiHttpApi.QueryService<WatchOrder>()("customer/WatchOrder", {
  ...queries,
  group: "orders",
  endpoint: "get",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.status !== "pending" ? undefined : "10 seconds",
}) {}
class WatchInvoice extends UiHttpApi.QueryService<WatchInvoice>()("customer/WatchInvoice", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.status !== "unpaid" ? undefined : "10 seconds",
}) {}

/** With what it was paid, or is to be paid, or was tried to. Nothing if nobody has chosen anything yet. */
const wayOf = ({ awaited, failures, payments, status }: OwnInvoiceView) => {
  const [one] = status === "unpaid" ? failures : Array.filter(payments, ({ kind }) => kind === "payment");
  if (awaited !== null) return awaited.gateway === null ? null : { gateway: awaited.gateway, method: "" };
  return one === undefined ? null : { gateway: one.gateway, method: one.method };
};

const Message = UiSchema.TaggedEnum({ Begun: {}, Finished: {} });

const { Order: address } = Router.navigable(CustomerRoute);

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: CustomerRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    order: { query: WatchOrder, args: ({ props }) => ({ params: props.route.params }) },
    invoice: {
      query: WatchInvoice,
      args: ({ queries: { order }, reads: { visit } }) => {
        const invoice = Option.getOrNull(AsyncResult.value(order))?.invoice ?? null;
        return invoice !== null && visit.session !== null && mayAccess(visit.session, "billing")
          ? { params: { id: invoice.id } }
          : undefined;
      },
    },
    transfer: {
      query: GetTransfer,
      args: ({ queries: { invoice } }) => {
        const found = Option.getOrNull(AsyncResult.value(invoice));
        const gateway = found?.hold === "Transfer" ? (found.awaited?.gateway ?? null) : null;
        return found === null || gateway === null ? undefined : { params: { id: found.id, gateway } };
      },
    },
    signIn: {
      query: GetKeys,
      args: ({ queries: { order }, reads: { visit } }) =>
        Option.getOrNull(AsyncResult.value(order))?.invoice?.status === "paid" &&
        visit.session !== null &&
        mayAccess(visit.session, "self")
          ? {}
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Begun: ($) =>
        $.run(address.replace({ params: $.props.route.params, search: { payment: "pending" } }).pipe(Command.asNoop)),
      Finished: ($) => $.run(address.replace({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, naming } = words;
      const { document, vocabulary } = words.messages;
      const { billing, orders: own } = texts;
      const { params, search } = h.props.route;
      const may = (needed: Parameters<typeof mayAccess>[1]) =>
        visit.session !== null && mayAccess(visit.session, needed);
      const invoice = Option.getOrNull(AsyncResult.value(h.queries.invoice));
      const signIn = Option.getOrNull(AsyncResult.value(h.queries.signIn));
      const transfer = invoice?.hold === "Transfer" ? Option.getOrNull(AsyncResult.value(h.queries.transfer)) : null;

      return LoadedPage(h, words, h.queries.order, (order) => {
        const { givenUpOn, isCancellable, next, notes, number, placedOn, status } = order;
        const isUnpaid = order.invoice?.status === "unpaid";
        const isPaid = order.invoice?.status === "paid";
        const hold = isUnpaid ? (invoice?.hold ?? null) : null;
        // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
        const isPayable =
          isUnpaid && invoice !== null && hold === null && canBePaid(invoice) && search.payment !== "pending";
        const isSharing = isPayable && search.edit === "share";
        const failure = isPayable ? Array.head(invoice.failures) : Option.none();
        const hasFailed = isPayable && (search.payment === "failed" || Option.isSome(failure));
        const way = invoice === null ? null : wayOf(invoice);

        const state = () => {
          if (hold !== null) return HoldBadge(h, words, hold);
          if (hasFailed) return Status(h, "bad", billing.invoice.failed);
          return status === "pending" && isPaid ? InvoiceBadge(h, words, "paid") : OrderState(h, words, order);
        };
        /** What there is to know before anything is done. */
        const notice = () => {
          if (!isUnpaid || invoice === null || hold === "Transfer") return null;
          if (hold === "Payment") return h.p.class("notice").children(billing.invoice.awaited);
          if (search.payment === "pending") return h.p.class("notice notice-warn").children(billing.invoice.pending);
          return hold !== null || canBePaid(invoice) ? null : h.p.class("notice").children(billing.invoice.noWay);
        };
        return Page(h, {
          props: { title: own.title(number), isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: state(),
                actions: [
                  transfer !== null &&
                    Withdraw(h, {
                      props: {
                        subject: { id: transfer.id, gateway: transfer.way.gateway },
                        label: own.otherWay,
                      },
                    }),
                  isPayable &&
                    LinkButton(h, {
                      label: billing.share.title,
                      icon: "link",
                      href: CustomerRoute.Order.href({ params, search: { edit: "share" } }),
                    }),
                  isCancellable &&
                    may("orders") &&
                    CancelButton(h, {
                      props: {
                        subject: params.id,
                        label: own.cancel,
                        success: own.cancelled,
                        doubt: { question: own.cancel, consequence: own.withInvoice },
                      },
                    }),
                  isPaid &&
                    invoice !== null &&
                    DownloadButton(h, visit.site, {
                      label: own.receipt,
                      path: addresses.documents.invoice({ params: { id: invoice.id } }),
                    }),
                ],
                notices: [
                  h.div.attr("role", "status").children(notice()),
                  Front(h, {
                    props: {
                      title: isSharing ? billing.share.title : search.edit === "notes" ? own.notes : null,
                      name: "edit",
                    },
                    slots: {
                      form: isSharing
                        ? ShareForm(h, {
                            props: {
                              invoices: [{ id: invoice.id, number: invoice.number ?? "" }],
                              balance: invoice.balance,
                              back: CustomerRoute.Order.href({ params }),
                            },
                          })
                        : NotesForm(h, { props: { id: params.id, notes } }),
                    },
                  }),
                ],
                figures: Figures(h, [
                  [document.amount, format.money(invoice?.total ?? order.total)],
                  [
                    document.method,
                    way === null ? null : way.method === "" ? moduleName(way.gateway, naming) : way.method,
                  ],
                  [
                    billing.corrections.reason,
                    hasFailed
                      ? h.span.class("late").children(
                          Option.match(failure, {
                            onNone: () => "–",
                            onSome: ({ cause }) => (cause === null ? "–" : vocabulary.failureCause[cause]),
                          }),
                        )
                      : null,
                  ],
                  [own.triedAt, Option.match(failure, { onNone: () => null, onSome: ({ at }) => format.instant(at) })],
                  [
                    own.invoice,
                    order.invoice === null || hasFailed
                      ? null
                      : may("billing")
                        ? h.a
                            .attr("href", CustomerRoute.Invoice.href({ params: { id: order.invoice.id } }))
                            .children(order.invoice.number)
                        : order.invoice.number,
                  ],
                  [document.dueOn, isUnpaid && !hasFailed && invoice !== null ? Day(h, words, invoice.dueOn) : null],
                  [own.keptUntil, isUnpaid && givenUpOn !== null ? Day(h, words, givenUpOn) : null],
                  [
                    document.paidOn,
                    isPaid && invoice !== null && invoice.paidOn !== null ? Day(h, words, invoice.paidOn) : null,
                  ],
                  [own.review, status === "pending" && !isUnpaid ? own.checking : null],
                  [own.next, next === null ? null : own.nextPayment(format.day(next.on), format.money(next.total))],
                ]),
                timeline:
                  isUnpaid &&
                  Timeline(h, words, hold === null ? vocabulary.invoiceStatus.unpaid : vocabulary.hold[hold], [
                    [own.placed, placedOn],
                    [document.dueOn, invoice?.dueOn ?? null],
                    [billing.invoice.transfer.until, invoice?.awaited?.until ?? null],
                    [own.givenUp, givenUpOn],
                  ]),
                aside: [
                  transfer !== null && TransferCode(h, texts, transfer),
                  History(h, { props: { about: params.id } }),
                  Ask(h, { props: { about: { subject: own.title(number) } } }),
                ],
              },
              transfer !== null &&
                Part(h, { title: moduleName(transfer.way.gateway, naming) }, Payee(h, words, texts, transfer)),
              transfer !== null && Remarks(h, words, transfer),
              isUnpaid &&
                invoice !== null &&
                Array.isReadonlyArrayNonEmpty(invoice.links) &&
                OpenLinks(h, { props: { links: invoice.links } }),
              isPayable &&
                invoice.ways !== null &&
                Part(
                  h,
                  { title: billing.invoice.pay },
                  Payment(h, {
                    props: {
                      id: invoice.id,
                      about: own.title(number),
                      balance: invoice.balance,
                      ways: invoice.ways,
                      charge: invoice.charge,
                      back: null,
                      order: params.id,
                      begins: search.payment === "begun",
                    },
                    onEmit: {
                      Begun: () => Message.Begun(),
                      Done: () => Message.Finished(),
                    },
                  }),
                ),
              OrderContents(h, words, texts, order, invoice, may),
              signIn !== null && hasNoKey(signIn) && FirstKeys(h, words, texts, signIn),
              (notes !== "" || (status === "pending" && may("orders"))) &&
                Part(
                  h,
                  {
                    title: own.notes,
                    more:
                      status === "pending" &&
                      may("orders") &&
                      h.a
                        .attr("href", CustomerRoute.Order.href({ params, search: { edit: "notes" } }))
                        .children(own.edit),
                  },
                  h.p.class("written").children(notes === "" ? "–" : notes),
                ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([WatchOrder.layer, WatchInvoice.layer, GetTransfer.layer, WithdrawTransfer.layer, GetKeys.layer]),
  );
