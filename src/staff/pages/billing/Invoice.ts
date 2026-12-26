/** An invoice: what is open and what can be done about it, what it is for, and beside that the money that came and went. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { ElectronicLinks } from "#components/Electronic";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { FieldLines, PartyLines } from "#components/PartyLines";
import { Detail, Figures, Head, Part } from "#components/Record";
import { Day, Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { offering, told } from "#components/Toasts";
import { undone } from "#components/Undo";
import { Words } from "#components/Words";
import { Hold, waitsUntil } from "#domain/Hold";
import { InvoiceId } from "#domain/Ids";
import type { StaffInvoiceView } from "#domain/Invoices";
import { Outcome, RefundOutcome } from "#domain/Payments";
import { addressIn } from "#domain/Site";
import { moduleName, wayOf } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";

import { addresses, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink, OrderLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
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

const Message = UiSchema.TaggedEnum({
  Charged: Outcome.fields,
  Finished: {},
  Refunded: { outcome: RefundOutcome },
  /** Somebody wants to see the credit note that was just told of. */
  Followed: {},
  /** Another invoice was made of this one. */
  Written: { id: InvoiceId },
});

const { Corrections: notesAddress, Invoice: address } = Router.navigable(StaffRoute);

export const Invoice = Html.component({
  name: "Invoice",
  props: Schema.Struct({ route: StaffRoute.subset(["Invoice"]) }),
  model: Schema.Struct({
    /** Whether a processor was asked for something and has not answered yet. */
    isWaiting: Schema.Boolean,
    /** The credit note of the refund that was just made. */
    noted: Schema.NullOr(Schema.String),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { invoice: { query: GetInvoice, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ isWaiting: false, noted: null }),
    update: ($, message) => {
      /** Leads back to the invoice without the form. */
      const back = address.push({ params: $.props.route.params }).pipe(Command.asNoop);
      return Message.match(message, {
        Charged: ({ isBooked }) => $.evolve({ isWaiting: () => !isBooked }),
        Finished: () => $.run(back),
        Refunded: ({ outcome: { corrections, isBooked } }) => {
          const { refunding } = $.reads.texts.billing;
          const [note] = corrections;
          const next = $.set({ isWaiting: !isBooked, noted: note?.number ?? null }).run(back);
          return next.send(
            ToastProvider,
            note === undefined
              ? told($.reads.words.messages.common.saved)
              : offering(note.number, refunding.noted(note.number), refunding.show),
          );
        },
        Followed: () =>
          $.model.noted === null
            ? $.model
            : $.run(notesAddress.push({ search: { search: $.model.noted } }).pipe(Command.asNoop)),
        Written: ({ id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      });
    },
    subscriptions: ({ model: { noted } }) => [noted !== null && undone(noted, () => Message.Followed())],
    view: (h, { isWaiting }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document, vocabulary } = messages;
      const { billing, frame, titles } = texts;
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
        return Part(
          h,
          { title: document.payments },
          h.ul.class("brief").children(
            ...Array.map(all, (payment) => {
              const { amount, fee, isStruck, note, paidOn, reference, refundable } = payment;
              return h.li
                .key(payment.id)
                .children(
                  h.div.children(
                    h.div
                      .class("row")
                      .children(
                        h.a
                          .attr("href", StaffRoute.Transaction.href({ params: { id: payment.id } }))
                          .children(format.day(paidOn)),
                        wayOf(payment, messages, words.naming),
                        isStruck && Status(h, "quiet", billing.money.struck),
                      ),
                    h.div.class("faint small").children(reference),
                    fee !== 0 && h.div.class("faint small").children(`${billing.fee}: ${money(fee)}`),
                    note !== "" && h.div.class("faint small").children(note),
                  ),
                  h.div.children(
                    h.div(money(amount)),
                    refundable > 0 &&
                      visit.may("billing.refunds") &&
                      h.a
                        .attr("href", StaffRoute.Invoice.href({ params: { id }, search: { refund: payment.id } }))
                        .children(billing.refunding.title),
                  ),
                );
            }),
          ),
        );
      };

      const corrections = ({ corrections: all, total: { currency } }: StaffInvoiceView) =>
        Part(
          h,
          { title: titles.Corrections },
          h.ul.class("brief").children(
            ...Array.map(all, ({ einvoice, id, issuedOn, kind, number, reason, total }) =>
              h.li.key(id).children(
                h.div.children(
                  h.a
                    .attrs({
                      href: addressIn(visit.site, addresses.staffDocuments.correction({ params: { id } })),
                      rel: "external",
                      download: "",
                    })
                    .children(document.numbered(vocabulary.documentKind[kind], number)),
                  h.div.class("faint small").children(format.day(issuedOn)),
                  reason !== "" && h.div.class("faint small").children(reason),
                  einvoice !== null &&
                    h.div
                      .class("small")
                      .children(
                        ElectronicLinks(h, words, (syntax) =>
                          addressIn(visit.site, addresses.staffDocuments.correctionXml({ params: { id, syntax } })),
                        ),
                      ),
                ),
                h.div(format.money({ amount: total, currency })),
              ),
            ),
          ),
        );

      /** What else it belongs to. */
      const related = ({ hold, objection, orders, replacedBy, replaces }: StaffInvoiceView) =>
        (hold?._tag === "Payment" ||
          objection !== null ||
          replacedBy !== null ||
          Array.isReadonlyArrayNonEmpty(orders) ||
          Array.isReadonlyArrayNonEmpty(replaces)) &&
        Part(
          h,
          { title: frame.related },
          Facts(h, [
            [
              titles.Order,
              Array.isReadonlyArrayEmpty(orders)
                ? null
                : h.div
                    .class("row")
                    .children(Array.map(orders, (order) => h.span.key(order.id).children(OrderLink(h, visit, order)))),
            ],
            [
              titles.Ticket,
              objection === null
                ? null
                : visit.may("support")
                  ? h.a
                      .attr("href", StaffRoute.Ticket.href({ params: { id: objection.id } }))
                      .children(objection.number)
                  : objection.number,
            ],
            [own.awaitedReference, hold?._tag === "Payment" ? hold.reference : null],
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
        );

      const lines = (invoice: StaffInvoiceView) => {
        const { currency } = invoice.total;
        const money = (amount: (typeof invoice.total)["amount"]) => format.money({ amount, currency });
        // What debit notes added is on them.
        const rows = Array.filter(invoice.lines, ({ correctionId }) => correctionId === null);
        return Table(h, words, {
          rows,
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
                      standing !== "billed" && Status(h, "quiet", vocabulary.standing[standing]),
                    ),
                  FieldLines(h, words, fields),
                );
              },
            },
            ...(Array.some(rows, ({ credited }) => credited !== 0)
              ? [
                  {
                    name: billing.corrections.takenBack,
                    cell: ({ credited }: (typeof rows)[number]) => (credited === 0 ? null : money(credited)),
                    isNumber: true,
                  },
                ]
              : []),
            { name: document.amount, cell: ({ amount }) => money(amount), isNumber: true },
          ],
          sums: [
            ...sumsOf({ ...invoice, currency, total: invoice.total.amount }, words),
            ...settlementOf({ ...invoice, currency, total: invoice.total.amount }, words),
          ],
        });
      };

      return LoadedPage(h, words, h.queries.invoice, (invoice) => {
        const { balance, customer, dueOn, hold, isProforma, issuedOn, number, status, total } = invoice;
        const open = openOf(invoice);
        const title = isProforma
          ? document.numbered(vocabulary.documentKind.proforma, number ?? "")
          : own.title(number ?? "");
        const forms = (asked: Parameters<typeof InvoiceForms>[1]["props"]["open"]) =>
          InvoiceForms(h, {
            key: refund ?? asked?._tag ?? "none",
            props: { invoice, open: asked },
            onEmit: {
              Finished: () => Message.Finished(),
              Refunded: ({ outcome }) => Message.Refunded({ outcome }),
            },
          });
        return Page(h, {
          props: { title: number === null ? own.draftTitle : title },
          view: (page) => {
            const head = {
              title: page.title(h.h1),
              state: InvoiceState(h, words, texts, { dueOn, hold: hold?._tag ?? null, status }),
              actions: [
                InvoiceActions(h, {
                  props: Struct.pick(invoice, [
                    "balance",
                    "customer",
                    "dueOn",
                    "einvoice",
                    "hold",
                    "id",
                    "isProforma",
                    "lines",
                    "status",
                    "ways",
                  ]),
                  onEmit: { Charged: ({ isBooked }) => Message.Charged({ isBooked }) },
                }),
              ],
            };
            // These need the whole page, and there is nothing to see beside them.
            if (open?._tag === "correction" || open?._tag === "rewriting" || open?._tag === "edit") {
              const writing =
                open._tag === "correction"
                  ? CorrectionForms(h, {
                      key: open.form,
                      props: { invoice, open: open.form },
                      onEmit: { Finished: () => Message.Finished() },
                    })
                  : open._tag === "rewriting"
                    ? RewritingForms(h, {
                        key: open.form,
                        props: { invoice, open: open.form },
                        onEmit: { Written: ({ id }) => Message.Written({ id }) },
                      })
                    : forms(open);
              return h.article.class("stack stack-l").children(Head(h, { ...head, actions: [] }), writing);
            }
            const isLate = status === "unpaid" && dueOn < today;
            return h.div.class("as-is").children(
              Detail(
                h,
                {
                  ...head,
                  notices: [
                    isWaiting && h.p.class("notice notice-warn").attr("role", "status").children(own.waiting),
                    hold !== null &&
                      h.p.class("notice").children(
                        Hold.match(hold, {
                          Payment: () => own.awaitHint,
                          Transfer: ({ until }) => own.transferHint(format.day(until)),
                          Postponed: ({ until }) => own.postponedHint(format.day(until)),
                          Objection: ({ until }) => own.objectionHint(format.day(until)),
                          Promise: ({ until }) => own.promiseHint(format.day(until)),
                          Collections: () => own.collectHint,
                        }),
                      ),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    // A draft has the day on which it was written, and gets the one that counts when it is issued.
                    [document.invoicedOn, status === "draft" ? null : Day(h, words, issuedOn)],
                    [document.dueOn, h.span.class(isLate && "late").children(Day(h, words, dueOn))],
                    [
                      messages.common.payMethods.way,
                      invoice.gateway === null ? null : moduleName(invoice.gateway, words.naming),
                    ],
                    [document.purchaseOrder, invoice.purchaseOrder],
                    [document.total, format.money(total)],
                    [
                      document.balance,
                      status === "unpaid" ? h.span.class(isLate && "late").children(format.money(balance)) : null,
                    ],
                  ]),
                  timeline:
                    status === "draft"
                      ? null
                      : Timeline(h, words, status === "unpaid" ? vocabulary.invoiceStatus.unpaid : null, [
                          [document.invoicedOn, issuedOn],
                          [document.dueOn, dueOn],
                          [own.awaited, waitsUntil(hold)],
                          [document.paidOn, invoice.paidOn],
                        ]),
                  aside: [
                    Array.isReadonlyArrayNonEmpty(invoice.payments) && payments(invoice),
                    Array.isReadonlyArrayNonEmpty(invoice.corrections) && corrections(invoice),
                    Part(h, { title: document.billTo }, PartyLines(h, words, invoice.buyer, invoice.fields)),
                    related(invoice),
                    CustomerBeside(h, { props: { customer } }),
                    NotesAbout(h, { props: { about: { _tag: "Invoice", id: invoice.id } } }),
                  ],
                },
                lines(invoice),
                invoice.notes !== "" &&
                  Part(h, { title: document.notes }, h.p.class("written").children(invoice.notes)),
                invoice.einvoice === "peppol" && Deliveries(h, { props: { invoiceId: invoice.id } }),
                ProjectsOf(h, { props: { of: { _tag: "Invoice", invoiceId: invoice.id } } }),
              ),
              forms(open ?? null),
            );
          },
        });
      });
    },
  })
  .pipe(Component.provide(GetInvoice.layer));
