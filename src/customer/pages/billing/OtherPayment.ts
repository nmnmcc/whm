/** The end of a payment that somebody makes for a customer: where the receipt goes, and the button that begins it. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { IconName } from "#components/Icon";
import { Words } from "#components/Words";
import { GatewayName } from "#domain/Modules";
import { SharedCheckout } from "#domain/PaymentLinks";
import { Checkout } from "#domain/Payments";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

/** A link, and to which address it was sent. */
export const SharedLink = Schema.Struct({
  token: Schema.RedactedFromValue(Schema.String),
  recipient: Schema.NullOr(Email),
});

class CheckOutForCustomer extends UiHttpApi.CommandService<CheckOutForCustomer>()("customer/CheckOutForCustomer", {
  ...commands,
  group: "paymentLinks",
  endpoint: "checkOut",
}) {}

const { email } = SharedCheckout.fields;
const Body = Form.about("OtherPaymentForm", Schema.Struct({ token: SharedLink.fields.token, gateway: GatewayName }), {
  input: Schema.Struct({ email }),
  command: CheckOutForCustomer,
  args: (input, { gateway, token }) => ({ params: { token }, payload: { ...input, gateway } }),
});

const Message = UiSchema.TaggedEnum({ Sent: { checkout: Checkout } });
const Events = UiSchema.TaggedEnum({ Begun: { checkout: Checkout, gateway: GatewayName } });

export const OtherPayment = Html.component({
  name: "OtherPayment",
  props: Schema.Struct({
    link: SharedLink,
    gateway: GatewayName,
    /** What the button says. */
    label: Schema.String,
    /** What is taken, and how. */
    effect: Schema.Struct({ icon: IconName, name: Schema.String, end: Schema.String }),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($, { checkout }) => $.emit(Events.Begun({ checkout, gateway: $.props.gateway })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { invoice, share: own } = texts.billing;
      const { effect, gateway, label, link } = h.props;
      return Body(h, {
        props: {
          success: null,
          subject: { token: link.token, gateway },
          initial: { email: link.recipient ?? "" },
        },
        onEmit: { Sent: ({ result }) => Message.Sent({ checkout: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.text(fields.cell("email"), { label: own.receiptTo, type: "email", autocomplete: "email" }),
            Effects(h, words, [effect, { icon: "mail", name: invoice.receipt, end: form.whole.value.email }]),
            fields.submit(label),
          );
        },
      });
    },
  })
  .pipe(Component.provide(CheckOutForCustomer.layer));
