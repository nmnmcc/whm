/** An invoice: what is open, what can be done about it, what it is for, and the money that came and went. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Badge, Day, Facts, Moment } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { StaffInvoiceView } from "#domain/Invoices";
import { addressIn } from "#domain/Site";
import { moduleName } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";

import { addresses, queries } from "../../Client.ts";
import { CustomerLink, OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceActions } from "./InvoiceActions.ts";
import { InvoiceForms } from "./InvoiceForms.ts";

class GetInvoice extends UiHttpApi.QueryService<GetInvoice>()("staff/GetInvoice", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoice",
}) {}

const Message = UiSchema.TaggedEnum({
  Asked: { isBooked: Schema.Boolean },
  Finished: { isBooked: Schema.Boolean },
});

const { Invoice: address } = Router.navigable(StaffRoute);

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
    },
    view: (h, { isWaiting }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document } = messages;
      const { billing, titles } = texts;
      const own = billing.invoice;
      const { form, refund } = h.props.route.search;

      /** The form that the address asks for, as long as the invoice is in a state for it. */
      const openOf = ({ payments, status }: StaffInvoiceView) => {
        if (refund !== undefined && visit.may("billing.refunds")) {
          return pipe(
            Array.findFirst(payments, ({ id, refundable }) => id === refund && refundable > 0),
            Option.map((payment) => ({ _tag: "refund" as const, payment })),
            Option.getOrUndefined,
          );
        }
        const isPossible = status === "unpaid" || (status === "draft" && form !== "payment");
        return form !== undefined && isPossible ? { _tag: form } : undefined;
      };

      const payments = ({ id, payments: all, total: { currency } }: StaffInvoiceView) => {
        const money = (amount: (typeof all)[number]["amount"]) => format.money({ amount, currency });
        return h.section.class("stack").children(
          h.h2(document.payments),
          Table(h, words, {
            rows: all,
            key: (one) => one.id,
            columns: [
              { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
              {
                name: document.method,
                cell: ({ gateway, refundOf }) =>
                  h.div
                    .class("row")
                    .children(moduleName(gateway, messages), refundOf !== null && Badge(h, "quiet", billing.refund)),
              },
              {
                name: document.reference,
                cell: ({ note, reference }) =>
                  h.div(reference, note !== "" && h.div.class("faint small").children(note)),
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
                  payment.refundable > 0 && visit.may("billing.refunds")
                    ? h.a
                        .attr("href", StaffRoute.Invoice.href({ params: { id }, search: { refund: payment.id } }))
                        .children(billing.refunding.title)
                    : null,
              },
            ],
          }),
        );
      };

      const details = (invoice: StaffInvoiceView) => {
        const { customer, dueOn, issuedOn, lines, notes, order, paidAt, status, total, waived } = invoice;
        const { currency } = total;
        return [
          isWaiting && h.p.class("notice notice-warn").attr("role", "status").children(own.waiting),
          waived && h.p.class("notice").children(own.waived),
          status !== "cancelled" &&
            status !== "refunded" &&
            InvoiceActions(h, {
              props: Struct.pick(invoice, ["balance", "dueOn", "id", "status", "ways"]),
              onEmit: { Charged: ({ isBooked }) => Message.Asked({ isBooked }) },
            }),
          Facts(h, [
            [titles.Customer, CustomerLink(h, visit, customer)],
            [titles.Order, order === null ? null : OrderLink(h, visit, order)],
            // A draft has the day on which it was written, and gets the one that counts when it is issued.
            [document.invoicedOn, status === "draft" ? null : Day(h, words, issuedOn)],
            [document.dueOn, Day(h, words, dueOn)],
            [document.paidOn, paidAt === null ? null : Moment(h, words, paidAt)],
          ]),
          Table(h, words, {
            rows: lines,
            key: (line) => line.id,
            columns: [
              {
                name: document.description,
                cell: ({ description, domainId, serviceId }) => {
                  const href =
                    serviceId !== null && visit.sees("Service")
                      ? StaffRoute.Service.href({ params: { id: serviceId } })
                      : domainId !== null && visit.sees("Domain")
                        ? StaffRoute.Domain.href({ params: { id: domainId } })
                        : undefined;
                  return href === undefined ? description : h.a.attr("href", href).children(description);
                },
              },
              {
                name: document.amount,
                cell: ({ amount }) => format.money({ amount, currency }),
                isNumber: true,
              },
            ],
            sums: [
              ...sumsOf({ ...invoice, currency, total: total.amount }, words),
              ...settlementOf({ ...invoice, currency, total: invoice.total.amount }, words),
            ],
          }),
          Array.isReadonlyArrayNonEmpty(invoice.payments) && payments(invoice),
          notes !== "" && h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
          h.section.class("stack").children(h.h2(document.billTo), PartyLines(h, words, invoice.buyer)),
        ];
      };

      return LoadedPage(h, words, h.queries.invoice, (invoice) => {
        const { dueOn, id, number, status } = invoice;
        const open = openOf(invoice);
        return Page(h, {
          props: { title: number === null ? own.draftTitle : own.title(number) },
          view: (page) =>
            h.article.class("stack stack-l").children(
              h.div.class("row-apart").children(
                h.div
                  .class("row")
                  .children(
                    page.title(h.h1),
                    status === "unpaid" && dueOn < today
                      ? Badge(h, "bad", billing.overdue)
                      : InvoiceBadge(h, words, status),
                  ),
                h.div.class("row").children(
                  status !== "draft" &&
                    visit.sees("Mailings") &&
                    h.a
                      .class("button")
                      .attr("href", StaffRoute.Mailings.href({ search: { invoice: id } }))
                      .children(texts.customers.customer.write),
                  h.a
                    .class("button")
                    .attrs({
                      href: addressIn(visit.site, addresses.staffDocuments.invoice({ params: { id } })),
                      rel: "external",
                    })
                    .children(billing.pdf),
                ),
              ),
              ...(open === undefined
                ? details(invoice)
                : [
                    InvoiceForms(h, {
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
  .pipe(Component.provide(GetInvoice.layer));
