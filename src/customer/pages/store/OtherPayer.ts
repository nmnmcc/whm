/** Somebody else who is to pay an order: who that is, in a form in front of the checkout, and as it stands there then. */
import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Effects } from "#components/Effects";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import { OtherPayer } from "#domain/PaymentLinks";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { linkTerms, NoteField, TermsFields, usualTerms } from "../billing/LinkFields.ts";
import { OrderPart } from "./OrderPart.ts";

export const PayerNamed = Schema.toType(OtherPayer);
export type PayerNamed = typeof PayerNamed.Type;

/** The server is told of them with the order, and not before. */
class NamePayer extends Command.Service<NamePayer>()("customer/NamePayer", {
  args: { payer: PayerNamed },
  success: PayerNamed,
  error: Failure,
}) {
  static readonly layer = this.toLayer(({ payer }) => Effect.succeed(payer));
}

const Body = Form.make("OtherPayerForm", {
  input: Schema.Struct({ recipient: OtherPayer.fields.recipient, ...linkTerms }),
  command: NamePayer,
  args: (payer) => ({ payer }),
  isFleeting: true,
});

export const OtherPayerForm = Html.component({
  name: "OtherPayerForm",
  props: Schema.Struct({
    /** Who was named before. */
    payer: Schema.NullOr(PayerNamed),
    /** What there is to pay. */
    total: Schema.String,
    /** Whether they can write something. Whoever has no account yet cannot, as nobody knows who sends it. */
    mayWrite: Schema.Boolean,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Named: { payer: PayerNamed } }),
  events: UiSchema.TaggedEnum({ Named: { payer: PayerNamed } }),
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Named: ($, { payer }) => $.emit({ _tag: "Named", payer }) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, mayWrite, payer, total } = h.props;
      const { share } = texts.billing;
      return Body(h, {
        props: {
          success: null,
          subject: null,
          initial: payer === null ? { recipient: "", ...usualTerms(words) } : { ...payer, days: `${payer.days}` },
        },
        onEmit: { Sent: ({ result }) => ({ _tag: "Named" as const, payer: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.text(fields.cell("recipient"), { label: share.recipient, type: "email" }),
            mayWrite && NoteField(words, texts, fields, fields.cell("note")),
            TermsFields(h, words, texts, fields, { days: fields.cell("days"), language: fields.cell("language") }),
            fields.checkbox(fields.cell("isEnclosed"), { label: share.enclose }),
            Effects(h, words, [
              { icon: "mail", name: share.mail, end: form.whole.value.recipient },
              { icon: "invoice", name: texts.store.bill.due, end: total },
            ]),
            fields.finish(words.messages.common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(NamePayer.layer));

/** Takes the place of the ways to pay as long as somebody else is to pay. */
export const PayerPart = <M>(
  h: Html.H<M>,
  words: Wording,
  { billing: { share } }: CustomerTexts,
  { days, recipient }: PayerNamed,
  onRemove: NoInfer<M>,
) => {
  const { format, today } = words;
  const { common } = words.messages;
  return OrderPart(
    h,
    {
      title: common.payMethods.method,
      link: { label: common.edit, href: CustomerRoute.Checkout.href({ search: { form: "payer" } }) },
    },
    h.div.class("stack").children(
      Facts(h, [
        [share.title, recipient],
        [share.lasting, share.until(format.day(addDays(today, days)))],
      ]),
      h.div(Button(h, { label: common.takeOut, onPress: onRemove })),
    ),
  ).key("payer");
};
