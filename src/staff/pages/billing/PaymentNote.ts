/** What staff have noted about a payment, which is written where it is read. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { TransactionId } from "#domain/Ids";
import { TransactionEdit, TransactionView } from "#domain/Payments";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class NotePayment extends UiHttpApi.CommandService<NotePayment>()("staff/NotePayment", {
  ...commands,
  group: "staffBilling",
  endpoint: "editTransaction",
}) {}

const NoteForm = Form.about("PaymentNoteForm", TransactionId, {
  input: TransactionEdit,
  command: NotePayment,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const PaymentNote = Html.component({
  name: "PaymentNote",
  props: Schema.Struct({ transaction: TransactionView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { fee, gateway, id, note, paidOn, reference } = h.props.transaction;
      return NoteForm(h, {
        props: { subject: id, initial: { paidOn, gateway, reference, fee: fee.amount, note } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.area(fields.cell("note"), { label: texts.billing.internalNote, rows: 2 }),
            form.unsaved > 0 && fields.save("side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(NotePayment.layer));
