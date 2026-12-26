/** Money that moved: how, what became of it, and what staff can do about it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import { TransactionId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RefundForm } from "./RefundForm.ts";
import { TransactionForm } from "./TransactionForm.ts";

class GetTransaction extends UiHttpApi.QueryService<GetTransaction>()("staff/GetTransaction", {
  ...queries,
  group: "staffBilling",
  endpoint: "transaction",
}) {}

const Message = UiSchema.TaggedEnum({ Saved: { id: TransactionId }, Refunded: {} });

const { Transaction: address } = Router.navigable(StaffRoute);

export const Transaction = Html.component({
  name: "Transaction",
  props: Schema.Struct({ route: StaffRoute.subset(["Transaction"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { transaction: { query: GetTransaction, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      // What was put right may be another entry from now on.
      Saved: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      Refunded: ($) =>
        $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)).send(
          ToastProvider,
          told($.reads.words.messages.common.saved),
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, frame, titles } = texts;
      const own = billing.money;
      const { params, search } = h.props.route;
      const back = StaffRoute.Transaction.href({ params });

      return LoadedPage(h, words, h.queries.transaction, (transaction) => {
        const { admin, amount, credit, customer, fee, gateway, id, invoices, kind, note, reference, related } =
          transaction;
        const { currency } = amount;
        const money = (part: typeof amount.amount) => format.money({ amount: part, currency });
        const isWhole = kind === "payment" || kind === "payout";
        const canMove = visit.may("billing.refunds");

        const refunding = () =>
          RefundForm(h, {
            props: { id, gateway, refundable: transaction.refundable, currency, invoiceId: null, back },
            onEmit: { Sent: () => Message.Refunded() },
          });

        const isRefundable = transaction.refundable > 0 && canMove;
        const isRight = isWhole && !transaction.isStruck;
        const isEditing = search.form === "edit" && isRight;
        const isRefunding = search.form === "refund" && isRefundable;
        return Page(h, {
          props: { title: document.moved(vocabulary.transactionKind[kind], reference) },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: transaction.isStruck && Status(h, "quiet", own.struck),
                  actions: [
                    isRefundable &&
                      LinkButton(h, {
                        label: billing.refunding.title,
                        href: StaffRoute.Transaction.href({ params, search: { form: "refund" } }),
                      }),
                    isRight &&
                      (canMove || visit.may("billing.change")) &&
                      LinkButton(h, {
                        label: common.edit,
                        href: StaffRoute.Transaction.href({ params, search: { form: "edit" } }),
                      }),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [document.amount, format.money(amount)],
                    [own.paidOn, Day(h, words, transaction.paidOn)],
                    [document.method, moduleName(gateway, words.naming)],
                    [billing.fee, fee.amount === 0 ? null : format.money(fee)],
                    [own.asCreditNow, credit === 0 ? null : money(credit)],
                  ]),
                  aside: [
                    Part(
                      h,
                      { title: common.details },
                      Facts(h, [
                        [document.reference, reference],
                        [
                          own.taken,
                          transaction.taken === null
                            ? null
                            : own.takenAt(
                                format.money(transaction.taken.amount),
                                format.exchangeRate(transaction.taken.rate),
                              ),
                        ],
                        [billing.internalNote, note === "" ? null : note],
                        [own.notedBy, admin ?? own.processor],
                        [own.notedOn, Moment(h, words, transaction.createdAt)],
                      ]),
                    ),
                    CustomerBeside(h, { props: { customer } }),
                    NotesAbout(h, { props: { about: { _tag: "Payment", id } } }),
                  ],
                },
                Array.isReadonlyArrayNonEmpty(invoices) &&
                  h.section.class("stack").children(
                    h.h2(titles.Invoices),
                    Table(h, words, {
                      rows: invoices,
                      key: (invoice) => invoice.id,
                      empty: { add: null },
                      columns: [
                        { name: titles.Invoice, cell: (invoice) => InvoiceLink(h, words, visit, invoice) },
                        { name: document.amount, isNumber: true, cell: (invoice) => money(invoice.amount) },
                        {
                          name: null,
                          cell: (invoice) =>
                            invoice.refundable > 0 &&
                            canMove &&
                            h.a
                              .attr(
                                "href",
                                StaffRoute.Invoice.href({ params: { id: invoice.id }, search: { refund: id } }),
                              )
                              .children(billing.refunding.title),
                        },
                      ],
                    }),
                  ),
                Array.isReadonlyArrayNonEmpty(related) &&
                  h.section.class("stack").children(
                    h.h2(frame.related),
                    Table(h, words, {
                      rows: related,
                      key: (one) => one.id,
                      empty: { add: null },
                      columns: [
                        { name: document.day, cell: ({ paidOn }) => Day(h, words, paidOn) },
                        {
                          name: document.reference,
                          cell: (one) =>
                            h.a
                              .attr("href", StaffRoute.Transaction.href({ params: { id: one.id } }))
                              .children(document.moved(vocabulary.transactionKind[one.kind], one.reference)),
                        },
                        { name: document.amount, isNumber: true, cell: (one) => money(one.amount) },
                      ],
                    }),
                  ),
              ),
              Front(h, {
                props: {
                  name: "form",
                  title: isEditing ? own.edit : isRefunding ? billing.refunding.title : null,
                },
                slots: {
                  form: isEditing
                    ? TransactionForm(h, {
                        props: { transaction },
                        onEmit: { Saved: (saved) => Message.Saved({ id: saved.id }) },
                      })
                    : isRefunding
                      ? refunding()
                      : null,
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetTransaction.layer));
