/** What else can be done with a ticket: to change whose it is, to make two of it, to follow it, and to do away with it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { TicketId } from "#domain/Ids";
import { StaffTicketView } from "#domain/Support";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddMailFilter } from "./Desk.ts";

class RemoveTicket extends UiHttpApi.CommandService<RemoveTicket>()("staff/RemoveTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "remove",
}) {}

class WatchTicket extends UiHttpApi.CommandService<WatchTicket>()("staff/WatchTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "watch",
}) {}

const Subject = Schema.Struct({ id: TicketId, sender: Email });
type Subject = typeof Subject.Type;

const watching = (watches: boolean) =>
  More.doing({ command: WatchTicket, args: ({ id }: Subject) => ({ params: { id }, payload: { watches } }) });

const Entries = More.make("TicketEntries", Subject, {
  watch: watching(true),
  unwatch: watching(false),
  block: More.doing({
    command: AddMailFilter,
    args: ({ sender }: Subject) => ({ payload: { kind: "sender" as const, value: sender } }),
  }),
  remove: More.doing({
    command: RemoveTicket,
    needs: "support.delete",
    args: ({ id }: Subject) => ({ params: { id } }),
  }),
});

const Message = UiSchema.TaggedEnum({ Done: { name: Schema.String } });
const Events = UiSchema.TaggedEnum({ Removed: {} });

export const TicketMenu = Html.component({
  name: "TicketMenu",
  props: Schema.Struct({ ticket: StaffTicketView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Done: ($, { name }) => (name === "remove" ? $.emit(Events.Removed()) : $.model) },
    view: (h) => {
      const { texts, visit } = h.reads;
      const { ticket: own } = texts.support;
      const { id, requester, watchers } = h.props.ticket;
      const isWatched = Array.some(watchers, (watcher) => watcher.id === visit.session?.id);
      return Entries(h, {
        props: {
          subject: { id, sender: requester.email },
          entries: Array.filter(
            [
              isWatched
                ? { name: "unwatch", label: own.unwatch, icon: "notifications_off" }
                : { name: "watch", label: own.watch, icon: "notifications", success: own.watchHint },
              visit.may("support.change") && {
                label: own.describe,
                icon: "edit",
                href: StaffRoute.Ticket.href({ params: { id }, search: { form: "description" } }),
              },
              visit.may("customers") && {
                label: own.move,
                icon: "move_up",
                href: StaffRoute.Ticket.href({ params: { id }, search: { form: "requester" } }),
              },
              requester._tag === "Customer" &&
                visit.may("billing.change") && {
                  label: own.bill,
                  icon: "request_quote",
                  href: StaffRoute.Ticket.href({ params: { id }, search: { form: "bill" } }),
                },
              requester._tag === "Guest" && {
                name: "block",
                label: own.block.label,
                icon: "block",
                doubt: { question: own.block.question(requester.email), consequence: own.block.consequence },
                success: own.block.blocked,
              },
              {
                name: "remove",
                label: own.remove,
                icon: "delete",
                isBad: true,
                doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
              },
            ],
            (entry) => entry !== false,
          ),
        },
        onEmit: { Done: ({ name }) => Message.Done({ name }) },
      });
    },
  })
  .pipe(Component.provide([RemoveTicket.layer, WatchTicket.layer, AddMailFilter.layer]));
