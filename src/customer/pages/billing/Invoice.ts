/** An invoice: how it stands and what comes next, what was tried to pay it, what it bills, and in front the ways to pay it. */
import { Array, DateTime, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { ElectronicLinks } from "#components/Electronic";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { FieldLines, PartyLines } from "#components/PartyLines";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { HoldBadge } from "#components/Status";
import { Table } from "#components/Table";
import { type Event, Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as CalendarDate from "#domain/CalendarDate";
import { isReceived } from "#domain/Electronic";
import { InvoiceId } from "#domain/Ids";
import type { OwnInvoiceView } from "#domain/Invoices";
import { addressIn } from "#domain/Site";
import { moduleName, paidWith } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";

import { addresses, queries } from "../../Client.ts";
import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ask } from "../support/Ask.ts";
import { Charged, methodName } from "./Charged.ts";
import { ChargeDay } from "./ChargeDay.ts";
import { ObjectionForm } from "./Objection.ts";
import { OpenLinks } from "./OpenLinks.ts";
import { isLate, StandingOf } from "./Owed.ts";
import { payLink } from "./PayLink.ts";
import { Payment } from "./Payment.ts";
import { PurchaseLinks } from "./PurchaseLinks.ts";
import { ShareForm } from "./ShareForm.ts";

class GetInvoice extends UiHttpApi.QueryService<GetInvoice>()("customer/GetInvoice", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
}) {}
/** The same invoice while a payment for it is on its way. */
class AwaitPayment extends UiHttpApi.QueryService<AwaitPayment>()("customer/AwaitPayment", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && (result.value.status !== "unpaid" || result.value.hold !== null)
      ? undefined
      : "5 seconds",
}) {}

/** Whether anything can pay it at all. */
const canBePaid = ({ ways }: OwnInvoiceView) =>
  ways !== null &&
  (ways.credit > 0 ||
    Array.isReadonlyArrayNonEmpty(ways.gateways) ||
    Array.some(ways.payMethods, ({ isUsable }) => isUsable));

/** It only leads to the forms in front of the page, so it needs nothing itself. */
const InvoiceMenu = More.make<InvoiceId, string, Readonly<Record<string, never>>>("InvoiceMenu", InvoiceId, {});

const Message = UiSchema.TaggedEnum({ Begun: {}, Finished: {} });

const { Invoice: address } = Router.navigable(CustomerRoute);

