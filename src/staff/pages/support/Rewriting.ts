/** Changes what a message of a ticket says, such as a password that should not be there. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { TicketId, TicketReplyId } from "#domain/Ids";
import { ReplyInput, StaffReplyView } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class EditReply extends UiHttpApi.CommandService<EditReply>()("staff/EditReply", {
  ...commands,
  group: "staffTickets",
  endpoint: "editReply",
}) {}

const ReplyForm = Form.about("ReplyForm", Schema.Struct({ id: TicketId, replyId: TicketReplyId }), {
  input: ReplyInput,
  command: EditReply,
  args: (payload, params) => ({ params, payload }),
});

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Rewritten: {} });

export const Rewriting = Html.component({
  name: "Rewriting",
  props: Schema.Struct({ ticketId: TicketId, reply: StaffReplyView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Rewritten()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { reply, ticketId } = h.props;
      return ReplyForm(h, {
        props: { subject: { id: ticketId, replyId: reply.id }, initial: { message: reply.message } },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.writing(fields.cell("message"), {
              label: own.rewrite,
              hint: own.rewriteHint,
              rows: 8,
              isOwn: reply.author === "staff",
            }),
            fields.finish(words.messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EditReply.layer));
