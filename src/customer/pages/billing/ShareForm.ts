/** The form in front of what is to be paid that makes a link with which somebody else pays it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Day, Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import { InvoiceId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { PaymentLink, PaymentLinkInput } from "#domain/PaymentLinks";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";
import { linkTerms, NoteField, TermsFields, usualTerms } from "./LinkFields.ts";

class SharePayment extends UiHttpApi.CommandService<SharePayment>()("customer/SharePayment", {
  ...commands,
  group: "billing",
  endpoint: "sharePayment",
}) {}

const Body = Form.about("ShareForm", PaymentLinkInput.fields.invoices, {
  input: Schema.Struct({ recipient: PaymentLinkInput.fields.recipient, ...linkTerms }),
  command: SharePayment,
  args: (input, invoices) => ({ payload: { ...input, invoices } }),
  isOnceOnly: true,
});

/** What was made, and who has got a mail with it. */
const Made = Schema.Struct({ link: PaymentLink, recipient: Schema.NullOr(Schema.String) });

const Message = UiSchema.TaggedEnum({ Shared: { made: Made } });

export const ShareForm = Html.component({
  name: "ShareForm",
  props: Schema.Struct({
    /** What is paid with the link. */
    invoices: Schema.NonEmptyArray(Schema.Struct({ id: InvoiceId, number: Schema.String })),
    balance: Money,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Struct({ made: Schema.NullOr(Made) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => ({ made: null }),
    update: { Shared: (_, { made }) => ({ made }) },
    view: (h, { made }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document } = messages;
      const { back, balance, invoices } = h.props;
      const own = texts.billing.share;

      if (made !== null) {
        const { link } = made;
        return h.div.class("stack").children(
          h.p
            .class("notice notice-good")
            .attr("role", "status")
            .children(made.recipient === null ? own.made : own.sentTo(made.recipient)),
          Copyable(h, { props: { text: link.url, isName: true } }),
          Facts(h, [
            [document.balance, format.money(balance)],
            [document.validUntil, Day(h, words, link.until)],
          ]),
          Finish(h, words, back, null),
        );
      }
      return Body(h, {
        props: {
          success: null,
          subject: Array.map(invoices, ({ id }) => id),
          initial: { recipient: null, ...usualTerms(words) },
        },
        onEmit: {
          Sent: ({ result, values }) => Message.Shared({ made: { link: result, recipient: values.recipient } }),
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { recipient: to } = form.whole.value;
          return fields.form(
            // Until it is known whose address they have, they pass the link on themselves.
            !hasUnconfirmedAddress(visit) &&
              fields.optionalText(fields.cell("recipient"), { label: own.recipient, type: "email" }),
            NoteField(words, texts, fields, fields.cell("note")),
            TermsFields(h, words, texts, fields, { days: fields.cell("days"), language: fields.cell("language") }),
            to !== null && fields.checkbox(fields.cell("isEnclosed"), { label: own.enclose }),
            Effects(h, words, [
              ...(to === null ? [] : [{ icon: "mail" as const, name: own.mail, end: to }]),
              {
                icon: "link",
                name: format.list(Array.map(invoices, ({ number }) => number)),
                end: format.money(balance),
              },
            ]),
            fields.finish(to === null ? own.make : own.send, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(SharePayment.layer));
