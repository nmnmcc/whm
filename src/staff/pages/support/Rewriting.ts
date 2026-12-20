/** Changes what a message of a ticket says, such as a password that should not be there. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { Writing } from "#components/Writing";
import { ActivityId, TicketId, TicketReplyId } from "#domain/Ids";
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

const Message = UiSchema.TaggedEnum({ Sent: { latest: Schema.NullOr(ActivityId) } });
const Events = UiSchema.TaggedEnum({ Rewritten: { latest: Schema.NullOr(ActivityId) } });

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
    update: { Sent: ($, { latest }) => $.emit(Events.Rewritten({ latest })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { reply, ticketId } = h.props;
      return ReplyForm(h, {
        props: { subject: { id: ticketId, replyId: reply.id }, initial: { message: reply.message } },
        onEmit: { Sent: ({ result }) => Message.Sent({ latest: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            Writing(h, words, form, fields.cell("message"), {
              isOwn: reply.author === "staff",
              field: (control) =>
                fields.area(fields.cell("message"), {
                  label: own.rewrite,
                  hint: own.rewriteHint,
                  rows: 8,
                  control,
                }),
            }),
            fields.finish(words.messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EditReply.layer));
