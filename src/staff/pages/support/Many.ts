/** What staff do with several tickets of the list at once. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { Refusals } from "#domain/Several";
import { StaffTicketEntry, type TicketsHandling } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Removing } from "./Removing.ts";

class HandleTickets extends UiHttpApi.CommandService<HandleTickets>()("staff/HandleTickets", {
  ...commands,
  group: "staffTickets",
  endpoint: "handle",
}) {}

const Tickets = Schema.Array(TicketId);
type Tickets = typeof Tickets.Type;

const needs = "support.change";

const handling = (does: TicketsHandling["does"]) =>
  More.doing({ command: HandleTickets, needs, args: (tickets: Tickets) => ({ payload: { does, tickets } }) });

const Deeds = More.make("TicketsDeeds", Tickets, {
  close: handling("close"),
  merge: handling("merge"),
  pin: handling("pin"),
  unpin: handling("unpin"),
});

const Message = UiSchema.TaggedEnum({ Done: { refused: Refusals(Schema.String) }, Removed: {} });

export const TicketsActions = Html.component({
  name: "TicketsActions",
  props: Schema.Struct({ route: StaffRoute.subset(["Tickets"]), chosen: Schema.Array(StaffTicketEntry) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })),
      Removed: ($) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused: [] })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { deedTitles, deeds, mergeHint } = texts.support.tickets;
      const { chosen, route } = h.props;
      const mayRemove = visit.may("support.delete");
      const isRemoving = mayRemove && route.search.form === "remove";
      const entries: ReadonlyArray<More.Entry | false> = [
        { name: "close", label: deeds.close, icon: "check" },
        chosen.length > 1 && {
          name: "merge",
          label: deeds.merge,
          icon: "link",
          doubt: { question: deedTitles.merge(words.format.count(chosen.length)), consequence: mergeHint },
        },
        Array.some(chosen, ({ pinned }) => !pinned) && { name: "pin", label: deeds.pin, icon: "flag" },
        Array.some(chosen, ({ pinned }) => pinned) && { name: "unpin", label: deeds.unpin, icon: "flag" },
        mayRemove && {
          label: deeds.remove,
          icon: "delete",
          isBad: true,
          href: StaffRoute.Tickets.href({ search: { ...route.search, form: "remove" } }),
        },
      ];
      const back = StaffRoute.Tickets.href({ search: Struct.omit(route.search, ["form"]) });
      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject: Array.map(chosen, Struct.get("id")),
            entries: Array.filter(entries, (entry) => entry !== false),
            shown: 2,
          },
          onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
        }),
        Front(h, {
          props: { name: "form", title: isRemoving ? texts.support.removal : null },
          slots: {
            form: isRemoving
              ? Removing(h, { props: { chosen, back }, onEmit: { Removed: () => Message.Removed() } })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([HandleTickets.layer, Close.layer]));
