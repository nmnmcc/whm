/** An invoice: first what is due and how to pay it, then what it is for. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ElectronicButtons, ElectronicLinks } from "#components/Electronic";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { FieldLines, PartyLines } from "#components/PartyLines";
import { Head } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Format } from "#domain/Electronic";
import type { InvoiceView } from "#domain/Invoices";
import { addressIn } from "#domain/Site";
import { wayOf } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ask } from "../support/Ask.ts";
import { Payment } from "./Payment.ts";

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

const Message = UiSchema.TaggedEnum({ Begun: {} });

/** The e-invoices of an account that receives the PDF alone are for staff. */
const isReceived = (einvoice: Format | null): boolean => einvoice !== null && einvoice !== "pdf";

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
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { document, vocabulary } = words.messages;
      const { invoice: own } = texts.billing;
      const { payment } = h.props.route.search;

      /** What the invoice asks of its reader, which is what they came for. */
      const state = ({ balance, dueOn, hold, id, status, together, ways }: InvoiceView) => {
        if (status === "paid") return h.p.class("notice notice-good").children(own.paid);
        if (status === "refunded") return h.p.class("notice").children(own.refunded);
        if (hold === "Payment") return h.p.class("notice").children(own.awaited);
        if (status !== "unpaid" || ways === null) return h.p.class("notice").children(own.cancelled);
        const sentence = dueOn < words.today ? own.overdue : own.due;
        return h.div.class("card stack").children(
          h.h2(own.pay),
          h.p(h.strong(sentence(format.money(balance), format.day(dueOn)))),
          payment === "pending" && h.p.class("notice notice-warn").children(own.pending),
          payment === "failed" && h.p.class("notice notice-bad").children(own.failed),
          // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
          payment !== "pending" &&
            Payment(h, { props: { id, balance, ways }, onEmit: { Begun: () => Message.Begun() } }),
          together !== null &&
            h.div.class("stack").children(
              h.p(own.together),
              h.div(
                LinkButton(h, {
                  label: own.payTogether,
                  href: CustomerRoute.JointPayment.href({ params: { id: together } }),
                  color: "tonal",
                }),
              ),
            ),
        );
      };

      const links = (invoices: InvoiceView["replaces"]) =>
        h.div.class("row").children(
          Array.map(invoices, ({ id, number }) =>
            h.a
              .key(id)
              .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
              .children(number),
          ),
        );

      return LoadedPage(h, words, payment === "pending" ? h.queries.awaited : h.queries.invoice, (invoice) => {
        const {
          buyer,
          corrections,
          einvoice,
          hold,
          id,
          issuedOn,
          isProforma,
          dueOn,
          fields,
          lines,
          notes,
          number,
          paidOn,
          payments,
          replacedBy,
          replaces,
          seller,
          status,
        } = invoice;
        const { amount: total, currency } = invoice.total;
        const title = isProforma
          ? document.numbered(vocabulary.documentKind.proforma, number ?? "")
          : own.title(number ?? "");
        return Page(h, {
          props: { title, isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: hold === null ? InvoiceBadge(h, words, status) : HoldBadge(h, words, hold),
                actions: [
                  LinkButton(h, {
                    label: own.pdf,
                    href: addressIn(visit.site, addresses.documents.invoice({ params: { id } })),
                    color: "outlined",
                  }).attrs({ rel: "external", download: "" }),
                  ...(isReceived(einvoice)
                    ? ElectronicButtons(h, words, (syntax) =>
                        addressIn(visit.site, addresses.documents.invoiceXml({ params: { id, syntax } })),
                      )
                    : []),
                ],
              }),
              h.div.attr("role", "status").children(state(invoice)),
              Facts(h, [
                [document.invoicedOn, Day(h, words, issuedOn)],
                [document.dueOn, Day(h, words, dueOn)],
                [document.paidOn, paidOn === null ? null : Day(h, words, paidOn)],
                [document.replacedBy, replacedBy === null ? null : links([replacedBy])],
                [document.replaces, Array.isReadonlyArrayEmpty(replaces) ? null : links(replaces)],
              ]),
              Table(h, words, {
                rows: lines,
                key: (line) => line.id,
                empty: { add: null },
                columns: [
                  {
                    name: document.description,
                    cell: (line) => h.div.children(line.description, FieldLines(h, words, line.fields)),
                  },
                  {
                    name: document.amount,
                    cell: ({ amount }) => format.money({ amount, currency }),
                    isNumber: true,
                  },
                ],
                sums: [
                  ...sumsOf({ ...invoice, currency, total }, words),
                  ...settlementOf({ ...invoice, currency, total }, words),
                ],
              }),
              Array.isReadonlyArrayNonEmpty(corrections) &&
                h.section.class("stack").children(
                  h.h2(texts.titles.Corrections),
                  Table(h, words, {
                    rows: corrections,
                    key: (one) => one.id,
                    empty: { add: null },
                    columns: [
                      {
                        name: document.description,
                        cell: ({ id: correction, kind, number: noted }) =>
                          h.a
                            .attrs({
                              href: addressIn(
                                visit.site,
                                addresses.documents.correction({ params: { id: correction } }),
                              ),
                              rel: "external",
                              download: "",
                            })
                            .children(document.numbered(vocabulary.documentKind[kind], noted)),
                      },
                      { name: document.issuedOn, cell: ({ issuedOn: day }) => Day(h, words, day) },
                      { name: texts.billing.corrections.reason, cell: ({ reason }) => reason },
                      ...(Array.some(corrections, (one) => isReceived(one.einvoice))
                        ? [
                            {
                              name: words.messages.common.einvoice.file,
                              cell: ({ einvoice: received, id: correction }: (typeof corrections)[number]) =>
                                isReceived(received) &&
                                ElectronicLinks(h, words, (syntax) =>
                                  addressIn(
                                    visit.site,
                                    addresses.documents.correctionXml({ params: { id: correction, syntax } }),
                                  ),
                                ),
                            },
                          ]
                        : []),
                      {
                        name: document.amount,
                        cell: ({ total: amount }) => format.money({ amount, currency }),
                        isNumber: true,
                      },
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(payments) &&
                h.section.class("stack").children(
                  h.h2(document.payments),
                  Table(h, words, {
                    rows: payments,
                    key: (one) => one.id,
                    empty: { add: null },
                    columns: [
                      { name: document.day, cell: (moved) => Day(h, words, moved.paidOn) },
                      { name: document.method, cell: (moved) => wayOf(moved, words.messages, words.naming) },
                      { name: document.reference, cell: ({ reference }) => reference },
                      {
                        name: document.amount,
                        cell: ({ amount }) => format.money({ amount, currency }),
                        isNumber: true,
                      },
                    ],
                  }),
                ),
              notes !== "" &&
                h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
              h.div
                .class("columns")
                .children(
                  h.section.class("stack").children(h.h2(document.billTo), PartyLines(h, words, buyer, fields)),
                  h.section.class("stack").children(h.h2(own.issuer), PartyLines(h, words, seller)),
                ),
              Ask(h, { props: { about: { subject: title } } }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetInvoice.layer, AwaitPayment.layer]));
