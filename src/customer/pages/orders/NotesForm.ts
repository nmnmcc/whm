/** What a customer says about an order that nobody has dealt with yet. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { OrderNotes } from "#domain/Orders";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class NoteOrder extends UiHttpApi.CommandService<NoteOrder>()("customer/NoteOrder", {
  ...commands,
  group: "orders",
  endpoint: "note",
}) {}

const OrderNotesForm = Form.about("OrderNotesForm", OrderId, {
  input: OrderNotes,
  command: NoteOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const { Order: page } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({ Kept: {} });

export const NotesForm = Html.component({
  name: "NotesForm",
  props: Schema.Struct({ id: OrderId, notes: Schema.String }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Kept: ($) => $.run(page.push({ params: { id: $.props.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { id, notes } = h.props;
      return OrderNotesForm(h, {
        props: { success: texts.orders.saved, subject: id, initial: { notes } },
        onEmit: { Sent: () => Message.Kept() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.area(fields.cell("notes"), { label: texts.orders.notes }),
            fields.finish(words.messages.common.save, CustomerRoute.Order.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(NoteOrder.layer));
