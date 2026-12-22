/** What can be done with one message of a ticket. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { Words } from "#components/Words";
import { TicketId, TicketReplyId } from "#domain/Ids";
import { StaffReplyView } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class RemoveReply extends UiHttpApi.CommandService<RemoveReply>()("staff/RemoveReply", {
  ...commands,
  group: "staffTickets",
  endpoint: "removeReply",
}) {}

const Subject = Schema.Struct({ id: TicketId, replyId: TicketReplyId });

const Entries = More.make("MessageEntries", Subject, {
  remove: More.doing({
    command: RemoveReply,
    needs: "support.delete",
    args: (params: typeof Subject.Type) => ({ params }),
  }),
});

export const MessageMenu = Html.component({
  name: "MessageMenu",
  props: Schema.Struct({
    ticketId: TicketId,
    reply: StaffReplyView,
    /** What it is called, as there is a menu at each message. */
    label: Schema.String,
    /** Whether it is the only one, without which there is no ticket. */
    isOnly: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { ticket: own } = texts.support;
      const { isOnly, label, reply, ticketId } = h.props;
      const params = { id: ticketId };
      const mayChange = visit.may("support.change") && !reply.held;
      return Entries(h, {
        props: {
          subject: { id: ticketId, replyId: reply.id },
          label,
          entries: Array.filter(
            [
              mayChange && {
                label: words.messages.common.edit,
                icon: "edit",
                href: StaffRoute.Ticket.href({ params, search: { reply: reply.id } }),
              },
              mayChange &&
                !isOnly && {
                  label: own.splitHere,
                  icon: "call_split",
                  href: StaffRoute.SplitTicket.href({ params, search: { reply: reply.id } }),
                },
              reply.mail !== null &&
                visit.sees("IncomingMails") && {
                  label: own.whole,
                  icon: "mail",
                  href: StaffRoute.IncomingMails.href({ search: { open: reply.mail } }),
                },
              !reply.held && {
                name: "remove",
                label: words.messages.common.remove,
                icon: "delete",
                isBad: true,
                doubt: { question: own.removeReply, consequence: own.removeReplyConsequence },
              },
            ],
            (entry) => entry !== false,
          ),
        },
      });
    },
  })
  .pipe(Component.provide(RemoveReply.layer));
