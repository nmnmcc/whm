/** What staff do with several tickets of the list at once. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { Refusals } from "#domain/Several";
import { StaffTicketEntry, type TicketsHandling } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffTickets";

class HandleTickets extends UiHttpApi.CommandService<HandleTickets>()("staff/HandleTickets", {
  ...commands,
  group,
  endpoint: "handle",
}) {}
class RemoveTickets extends UiHttpApi.CommandService<RemoveTickets>()("staff/RemoveTickets", {
  ...commands,
  group,
  endpoint: "removeSome",
}) {}

const Tickets = Schema.Array(TicketId);
type Tickets = typeof Tickets.Type;

const needs = "support.change";

const handling = (does: TicketsHandling["does"]) =>
  More.doing({ command: HandleTickets, needs, args: (tickets: Tickets) => ({ payload: { does, tickets } }) });
/** Only those may do it who may delete tickets. */
const removing = (block: boolean) =>
  More.doing({
    command: RemoveTickets,
    needs: "support.delete",
    args: (tickets: Tickets) => ({ payload: { tickets, block } }),
  });

const Deeds = More.make("TicketsDeeds", Tickets, {
  close: handling("close"),
  merge: handling("merge"),
  pin: handling("pin"),
  unpin: handling("unpin"),
  remove: removing(false),
  block: removing(true),
});

const Message = UiSchema.TaggedEnum({ Done: { refused: Refusals(Schema.String) } });

export const TicketsActions = Html.component({
  name: "TicketsActions",
  props: Schema.Struct({ chosen: Schema.Array(StaffTicketEntry) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { deedHints, deedTitles, deeds } = texts.support.tickets;
      const { chosen } = h.props;
      const count = words.format.count(chosen.length);
      const doubt = (deed: keyof typeof deedHints) => ({
        question: deedTitles[deed](count),
        consequence: deedHints[deed],
      });
      const entries: ReadonlyArray<More.Entry | false> = [
        { name: "close", label: deeds.close, icon: "check" },
        chosen.length > 1 && { name: "merge", label: deeds.merge, icon: "link", doubt: doubt("merge") },
        Array.some(chosen, ({ pinned }) => !pinned) && { name: "pin", label: deeds.pin, icon: "flag" },
        Array.some(chosen, ({ pinned }) => pinned) && { name: "unpin", label: deeds.unpin, icon: "flag" },
        { name: "remove", label: deeds.remove, icon: "delete", isBad: true, doubt: doubt("remove") },
        { name: "block", label: deeds.block, icon: "shield", isBad: true, doubt: doubt("block") },
      ];
      return Deeds(h, {
        props: {
          subject: Array.map(chosen, Struct.get("id")),
          entries: Array.filter(entries, (entry) => entry !== false),
          shown: 2,
        },
        onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
      });
    },
  })
  .pipe(Component.provide([HandleTickets.layer, RemoveTickets.layer]));