export const Invoice = Html.component({
  name: "Invoice",
  props: Schema.Struct({ route: CustomerRoute.subset(["Invoice"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invoice: {
      query: GetInvoice,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? undefined : { params: route.params }),
    },
    awaited: {
      query: AwaitPayment,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? { params: route.params } : undefined),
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
      const { format, messages, naming, today } = words;
      const { common, document, vocabulary } = messages;
      const { corrections: ofNotes, invoice: own, invoices: list, owed, share: ofLinks } = texts.billing;
      const { form, payment } = h.props.route.search;

      /** What became of the last attempt, and what stands in the way of the next one. */
      const notice = (invoice: OwnInvoiceView) => {
        if (invoice.hold === "Payment") return h.p.class("notice").children(own.awaited);
        if (invoice.status !== "unpaid") return null;
        if (payment === "pending") return h.p.class("notice notice-warn").children(own.pending);
        if (payment === "failed") return h.p.class("notice notice-bad").children(own.failed);
        return invoice.hold !== null || canBePaid(invoice) ? null : h.p.class("notice").children(own.noWay);
      };

      const invoiceLinks = (invoices: OwnInvoiceView["replaces"]) =>
        h.div.class("row").children(
          Array.map(invoices, ({ id, number }) =>
            h.a
              .key(id)
              .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
              .children(number),
          ),
        );

      const triedWith = ({ gateway, method }: Pick<OwnInvoiceView["failures"][number], "gateway" | "method">) =>
        method === "" ? moduleName(gateway, naming) : method;

      return LoadedPage(h, words, payment === "pending" ? h.queries.awaited : h.queries.invoice, (invoice) => {
        const { awaited, charge, corrections, dueOn, failures, id, lines, number, orders, payments, status } = invoice;
        const { movable, objecting, together, ways } = invoice;
        const { amount: total, currency } = invoice.total;
        const isUnpaid = status === "unpaid";
        const isCancelled = status === "cancelled";
        const late = isLate(words, invoice);
        // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
        const isPayable = canBePaid(invoice) && payment !== "pending";
        // An objection is a ticket, and not everyone who sees the invoices may write one.
        const mayWrite = visit.session !== null && mayAccess(visit.session, "support");
        const objectable = mayWrite && objecting?._tag === "Possible" ? objecting : null;
        const isMovable = movable !== null && charge !== null && isPayable;
        const title = invoice.isProforma
          ? document.numbered(vocabulary.documentKind.proforma, number ?? "")
          : own.title(number ?? "");
        const failedOn = Array.dedupe(
          Array.map(failures, ({ at }) => CalendarDate.ofInstant(DateTime.setZone(at, visit.site.timeZone))),
        );
        /** Where it stands today, as long as anything is still to come. */
        const standing = () => {
          if (invoice.hold !== null) return vocabulary.hold[invoice.hold];
          if (late) return owed.late(format.count(CalendarDate.daysUntil(dueOn, today)));
          return isUnpaid ? vocabulary.invoiceStatus.unpaid : null;
        };
        const events: ReadonlyArray<Event> = [
          [document.invoicedOn, invoice.issuedOn],
          [document.dueOn, dueOn],
          ...Array.map(failedOn, (day): Event => [own.failed, day]),
          [document.paidOn, invoice.paidOn],
          ...(isCancelled
            ? Array.map(corrections, ({ issuedOn }): Event => [vocabulary.invoiceStatus.cancelled, issuedOn])
            : []),
          ...(awaited === null ? [] : [[own.transfer.until, awaited.until] as const]),
          ...Array.map(invoice.steps, ({ on, step }): Event => [vocabulary.pursuitStep[step], on]),
        ];
        const moves = [
          ...(awaited === null
            ? []
            : [
                {
                  key: "awaited",
                  day: null,
                  way: awaited.gateway === null ? "" : moduleName(awaited.gateway, naming),
                  state: HoldBadge(h, words, invoice.hold === "Transfer" ? "Transfer" : "Payment"),
                  reference: awaited.reference ?? "",
                  amount: invoice.balance.amount,
                },
              ]),
          ...(charge === null
            ? []
            : [
                {
                  key: "charge",
                  day: charge.day,
                  way: methodName(charge.method),
                  state: Status(h, "quiet", list.scheduled),
                  reference: "",
                  amount: invoice.balance.amount,
                },
              ]),
          ...Array.map(payments, (moved) => ({
            key: moved.id,
            day: moved.paidOn,
            way: moved.method === "" ? moduleName(moved.gateway, naming) : moved.method,
            state: h.span(vocabulary.transactionKind[moved.kind]),
            reference: moved.reference,
            amount: moved.amount,
          })),
        ];
        return Page(h, {
          props: { title, isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: StandingOf(h, words, texts, invoice),
                actions: [
                  isPayable &&
                    LinkButton(h, {
                      label: own.payAmount(format.money(invoice.balance)),
                      href: payLink(id),
                      look: "main",
                    }),
                  isPayable &&
                    together !== null &&
                    LinkButton(h, {
                      label: own.payTogether,
                      href: CustomerRoute.JointPayment.href({ params: { id: together } }),
                    }),
                  invoice.hold === "Transfer" &&
                    awaited !== null &&
                    awaited.gateway !== null &&
                    LinkButton(h, {
                      label: own.transfer.details,
                      href: CustomerRoute.BankTransfer.href({ params: { id, gateway: awaited.gateway } }),
                    }),
                  DownloadButton(h, visit.site, {
                    label: own.pdf,
                    path: addresses.documents.invoice({ params: { id } }),
                  }),
                  InvoiceMenu(h, {
                    props: {
                      subject: id,
                      entries: [
                        isPayable && {
                          label: ofLinks.title,
                          icon: "link",
                          href: CustomerRoute.Invoice.href({ params: { id }, search: { form: "share" } }),
                        },
                        isMovable && {
                          label: own.later.title,
                          icon: "schedule",
                          href: CustomerRoute.Invoice.href({ params: { id }, search: { form: "later" } }),
                        },
                        objectable !== null && {
                          label: own.objection.title,
                          icon: "ticket",
                          href: CustomerRoute.Invoice.href({ params: { id }, search: { form: "objection" } }),
                        },
                      ],
                    },
                  }),
                ],
                notices: [
                  h.div.attr("role", "status").children(notice(invoice)),
                  Front(h, {
                    props: { title: isPayable && form === "pay" ? own.pay : null, name: "form" },
                    slots: {
                      form:
                        ways !== null &&
                        Payment(h, {
                          props: {
                            id,
                            about: title,
                            balance: invoice.balance,
                            ways,
                            charge,
                            back: CustomerRoute.Invoice.href({ params: { id } }),
                          },
                          onEmit: { Begun: () => Message.Begun(), Paid: () => Message.Finished() },
                        }),
                    },
                  }),
                  Front(h, {
                    key: "share",
                    props: { title: isPayable && form === "share" ? ofLinks.title : null, name: "form" },
                    slots: {
                      form: ShareForm(h, {
                        props: {
                          invoices: [{ id, number: title }],
                          balance: invoice.balance,
                          back: CustomerRoute.Invoice.href({ params: { id } }),
                        },
                      }),
                    },
                  }),
                  Front(h, {
                    key: "later",
                    props: { title: isMovable && form === "later" ? own.later.title : null, name: "form" },
                    slots: {
                      form:
                        movable !== null &&
                        charge !== null &&
                        ChargeDay(h, {
                          props: {
                            id,
                            balance: invoice.balance,
                            charge,
                            movable,
                            back: CustomerRoute.Invoice.href({ params: { id } }),
                          },
                          onEmit: { Saved: () => Message.Finished() },
                        }),
                    },
                  }),
                  Front(h, {
                    key: "objection",
                    props: {
                      title: objectable !== null && form === "objection" ? own.objection.title : null,
                      name: "form",
                    },
                    slots: {
                      form:
                        objectable !== null &&
                        ObjectionForm(h, {
                          props: {
                            id,
                            lines,
                            total: invoice.total,
                            department: objectable.department,
                            until: objectable.until,
                            back: CustomerRoute.Invoice.href({ params: { id } }),
                          },
                          onEmit: { Sent: () => Message.Finished() },
                        }),
                    },
                  }),
                ],
                figures: Figures(h, [
                  [document.invoicedOn, Day(h, words, invoice.issuedOn)],
                  [document.dueOn, isUnpaid ? h.span.class(late && "late").children(Day(h, words, dueOn)) : null],
                  [document.paidOn, invoice.paidOn === null ? null : Day(h, words, invoice.paidOn)],
                  [owed.charge, charge === null ? null : Day(h, words, charge.day)],
                  [
                    document.method,
                    charge === null ? paidWith(words, naming, invoice) : Charged(h, words, charge.method, charge.day),
                  ],
                  [
                    vocabulary.pursuitStep.charge,
                    isUnpaid && Array.isReadonlyArrayNonEmpty(failures)
                      ? h.span.class("late").children(own.timesFailed(format.count(failures.length)))
                      : null,
                  ],
                  [ofNotes.reason, isCancelled ? (corrections[0]?.reason ?? null) : null],
                  isUnpaid
                    ? [document.balance, format.money(invoice.balance)]
                    : [document.total, format.money(invoice.total)],
                ]),
                timeline: Timeline(h, words, standing(), events),
                aside: [
                  Part(
                    h,
                    { title: own.details },
                    Facts(h, [
                      [own.about, PurchaseLinks(h, words, visit.session, invoice.about)],
                      [
                        own.order,
                        Array.isReadonlyArrayEmpty(orders)
                          ? null
                          : h.div.class("row").children(
                              Array.map(orders, (order) =>
                                h.a
                                  .key(order.id)
                                  .attr("href", CustomerRoute.Order.href({ params: { id: order.id } }))
                                  .children(order.number),
                              ),
                            ),
                      ],
                      [
                        texts.titles.Ticket,
                        mayWrite && objecting?._tag === "Raised"
                          ? h.a
                              .attr("href", CustomerRoute.Ticket.href({ params: { number: objecting.ticket } }))
                              .children(objecting.ticket)
                          : null,
                      ],
                      [document.purchaseOrder, invoice.purchaseOrder],
                      [document.billTo, PartyLines(h, words, invoice.buyer, invoice.fields)],
                      [own.issuer, PartyLines(h, words, invoice.seller)],
                      [
                        own.files,
                        isReceived(invoice.einvoice)
                          ? ElectronicLinks(h, words, (syntax) =>
                              addressIn(visit.site, addresses.documents.invoiceXml({ params: { id, syntax } })),
                            )
                          : null,
                      ],
                      [document.replacedBy, invoice.replacedBy === null ? null : invoiceLinks([invoice.replacedBy])],
                      [
                        document.replaces,
                        Array.isReadonlyArrayEmpty(invoice.replaces) ? null : invoiceLinks(invoice.replaces),
                      ],
                    ]),
                  ),
                  Array.isReadonlyArrayNonEmpty(invoice.links) && OpenLinks(h, { props: { links: invoice.links } }),
                  History(h, { props: { about: id } }),
                  Ask(h, { props: { about: { subject: title } } }),
                ],
              },
              Array.isReadonlyArrayNonEmpty(failures) &&
                Part(
                  h,
                  {
                    title: own.failures,
                    more: h.a.attr("href", CustomerRoute.PayMethods.href()).children(texts.titles.PayMethods),
                  },
                  Table(h, words, {
                    rows: failures,
                    key: (one) => one.id,
                    empty: { add: null },
                    columns: [
                      { name: document.day, cell: ({ at }) => Moment(h, words, at) },
                      { name: document.method, cell: triedWith },
                      {
                        name: ofNotes.reason,
                        cell: ({ isEnded }) => isEnded && Status(h, "bad", common.payMethods.expired),
                      },
                      {
                        name: document.amount,
                        cell: ({ amount }) => amount !== null && format.money(amount),
                        isNumber: true,
                      },
                    ],
                  }),
                ),
              Part(
                h,
                { title: owed.contents },
                Table(h, words, {
                  rows: lines,
                  key: (line) => line.id,
                  empty: { add: null },
                  columns: [
                    {
                      name: document.description,
                      cell: (line) =>
                        h.div.children(
                          isCancelled ? h.s(line.description) : line.description,
                          FieldLines(h, words, line.fields),
                        ),
                    },
                    {
                      name: document.amount,
                      cell: ({ amount }) => {
                        const money = format.money({ amount, currency });
                        return isCancelled ? h.s(money) : money;
                      },
                      isNumber: true,
                    },
                  ],
                  sums: [
                    ...sumsOf({ ...invoice, currency, total }, words),
                    ...settlementOf({ ...invoice, currency, total }, words),
                  ],
                }),
              ),
              Array.isReadonlyArrayNonEmpty(corrections) &&
                Part(
                  h,
                  { title: texts.titles.Corrections },
                  Table(h, words, {
                    rows: corrections,
                    key: (one) => one.id,
                    empty: { add: null },
                    columns: [
                      {
                        name: document.description,
                        cell: ({ id: correction, kind, number: noted }) =>
                          h.a
                            .attr("href", CustomerRoute.Correction.href({ params: { id: correction } }))
                            .children(document.numbered(vocabulary.documentKind[kind], noted)),
                      },
                      { name: document.issuedOn, cell: ({ issuedOn: day }) => Day(h, words, day) },
                      { name: ofNotes.reason, cell: ({ reason }) => reason },
                      {
                        name: document.amount,
                        cell: ({ total: amount }) => format.money({ amount, currency }),
                        isNumber: true,
                      },
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(moves) &&
                Part(
                  h,
                  { title: document.payments },
                  Table(h, words, {
                    rows: moves,
                    key: (one) => one.key,
                    empty: { add: null },
                    columns: [
                      { name: document.day, cell: ({ day }) => day !== null && Day(h, words, day) },
                      { name: document.method, cell: ({ way }) => way },
                      { name: list.status, cell: ({ state }) => state },
                      { name: document.reference, cell: ({ reference }) => reference },
                      {
                        name: document.amount,
                        cell: ({ amount }) => format.money({ amount, currency }),
                        isNumber: true,
                      },
                    ],
                  }),
                ),
              invoice.notes !== "" && Part(h, { title: document.notes }, h.p.class("written").children(invoice.notes)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetInvoice.layer, AwaitPayment.layer]));
