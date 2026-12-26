/** The forms about one invoice: what it says, a payment that arrived, its end, and money that goes back. The short ones stand in front of it. */
import { Array, Match, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { WayField } from "#components/PayMethods";
import { Words } from "#components/Words";
import { addDays, max } from "#domain/CalendarDate";
import { PaymentAwaited, usualWait } from "#domain/Hold";
import { InvoiceId } from "#domain/Ids";
import { Deferral, InvoiceEdit, StaffInvoiceView, usualDays, WayChoice, Withdrawal } from "#domain/Invoices";
import { ReceivedPayment, RefundOutcome, StaffPaymentView } from "#domain/Payments";

import { commands } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceFields } from "./InvoiceFields.ts";
import { PaymentEffects, readPayment } from "./MoneyEffects.ts";
import { MoneyFields, recording, usualWay } from "./MoneyFields.ts";
import { RefundForm } from "./RefundForm.ts";
import { TimeField } from "./TimeField.ts";

class EditInvoice extends UiHttpApi.CommandService<EditInvoice>()("staff/EditInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "editInvoice",
}) {}
class AddPayment extends UiHttpApi.CommandService<AddPayment>()("staff/AddPayment", {
  ...commands,
  group: "staffBilling",
  endpoint: "addPayment",
}) {}
export class CancelInvoice extends UiHttpApi.CommandService<CancelInvoice>()("staff/CancelInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "cancelInvoice",
}) {}
class DeferInvoice extends UiHttpApi.CommandService<DeferInvoice>()("staff/DeferInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "deferInvoice",
}) {}
class ChooseWay extends UiHttpApi.CommandService<ChooseWay>()("staff/ChooseWay", {
  ...commands,
  group: "staffBilling",
  endpoint: "chooseWay",
}) {}
class AwaitInvoice extends UiHttpApi.CommandService<AwaitInvoice>()("staff/AwaitInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "holdInvoice",
}) {}

const EditForm = Form.about("InvoiceForm", InvoiceId, {
  input: InvoiceEdit,
  command: EditInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});
const PaymentForm = Form.about("PaymentForm", InvoiceId, {
  input: ReceivedPayment,
  command: AddPayment,
  args: (payload, id) => ({ params: { id }, payload }),
});
const CancelForm = Form.about("CancelForm", InvoiceId, {
  input: Withdrawal,
  command: CancelInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});
const DeferForm = Form.about("DeferForm", InvoiceId, {
  input: Deferral,
  command: DeferInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});
