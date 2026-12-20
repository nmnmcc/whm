/** The forms about one invoice: what it says, a payment that arrived, its end, and money that goes back. */
import { Array, Match, pipe, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { addDays, max } from "#domain/CalendarDate";
import { PaymentAwaited, usualWait } from "#domain/Hold";
import { InvoiceId, TransactionId } from "#domain/Ids";
import { Deferral, InvoiceEdit, StaffInvoiceView, usualDays, Withdrawal } from "#domain/Invoices";
import { GatewayName } from "#domain/Modules";
import { ReceivedPayment, Refund, StaffPaymentView } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { InvoiceFields } from "./InvoiceFields.ts";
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
class AwaitInvoice extends UiHttpApi.CommandService<AwaitInvoice>()("staff/AwaitInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "holdInvoice",
}) {}
class PayBack extends UiHttpApi.CommandService<PayBack>()("staff/PayBack", {
  ...commands,
  group: "staffBilling",
  endpoint: "refund",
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
const AwaitForm = Form.about("AwaitForm", InvoiceId, {
  input: PaymentAwaited,
  command: AwaitInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});
const RefundForm = Form.about("RefundForm", TransactionId, {
  input: Refund,
  command: PayBack,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** Whether it has happened already. If not, the processor will tell. */
const Finished = { Finished: { isBooked: Schema.Boolean } };
const Message = UiSchema.TaggedEnum(Finished);
const Events = UiSchema.TaggedEnum(Finished);

/** A processor that can send money back. A bank cannot be asked to. */
const isProcessor = Schema.is(GatewayName.pick(["paypal", "stripe"]));

type Way = (typeof Refund.Encoded)["way"];
const ways: Readonly<Record<Way["_tag"], Way>> = {
  Credit: { _tag: "Credit" },
  Gateway: { _tag: "Gateway" },
  External: { _tag: "External", reference: "" },
};

export const InvoiceForms = Html.component({
  name: "InvoiceForms",
  props: Schema.Struct({
    invoice: StaffInvoiceView,
    open: Schema.TaggedUnion({
      edit: {},
      payment: {},
      cancel: {},
      defer: {},
      await: {},
      refund: { payment: StaffPaymentView },
    }),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Finished: ($, { isBooked }) => $.emit(Events.Finished({ isBooked })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { messages, today } = words;
      const { common, document } = messages;
      const { billing } = texts;
      const { invoice: own, refunding } = billing;
      const { invoice, open } = h.props;
      const { id } = invoice;
      const { currency } = invoice.total;
      const back = StaffRoute.Invoice.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished({ isBooked: true }) };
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
                { texts, words },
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

      const paying = () => {
        const gateways: ReadonlyArray<string> = invoice.ways?.gateways ?? [];
        return PaymentForm(h, {
          props: {
            subject: id,
            initial: { gateway: gateways[0] ?? "", reference: "", amount: invoice.balance.amount, fee: 0, note: "" },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const gateway = fields.cell("gateway");
            const isKnown = Array.contains(gateways, gateway.value);
            return fields.form(
              h.p(own.enterHint),
              fields.select(
                { ...gateway, path: "way", value: isKnown ? gateway.value : "" },
                {
                  label: document.method,
                  options: [
                    ...Array.map(gateways, (value) => ({ value, label: moduleName(value, words.messages) })),
                    { value: "", label: own.otherWay },
                  ],
                },
              ),
              !isKnown && fields.text(gateway, { label: own.nameOfWay }),
              fields.text(fields.cell("reference"), { label: document.reference, hint: own.referenceHint }),
              fields.amount(fields.cell("amount"), currency, { label: document.amount }),
              fields.amount(fields.cell("fee"), currency, { label: billing.fee, hint: own.feeHint }),
              fields.text(fields.cell("note"), { label: billing.internalNote, hint: billing.onlyStaff }),
              fields.finish(common.save, back),
            );
          },
        });
      };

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
                fields.text(fields.cell("reason"), { label: own.cancelReason, hint: own.cancelReasonHint }),
              coversTime && TimeField(fields, texts, fields.cell("time"), { label: own.time, hint: own.timeHint }),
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

      const awaiting = () =>
        AwaitForm(h, {
          props: { subject: id, initial: { _tag: "Payment", until: addDays(today, usualWait) } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.awaitHint),
              fields.day(fields.cell("until"), { label: own.awaitUntil, hint: own.awaitUntilHint }),
              fields.finish(common.save, back),
            );
          },
        });

      const payingBack = ({ gateway, id: payment, refundable }: StaffPaymentView) =>
        RefundForm(h, {
          props: { subject: payment, initial: { amount: refundable, way: ways.Credit, reason: "", notify: true } },
          onEmit: { Sent: ({ result }) => Message.Finished(result) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const way = fields.cell("way");
            const kind: Form.Cell<Way["_tag"], typeof Refund.Encoded> = {
              path: "way",
              value: way.value._tag,
              set: (tag) => way.set(ways[tag]),
            };
            return fields.form(
              fields.amount(fields.cell("amount"), currency, { label: document.amount }),
              fields.select(kind, {
                label: refunding.way,
                options: [
                  { value: "Credit", label: refunding.credit },
                  ...(isProcessor(gateway)
                    ? [{ value: "Gateway" as const, label: refunding.gateway(moduleName(gateway, words.messages)) }]
                    : []),
                  { value: "External", label: refunding.external },
                ],
              }),
              way.value._tag === "Gateway" && h.p.class("notice notice-warn").children(refunding.gatewayHint),
              way.value._tag === "External" &&
                fields.text(Form.at({ ...way, value: way.value }, "reference"), {
                  label: document.reference,
                  hint: refunding.externalHint,
                }),
              fields.text(fields.cell("reason"), { label: refunding.reason, hint: refunding.reasonHint }),
              fields.checkbox(fields.cell("notify"), { label: refunding.notify }),
              fields.finish(refunding.title, back),
            );
          },
        });

      return h.section.class("card stack").children(
        ...pipe(
          Match.value(open),
          Match.tagsExhaustive({
            edit: () => [h.h2(own.edit), editing()] as const,
            payment: () => [h.h2(own.enter), paying()] as const,
            cancel: () => [h.h2(own.cancel), cancelling()] as const,
            defer: () => [h.h2(own.defer), deferring()] as const,
            await: () => [h.h2(own.await), awaiting()] as const,
            refund: ({ payment }) => [h.h2(refunding.title), payingBack(payment)] as const,
          }),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      EditInvoice.layer,
      ListProductOffers.layer,
      AddPayment.layer,
      CancelInvoice.layer,
      DeferInvoice.layer,
      AwaitInvoice.layer,
      PayBack.layer,
    ]),
  );
