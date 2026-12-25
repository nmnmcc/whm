/** A ticket beside the list of them, where staff answer one after the other. */
import { Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { opening } from "#components/Panes";
import { PatchAddress } from "#components/Searching";
import { TicketId } from "#domain/Ids";

import { Beside } from "../../Beside.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ticket } from "./Ticket.ts";

const Message = UiSchema.TaggedEnum({ Offered: { id: TicketId } });

export const OpenTicket = Html.component({
  name: "OpenTicket",
  props: Schema.Struct({
    id: TicketId,
    /** The list with the ticket after it. */
    next: Schema.String,
    /** Nobody has opened it: the list begins with it. */
    isOffered: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Offered: ($, { id }) => $.run(opening(id)) },
    subscriptions: ({ props: { id, isOffered } }) => [
      // The address keeps it from now on, so that it stays when it has left the list.
      isOffered && Subscription.make("offered", id, (first) => Stream.succeed(Message.Offered({ id: first }))),
    ],
    view: (h) => {
      const { texts, visit } = h.reads;
      const { id, next } = h.props;
      const route = { _tag: "Ticket" as const, params: { id }, search: {} };
      const open = { label: texts.overview.queue.open, href: StaffRoute.Ticket.href({ params: { id } }) };
      return Beside(h, visit.session, route, { title: texts.titles.Tickets, next, open }, () =>
        Ticket(h, { props: { route } }),
      );
    },
  })
  .pipe(Component.provide(PatchAddress.layer));
