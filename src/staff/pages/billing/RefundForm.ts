/** The form that gives money back, of the part that an invoice got or of what none got. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { Amount } from "#domain/Amount";
import { InvoiceId, TransactionId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Currency } from "#domain/Money";
import { Refund, RefundOutcome } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class PayBack extends UiHttpApi.CommandService<PayBack>()("staff/PayBack", {
  ...commands,
  group: "staffBilling",
  endpoint: "refund",
}) {}

const About = Form.about("RefundForm", TransactionId, {
  input: Refund,
  command: PayBack,
  needs: "billing.refunds",
  args: (payload, id) => ({ params: { id }, payload }),
});

const Sent = { Sent: { outcome: RefundOutcome } };
const Message = UiSchema.TaggedEnum(Sent);
const Events = UiSchema.TaggedEnum(Sent);

/** A processor that can send money back. A bank cannot be asked to. */
const isProcessor = Schema.is(GatewayName.pick(["authorizenet", "gocardless", "mollie", "paypal", "stripe"]));

type Way = (typeof Refund.Encoded)["way"];
const ways: Readonly<Record<Way["_tag"], Way>> = {
  Credit: { _tag: "Credit" },
  Gateway: { _tag: "Gateway" },
  External: { _tag: "External", reference: "" },
};

export const RefundForm = Html.component({
  name: "RefundPart",
  props: Schema.Struct({
    id: TransactionId,
    gateway: Schema.String,
    refundable: Amount,
    currency: Currency,
    /** The invoice that gives its part back, if one got it. */
    invoiceId: Schema.NullOr(InvoiceId),
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($, { outcome }) => $.emit(Events.Sent({ outcome })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { document } = words.messages;
      const { money, refunding } = texts.billing;
      const { back, currency, gateway, id, invoiceId, refundable } = h.props;
      const isOfInvoice = invoiceId !== null;
      const canSend = isProcessor(gateway);
      return About(h, {
        props: {
          subject: id,
          initial: {
            amount: refundable,
            way: isOfInvoice ? ways.Credit : canSend ? ways.Gateway : ways.External,
            ...(isOfInvoice ? { invoiceId } : {}),
            reason: "",
            notify: isOfInvoice,
          },
          // The page tells of it, as only it can lead to the credit note.
          success: null,
        },
        onEmit: { Sent: ({ result }) => Message.Sent({ outcome: result }) },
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
            // What no invoice got and no processor took can only be noted.
            (isOfInvoice || canSend) &&
              fields.segments(kind, {
                label: refunding.way,
                options: [
                  ...(isOfInvoice ? [{ value: "Credit" as const, label: money.asCreditNow }] : []),
                  ...(canSend ? [{ value: "Gateway" as const, label: moduleName(gateway, words.messages) }] : []),
                  { value: "External" as const, label: refunding.done },
                ],
              }),
            way.value._tag === "Gateway" && h.p.class("notice notice-warn").children(refunding.gatewayHint),
            way.value._tag === "External" && h.p(refunding.externalHint),
            way.value._tag === "External" &&
              fields.text(Form.at({ ...way, value: way.value }, "reference"), {
                label: document.reference,
                hint: canSend ? refunding.referenceHint : texts.billing.invoice.noReference,
              }),
            isOfInvoice && fields.text(fields.cell("reason"), { label: refunding.reason, hint: refunding.reasonHint }),
            isOfInvoice && fields.checkbox(fields.cell("notify"), { label: refunding.notify }),
            fields.finish(refunding.title, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(PayBack.layer));
