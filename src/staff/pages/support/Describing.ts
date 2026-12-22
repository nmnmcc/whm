/** What a ticket is called, and who gets copies of what is said in it. */
import { Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { TicketFiling } from "#domain/Support";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { EditTicket } from "./Filing.ts";

const Description = TicketFiling.mapFields(Struct.pick(["subject", "copies"]));

const DescriptionForm = Form.about("DescriptionForm", TicketId, {
  input: Description,
  command: EditTicket,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Described: {} });

export const Describing = Html.component({
  name: "Describing",
  props: Schema.Struct({ ticketId: TicketId, ...Description.fields }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => null,
  update: { Sent: ($) => $.emit(Events.Described()) },
  view: (h) => {
    const { texts, words } = h.reads;
    const { ticket: own, tickets } = texts.support;
    const { copies, subject, ticketId } = h.props;
    return DescriptionForm(h, {
      props: { subject: ticketId, initial: { subject, copies } },
      onEmit: { Sent: () => Message.Sent() },
      view: (form) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.text(fields.cell("subject"), { label: tickets.subject }),
          fields.lines(fields.cell("copies"), { label: own.copies, hint: own.copiesHint, type: "email" }),
          fields.finish(words.messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
        );
      },
    });
  },
});
