/** Money that moved: how, what became of it, and what staff can do about it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge, Day, Facts, Moment } from "#components/Show";
import { told } from "#components/Submission";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TransactionId } from "#domain/Ids";
import { TransactionEdit } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MoneyFields } from "./MoneyFields.ts";
import { RefundForm } from "./RefundForm.ts";

class GetTransaction extends UiHttpApi.QueryService<GetTransaction>()("staff/GetTransaction", {
  ...queries,
  group: "staffBilling",
  endpoint: "transaction",
}) {}
class EditTransaction extends UiHttpApi.CommandService<EditTransaction>()("staff/EditTransaction", {
  ...commands,
  group: "staffBilling",
  endpoint: "editTransaction",
}) {}
class StrikeTransaction extends UiHttpApi.CommandService<StrikeTransaction>()("staff/StrikeTransaction", {
  ...commands,
  group: "staffBilling",
  endpoint: "strikePayment",
}) {}

const EditForm = Form.about("TransactionForm", TransactionId, {
  input: TransactionEdit,
  command: EditTransaction,
  args: (payload, id) => ({ params: { id }, payload }),
});
const StrikeButton = Action.make("StrikeTransactionButton", TransactionId, {
  command: StrikeTransaction,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Refunded: {} });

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
    update: ($, message) => {
      const next = $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop));
      return Message.match(message, {
        Finished: () => next,
        Refunded: () => next.send(ToastProvider, told($.reads.words.messages.common.saved)),
      });
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, titles } = texts;
      const own = billing.money;
      const { params, search } = h.props.route;
      const back = StaffRoute.Transaction.href({ params });
      const onEmit = { Sent: () => Message.Finished() };

      return LoadedPage(h, words, h.queries.transaction, (transaction) => {
        const { admin, amount, credit, customer, fee, gateway, id, invoices, kind, note, reference, related } =
          transaction;
        const { currency } = amount;
        const money = (part: typeof amount.amount) => format.money({ amount: part, currency });
        const isWhole = kind === "payment" || kind === "payout";
        const canMove = visit.may("billing.refunds");

        const editing = () =>
          EditForm(h, {
            props: {
              subject: id,
              initial: { paidOn: transaction.paidOn, gateway, reference, fee: fee.amount, note },
            },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.p(admin === null ? own.noteHint : own.editHint),
                admin === null
                  ? fields.text(fields.cell("note"), { label: billing.internalNote, hint: billing.onlyStaff })
                  : MoneyFields(
                      h,
                      { texts, words },
                      fields,
                      {
                        paidOn: fields.cell("paidOn"),
                        gateway: fields.cell("gateway"),
                        reference: fields.cell("reference"),
                        fee: fields.cell("fee"),
                        note: fields.cell("note"),
                      },
                      currency,
                    ),
                fields.finish(common.save, back),
              );
            },
          });

        const refunding = () =>
          RefundForm(h, {
            props: { id, gateway, refundable: transaction.refundable, currency, invoiceId: null, back },
            onEmit: { Sent: () => Message.Refunded() },
          });

        const details = () => [
          Facts(h, [
            [document.amount, format.money(amount)],
            [own.paidOn, Day(h, words, transaction.paidOn)],
            [document.method, moduleName(gateway, words.naming)],
            [document.reference, reference],
            [billing.fee, fee.amount === 0 ? null : format.money(fee)],
            [
              own.taken,
              transaction.taken === null
                ? null
                : own.takenAt(format.money(transaction.taken.amount), format.exchangeRate(transaction.taken.rate)),
            ],
            [billing.internalNote, note === "" ? null : note],
            [own.asCreditNow, credit === 0 ? null : money(credit)],
            [own.notedBy, admin ?? own.processor],
            [own.notedOn, Moment(h, words, transaction.createdAt)],
          ]),
          isWhole &&
            h.div.class("row").children(
              transaction.refundable > 0 &&
                canMove &&
                LinkButton(h, {
                  label: billing.refunding.title,
                  href: StaffRoute.Transaction.href({ params, search: { form: "refund" } }),
                  color: "outlined",
                }),
              !transaction.isStruck &&
                LinkButton(h, {
                  label: common.edit,
                  href: StaffRoute.Transaction.href({ params, search: { form: "edit" } }),
                  color: "outlined",
                }),
              !transaction.isStruck &&
                canMove &&
                StrikeButton(h, {
                  props: {
                    subject: id,
                    label: billing.refunding.strike,
                    look: "bad",
                    doubt: { question: own.strikeQuestion(reference), consequence: own.strikeConsequence },
                  },
                }),
              transaction.isStruck &&
                admin !== null &&
                LinkButton(h, {
                  label: own.again,
                  href: StaffRoute.NewTransaction.href({
                    params: { id: customer.id },
                    search: { from: id, ...(kind === "payout" ? { kind } : {}) },
                  }),
                  color: "outlined",
                }),
            ),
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
                        .attr("href", StaffRoute.Invoice.href({ params: { id: invoice.id }, search: { refund: id } }))
                        .children(billing.refunding.title),
                  },
                ],
              }),
            ),
          Array.isReadonlyArrayNonEmpty(related) &&
            h.section.class("stack").children(
              h.h2(own.related),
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
        ];

        const body =
          search.form === "edit" && isWhole && !transaction.isStruck
            ? [editing()]
            : search.form === "refund" && transaction.refundable > 0 && canMove
              ? [refunding()]
              : details();
        return Page(h, {
          props: { title: document.moved(vocabulary.transactionKind[kind], reference) },
          view: (page) =>
            h.article
              .class("stack")
              .children(
                Head(h, { title: page.title(h.h1), state: transaction.isStruck && Badge(h, "quiet", own.struck) }),
                CustomerBar(h, customer),
                ...body,
              ),
        });
      });
    },
  })
  .pipe(Component.provide([GetTransaction.layer, EditTransaction.layer, StrikeTransaction.layer]));
