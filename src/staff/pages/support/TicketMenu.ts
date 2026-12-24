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
import { watchEntry } from "../../Watch.ts";
import { AddMailFilter } from "./Desk.ts";
import { EditTicket } from "./Filing.ts";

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

const pinning = (pinned: boolean) =>
  More.doing({ command: EditTicket, args: ({ id }: Subject) => ({ params: { id }, payload: { pinned } }) });

const Entries = More.make("TicketEntries", Subject, {
  pin: pinning(true),
  unpin: pinning(false),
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
      const { id, pinned, requester, watchers } = h.props.ticket;
      const isWatched = Array.some(watchers, (watcher) => watcher.id === visit.session?.id);
      return Entries(h, {
        props: {
          subject: { id, sender: requester.email },
          entries: [
            watchEntry(texts, isWatched),
            pinned
              ? { name: "unpin", label: texts.support.tickets.deeds.unpin, icon: "flag" }
              : { name: "pin", label: texts.support.tickets.deeds.pin, icon: "flag" },
            visit.may("support.change") && {
              label: own.describe,
              icon: "edit",
              href: StaffRoute.Ticket.href({ params: { id }, search: { form: "description" } }),
            },
            {
              label: texts.titles.NewTodo,
              icon: "check",
              href: StaffRoute.Todos.href({ search: { edit: "new", of: "Ticket", about: id } }),
            },
            visit.may("support.change") && {
              label: texts.support.merging.title,
              icon: "switch",
              href: StaffRoute.Ticket.href({ params: { id }, search: { form: "merge" } }),
            },
            visit.may("customers") && {
              label: own.move,
              icon: "up",
              href: StaffRoute.Ticket.href({ params: { id }, search: { form: "requester" } }),
            },
            requester._tag === "Customer" &&
              visit.may("billing.change") && {
                label: texts.titles.NewBillable,
                icon: "file",
                href: StaffRoute.Ticket.href({ params: { id }, search: { form: "bill" } }),
              },
            requester._tag === "Customer" &&
              visit.may("billing.change") && {
                label: texts.support.fee.propose,
                icon: "handshake",
                href: StaffRoute.Ticket.href({ params: { id }, search: { form: "propose" } }),
              },
            requester._tag === "Guest" && {
              name: "block",
              label: own.block.label,
              icon: "lock",
              doubt: { question: own.block.question(requester.email), consequence: own.block.consequence },
              success: own.block.blocked,
            },
            {
              name: "remove",
              label: own.remove,
              icon: "delete",
              isBad: true,
              doubt: { question: own.remove, consequence: own.removeConsequence },
            },
          ],
        },
        onEmit: { Done: ({ name }) => Message.Done({ name }) },
      });
    },
  })
  .pipe(Component.provide([RemoveTicket.layer, WatchTicket.layer, AddMailFilter.layer, EditTicket.layer]));
