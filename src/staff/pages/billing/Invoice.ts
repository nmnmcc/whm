/** An invoice: what is open, what can be done about it, what it is for, and the money that came and went. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { ElectronicButtons, ElectronicLinks } from "#components/Electronic";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { FieldLines, PartyLines } from "#components/PartyLines";
import { Head } from "#components/Record";
import { Badge, Day, Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId, InvoiceId } from "#domain/Ids";
import type { StaffInvoiceView } from "#domain/Invoices";
import { addressIn } from "#domain/Site";
import { moduleName, wayOf } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { InvoiceLink, OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ProjectsOf } from "../projects/ProjectsOf.ts";
import { CorrectionForms } from "./CorrectionForms.ts";
import { Deliveries } from "./Deliveries.ts";
import { InvoiceActions } from "./InvoiceActions.ts";
import { InvoiceForms } from "./InvoiceForms.ts";
import { InvoiceState } from "./InvoiceState.ts";
import { RewritingForms } from "./RewritingForms.ts";

class GetInvoice extends UiHttpApi.QueryService<GetInvoice>()("staff/GetInvoice", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoice",
}) {}

class CopyInvoice extends UiHttpApi.CommandService<CopyInvoice>()("staff/CopyInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "copyInvoice",
}) {}

class RemoveDraft extends UiHttpApi.CommandService<RemoveDraft>()("staff/RemoveDraft", {
  ...commands,
  group: "staffBilling",
  endpoint: "removeDraft",
}) {}

const CopyButton = Action.make("CopyInvoiceButton", InvoiceId, {
  command: CopyInvoice,
  args: (id) => ({ params: { id } }),
});

const RemoveButton = Action.make("RemoveDraftButton", InvoiceId, {
  command: RemoveDraft,
  needs: "billing.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({
  Asked: { isBooked: Schema.Boolean },
  Finished: { isBooked: Schema.Boolean },
  /** Another invoice was made of this one. */
  Written: { id: InvoiceId },
  Removed: { customerId: CustomerId },
});

const { Invoice: address, Invoices: listAddress } = Router.navigable(StaffRoute);

