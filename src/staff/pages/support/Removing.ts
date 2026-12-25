/** Deletes tickets, and can block who sent them. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { type Requester, SomeTickets, StaffTicketEntry, TicketRemoval } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { Texts } from "../../Texts.ts";

const group = "staffTickets";

class RemoveTickets extends UiHttpApi.CommandService<RemoveTickets>()("staff/RemoveTickets", {
  ...commands,
  group,
  endpoint: "removeSome",
}) {}
class ForeseeRemoval extends UiHttpApi.QueryService<ForeseeRemoval>()("staff/ForeseeRemoval", {
  ...queries,
  group,
  endpoint: "foreseeRemoval",
}) {}

const RemovalForm = Form.about("TicketRemovalForm", Schema.Null, {
  input: TicketRemoval,
  command: RemoveTickets,
  args: (payload) => ({ payload }),
});

const RemovalEffects = Html.component({
  name: "RemovalEffects",
  props: SomeTickets,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeRemoval,
      args: ({ props: { tickets } }) => (Array.isReadonlyArrayEmpty(tickets) ? undefined : { payload: { tickets } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide(ForeseeRemoval.layer));

/** The address from which whoever asked writes. */
const senderOf = (requester: Requester) =>
  requester._tag === "Guest" ? requester.email : (requester.contact ?? requester).email;

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Removed: {} });

export const Removing = Html.component({
  name: "RemovingTickets",
  props: Schema.Struct({ chosen: Schema.Array(StaffTicketEntry), back: Schema.String }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Removed()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { final, tickets: own } = texts.support;
      const { format } = words;
      const { back, chosen } = h.props;
      return RemovalForm(h, {
        props: { subject: null, initial: { tickets: Array.map(chosen, Struct.get("id")), block: false } },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const tickets = fields.cell("tickets");
          const kept = Array.filter(chosen, ({ id }) => Array.contains(tickets.value, id));
          const senders = Array.dedupe(Array.map(kept, ({ requester }) => senderOf(requester)));
          return fields.form(
            fields.checks(tickets, {
              label: texts.titles.Tickets,
              options: Array.map(chosen, ({ id, lastReplyAt, requester, subject }) => ({
                value: id,
                label: subject,
                about: senderOf(requester),
                end: format.day(format.dayOf(lastReplyAt)),
              })),
            }),
            fields.checkbox(fields.cell("block"), { label: own.block(format.count(senders.length)) }),
            RemovalEffects(h, { props: { tickets: Array.map(kept, Struct.get("id")) } }),
            h.p(final),
            fields.finish(own.deedTitles.remove(format.count(kept.length)), back, "bad"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(RemoveTickets.layer));