const WayForm = Form.about("WayForm", InvoiceId, {
  input: WayChoice,
  command: ChooseWay,
  args: (payload, id) => ({ params: { id }, payload }),
});
const AwaitForm = Form.about("AwaitForm", InvoiceId, {
  input: PaymentAwaited,
  command: AwaitInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Ended = { Finished: {}, Refunded: { outcome: RefundOutcome } };
const Message = UiSchema.TaggedEnum(Ended);
const Events = UiSchema.TaggedEnum(Ended);

export const InvoiceForms = Html.component({
  name: "InvoiceForms",
  props: Schema.Struct({
    invoice: StaffInvoiceView,
    /** The form that is open, if one is. */
    open: Schema.NullOr(
      Schema.TaggedUnion({
        edit: {},
        payment: {},
        cancel: {},
        defer: {},
        way: {},
        await: {},
        refund: { payment: StaffPaymentView },
      }),
    ),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.emit(Events.Finished()),
      Refunded: ($, { outcome }) => $.emit(Events.Refunded({ outcome })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { messages, today } = words;
      const { common } = messages;
      const { billing } = texts;
      const { invoice: own, refunding } = billing;
      const { invoice, open } = h.props;
      const { id } = invoice;
      const { currency } = invoice.total;
      const back = StaffRoute.Invoice.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };
      const coversTime = Array.some(invoice.lines, (line) => line.coversTime && line.standing === "billed");

      const editing = () =>
        EditForm(h, {
          props: {
            subject: id,
            initial: {
              due: invoice.dueOn,
              notes: invoice.notes,
              lines: Array.map(invoice.lines, (line) => ({
                id: line.id,
                description: line.description,
                amount: line.amount,
                taxable: line.taxable,
              })),
            },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              InvoiceFields(
                h,
                { texts, visit, words },
                form,
                {
                  due: fields.cell("due"),
                  lines: fields.cell("lines"),
                  notes: fields.cell("notes"),
                },
                {
                  currency,
                  language: invoice.language,
                  ...(coversTime ? { linesHint: own.editHint } : {}),
                },
              ),
              fields.finish(common.save, back),
            );
          },
        });

      const paying = () =>
        ChosenCustomer(h, {
          props: { chosen: invoice.customer.id },
          view: ({ card }) =>
            h.div.children(
              Loaded(h, words, card, ({ email }) =>
                PaymentForm(h, {
                  props: {
                    subject: id,
                    initial: {
                      paidOn: today,
                      gateway: usualWay(words.naming),
                      reference: "",
                      amount: invoice.balance.amount,
                      fee: 0,
                      note: "",
                      notify: true,
                    },
                  },
                  onEmit,
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const { value } = form.whole;
                    return fields.form(
                      MoneyFields(
                        h,
                        { texts, words },
                        fields,
                        {
                          paidOn: fields.cell("paidOn"),
                          gateway: fields.cell("gateway"),
                          reference: fields.cell("reference"),
                          amount: fields.cell("amount"),
                          fee: fields.cell("fee"),
                          note: fields.cell("note"),
                        },
                        { currency, direction: "in", hint: billing.money.owing(words.format.money(invoice.balance)) },
                      ),
                      fields.checkbox(fields.cell("notify"), { label: billing.money.mailTo(email) }),
                      PaymentEffects(h, { props: { id, payment: readPayment(value), email } }),
                      fields.finish(recording({ texts, words }, value.amount, currency), back),
                    );
                  },
                }),
              ),
            ),
        });

      const cancelling = () =>
        CancelForm(h, {
          props: { subject: id, initial: { time: coversTime ? "rebilled" : null, reason: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.cancelConsequence),
              // A draft or proforma needs no credit note.
              invoice.status === "unpaid" &&
                !invoice.isProforma &&
                fields.text(fields.cell("reason"), { label: own.cancelReason }),
              coversTime && TimeField(fields, texts, fields.cell("time")),
              fields.finish(own.cancel, back),
            );
          },
        });

      const deferring = () =>
        DeferForm(h, {
          props: { subject: id, initial: { due: addDays(max(invoice.dueOn, today), usualDays) } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.deferHint),
              fields.day(fields.cell("due"), { label: own.deferUntil }),
              fields.finish(common.save, back),
            );
          },
        });

      const choosing = () =>
        WayForm(h, {
          props: { subject: id, initial: { gateway: invoice.gateway } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(WayField(fields, words, fields.cell("gateway")), fields.finish(common.save, back));
          },
        });

      const awaiting = () =>
        AwaitForm(h, {
          props: { subject: id, initial: { _tag: "Payment", until: addDays(today, usualWait) } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.awaitHint),
              fields.day(fields.cell("until"), { label: own.awaitUntil }),
              fields.finish(common.save, back),
            );
          },
        });

      const payingBack = ({ gateway, id: payment, refundable }: StaffPaymentView) =>
        RefundForm(h, {
          props: { id: payment, gateway, refundable, currency, invoiceId: id, back },
          onEmit: { Sent: ({ outcome }) => Message.Refunded({ outcome }) },
        });

      if (open?._tag === "edit") return h.section.class("card stack").children(h.h2(own.edit), editing());

      /** What stands in front of the invoice, with what it is called. */
      const [title, form] =
        open === null
          ? ([null, null] as const)
          : Match.valueTags(open, {
              payment: () => [own.enter, paying()] as const,
              cancel: () => [own.cancel, cancelling()] as const,
              defer: () => [own.defer, deferring()] as const,
              way: () => [common.payMethods.chooseWay, choosing()] as const,
              await: () => [own.await, awaiting()] as const,
              refund: ({ payment }) => [refunding.title, payingBack(payment)] as const,
            });
      return Front(h, {
        props: { name: open?._tag === "refund" ? "refund" : "form", title },
        slots: { form: h.div.key(open?._tag ?? "none").children(form) },
      });
    },
  })
  .pipe(
    Component.provide([
      EditInvoice.layer,
      ListProductOffers.layer,
      customerQueries,
      AddPayment.layer,
      CancelInvoice.layer,
      DeferInvoice.layer,
      ChooseWay.layer,
      AwaitInvoice.layer,
    ]),
  );