export const Invoice = Html.component({
  name: "Invoice",
  props: Schema.Struct({ route: StaffRoute.subset(["Invoice"]) }),
  /** Whether a processor was asked for something and has not answered yet. */
  model: Schema.Struct({ isWaiting: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { invoice: { query: GetInvoice, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ isWaiting: false }),
    update: {
      Asked: (_, { isBooked }) => ({ isWaiting: !isBooked }),
      Finished: ($, { isBooked }) =>
        $.set({ isWaiting: !isBooked }).run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Written: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      Removed: ($, { customerId }) => $.run(listAddress.push({ search: { customerId } }).pipe(Command.asNoop)),
    },
    view: (h, { isWaiting }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const { billing, setup, titles } = texts;
      const own = billing.invoice;
      const { form, refund } = h.props.route.search;

      /** The form that the address asks for, as long as the invoice is in a state for it. */
      const openOf = ({ isProforma, payments, status }: StaffInvoiceView) => {
        if (refund !== undefined && visit.may("billing.refunds")) {
          return pipe(
            Array.findFirst(payments, ({ id, refundable }) => id === refund && refundable > 0),
            Option.map((payment) => ({ _tag: "refund" as const, payment })),
            Option.getOrUndefined,
          );
        }
        if (form === undefined) return undefined;
        const isFinal = !isProforma && status !== "draft";
        const isValid = isFinal && (status === "unpaid" || status === "paid");
        if (form === "credit" || form === "debit") return isValid ? { _tag: "correction" as const, form } : undefined;
        if (form === "replace") return isValid ? { _tag: "rewriting" as const, form } : undefined;
        if (form === "split") return status === "draft" ? { _tag: "rewriting" as const, form } : undefined;
        const isPossible = {
          edit: !isFinal && (status === "draft" || status === "unpaid"),
          cancel: status === "draft" || status === "unpaid",
          payment: status === "unpaid",
          defer: status === "unpaid",
          way: status === "draft" || status === "unpaid",
          await: status === "unpaid",
        };
        return isPossible[form] ? { _tag: form } : undefined;
      };

      const payments = ({ id, payments: all, total: { currency } }: StaffInvoiceView) => {
        const money = (amount: (typeof all)[number]["amount"]) => format.money({ amount, currency });
        return h.section.class("stack").children(
          h.h2(document.payments),
          Table(h, words, {
            rows: all,
            key: (one) => one.id,
            empty: { add: null },
            columns: [
              {
                name: document.day,
                cell: ({ id: transaction, paidOn }) =>
                  h.a
                    .attr("href", StaffRoute.Transaction.href({ params: { id: transaction } }))
                    .children(format.day(paidOn)),
              },
              {
                name: document.method,
                cell: (payment) => wayOf(payment, messages, words.naming),
              },
              {
                name: document.reference,
                cell: ({ isStruck, note, reference }) =>
                  h.div(
                    h.div.class("row").children(reference, isStruck && Badge(h, "quiet", billing.money.struck)),
                    note !== "" && h.div.class("faint small").children(note),
                  ),
              },
              {
                name: billing.fee,
                isNumber: true,
                needsName: true,
                cell: ({ fee }) => (fee === 0 ? null : money(fee)),
              },
              { name: document.amount, isNumber: true, cell: ({ amount }) => money(amount) },
              {
                name: null,
                cell: (payment) =>
                  payment.refundable > 0 &&
                  visit.may("billing.refunds") &&
                  h.a
                    .attr("href", StaffRoute.Invoice.href({ params: { id }, search: { refund: payment.id } }))
                    .children(billing.refunding.title),
              },
            ],
          }),
        );
      };

      const corrections = ({ corrections: all, total: { currency } }: StaffInvoiceView) =>
        h.section.class("stack").children(
          h.h2(titles.Corrections),
          Table(h, words, {
            rows: all,
            key: (one) => one.id,
            empty: { add: null },
            columns: [
              {
                name: setup.numbers.document,
                cell: ({ id, kind, number }) =>
                  h.a
                    .attrs({
                      href: addressIn(visit.site, addresses.staffDocuments.correction({ params: { id } })),
                      rel: "external",
                      download: "",
                    })
                    .children(document.numbered(vocabulary.documentKind[kind], number)),
              },
              { name: document.issuedOn, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
              { name: billing.corrections.reason, cell: ({ reason }) => reason },
              ...(Array.some(all, ({ einvoice }) => einvoice !== null)
                ? [
                    {
                      name: words.messages.common.einvoice.file,
                      cell: ({ einvoice, id }: (typeof all)[number]) =>
                        einvoice !== null &&
                        ElectronicLinks(h, words, (syntax) =>
                          addressIn(visit.site, addresses.staffDocuments.correctionXml({ params: { id, syntax } })),
                        ),
                    },
                  ]
                : []),
              { name: document.amount, isNumber: true, cell: ({ total }) => format.money({ amount: total, currency }) },
            ],
          }),
        );

      const details = (invoice: StaffInvoiceView) => {
        const { customer, dueOn, hold, issuedOn, notes, orders, paidOn, replacedBy, replaces, status, total } = invoice;
        const { currency } = total;
        const money = (amount: (typeof total)["amount"]) => format.money({ amount, currency });
        // What debit notes added is on them.
        const lines = Array.filter(invoice.lines, ({ correctionId }) => correctionId === null);
        return [
          isWaiting && h.p.class("notice notice-warn").attr("role", "status").children(own.waiting),
          status !== "cancelled" &&
            status !== "refunded" &&
            InvoiceActions(h, {
              props: Struct.pick(invoice, [
                "balance",
                "customer",
                "dueOn",
                "hold",
                "id",
                "isProforma",
                "lines",
                "status",
                "ways",
              ]),
              onEmit: { Charged: ({ isBooked }) => Message.Asked({ isBooked }) },
            }),
          Facts(h, [
            [
              titles.Order,
              Array.isReadonlyArrayEmpty(orders)
                ? null
                : h.div
                    .class("row")
                    .children(Array.map(orders, (order) => h.span.key(order.id).children(OrderLink(h, visit, order)))),
            ],
            // A draft has the day on which it was written, and gets the one that counts when it is issued.
            [document.invoicedOn, status === "draft" ? null : Day(h, words, issuedOn)],
            [document.dueOn, Day(h, words, dueOn)],
            [
              messages.common.payMethods.way,
              invoice.gateway === null ? null : moduleName(invoice.gateway, words.naming),
            ],
            [own.awaited, hold?._tag === "Payment" ? Day(h, words, hold.until) : null],
            [own.awaitedReference, hold?._tag === "Payment" ? hold.reference : null],
            [document.paidOn, paidOn === null ? null : Day(h, words, paidOn)],
            [document.replacedBy, replacedBy === null ? null : InvoiceLink(h, words, visit, replacedBy)],
            [
              document.replaces,
              Array.isReadonlyArrayEmpty(replaces)
                ? null
                : h.div
                    .class("row")
                    .children(
                      Array.map(replaces, (other) =>
                        h.span.key(other.id).children(InvoiceLink(h, words, visit, other)),
                      ),
                    ),
            ],
          ]),
          Table(h, words, {
            rows: lines,
            key: (line) => line.id,
            empty: { add: null },
            columns: [
              {
                name: document.description,
                cell: ({ description, domainId, fields, serviceId, standing }) => {
                  const href =
                    serviceId !== null && visit.sees("Service")
                      ? StaffRoute.Service.href({ params: { id: serviceId } })
                      : domainId !== null && visit.sees("Domain")
                        ? StaffRoute.Domain.href({ params: { id: domainId } })
                        : undefined;
                  return h.div.children(
                    h.div
                      .class("row")
                      .children(
                        href === undefined ? h.span(description) : h.a.attr("href", href).children(description),
                        standing !== "billed" && Badge(h, "quiet", vocabulary.standing[standing]),
                      ),
                    FieldLines(h, words, fields),
                  );
                },
              },
              ...(Array.some(lines, ({ credited }) => credited !== 0)
                ? [
                    {
                      name: billing.corrections.takenBack,
                      cell: ({ credited }: (typeof lines)[number]) => (credited === 0 ? null : money(credited)),
                      isNumber: true,
                      needsName: true,
                    },
                  ]
                : []),
              { name: document.amount, cell: ({ amount }) => money(amount), isNumber: true },
            ],
            sums: [
              ...sumsOf({ ...invoice, currency, total: total.amount }, words),
              ...settlementOf({ ...invoice, currency, total: invoice.total.amount }, words),
            ],
          }),
          h.div.class("row").children(
            CopyButton(h, {
              props: { subject: invoice.id, label: own.copy },
              onEmit: { Done: ({ result }) => Message.Written({ id: result }) },
            }),
            status === "draft" &&
              RemoveButton(h, {
                props: {
                  subject: invoice.id,
                  label: own.remove,
                  look: "bad",
                  doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
                },
                onEmit: { Done: () => Message.Removed({ customerId: customer.id }) },
              }),
          ),
          Array.isReadonlyArrayNonEmpty(invoice.corrections) && corrections(invoice),
          Array.isReadonlyArrayNonEmpty(invoice.payments) && payments(invoice),
          invoice.einvoice === "peppol" && Deliveries(h, { props: { invoiceId: invoice.id } }),
          notes !== "" && h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
          h.section.class("stack").children(h.h2(document.billTo), PartyLines(h, words, invoice.buyer, invoice.fields)),
          ProjectsOf(h, { props: { of: { _tag: "Invoice", invoiceId: invoice.id } } }),
        ];
      };

      return LoadedPage(h, words, h.queries.invoice, (invoice) => {
        const { dueOn, einvoice, hold, id, isProforma, number, status } = invoice;
        const open = openOf(invoice);
        const title = isProforma
          ? document.numbered(vocabulary.documentKind.proforma, number ?? "")
          : own.title(number ?? "");
        return Page(h, {
          props: { title: number === null ? own.draftTitle : title },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: InvoiceState(h, words, texts, { dueOn, hold: hold?._tag ?? null, status }),
                actions: [
                  status !== "draft" &&
                    visit.sees("Mailings") &&
                    LinkButton(h, {
                      label: texts.customers.customer.write,
                      href: StaffRoute.Mailings.href({ search: { invoice: id } }),
                      color: "outlined",
                    }),
                  LinkButton(h, {
                    label: billing.pdf,
                    href: addressIn(visit.site, addresses.staffDocuments.invoice({ params: { id } })),
                    color: "outlined",
                  }).attrs({ rel: "external", download: "" }),
                  ...(einvoice === null
                    ? []
                    : ElectronicButtons(h, words, (syntax) =>
                        addressIn(visit.site, addresses.staffDocuments.invoiceXml({ params: { id, syntax } })),
                      )),
                ],
              }),
              CustomerBar(h, invoice.customer),
              ...(open === undefined
                ? details(invoice)
                : [
                    open._tag === "correction"
                      ? CorrectionForms(h, {
                          key: open.form,
                          props: { invoice, open: open.form },
                          onEmit: { Finished: () => Message.Finished({ isBooked: true }) },
                        })
                      : open._tag === "rewriting"
                        ? RewritingForms(h, {
                            key: open.form,
                            props: { invoice, open: open.form },
                            onEmit: { Written: ({ id: other }) => Message.Written({ id: other }) },
                          })
                        : InvoiceForms(h, {
                            key: refund ?? open._tag,
                            props: { invoice, open },
                            onEmit: { Finished: ({ isBooked }) => Message.Finished({ isBooked }) },
                          }),
                  ]),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetInvoice.layer, CopyInvoice.layer, RemoveDraft.layer]));
