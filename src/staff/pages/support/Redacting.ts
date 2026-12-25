/** Blacks out words in a ticket and in its mails, such as a password that should not be there. */
import { Array, Number, Option, Schema, String } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { SelectField } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TicketId, TicketReplyId } from "#domain/Ids";
import { placesOf, redacted, Redaction, wordsIn } from "#domain/Redaction";
import { StaffReplyView } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "staffTickets";

class Redact extends UiHttpApi.CommandService<Redact>()("staff/Redact", {
  ...commands,
  group,
  endpoint: "redact",
}) {}
class ForeseeRedaction extends UiHttpApi.QueryService<ForeseeRedaction>()("staff/ForeseeRedaction", {
  ...queries,
  group,
  endpoint: "foreseeRedaction",
}) {}

const RedactionForm = Form.about("RedactionForm", TicketId, {
  input: Redaction,
  command: Redact,
  args: (payload, id) => ({ params: { id }, payload }),
});

const RedactionEffects = Html.component({
  name: "RedactionEffects",
  props: Schema.Struct({ ticketId: TicketId, ...Redaction.fields }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeRedaction,
      args: ({ props: { ticketId, words } }) =>
        Array.isReadonlyArrayEmpty(words) ? undefined : { params: { id: ticketId }, payload: { words } },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide(ForeseeRedaction.layer));

const Message = UiSchema.TaggedEnum({
  Turned: { to: TicketReplyId },
  /** Some of the text is selected, which is not to be blacked out before one says so. */
  Selected: { words: Schema.Array(Schema.String) },
  Sent: {},
});
const Events = UiSchema.TaggedEnum({ Redacted: {} });

/** The words go everywhere in the ticket. To choose a message only turns to it, to select more in there. */
export const Redacting = Html.component({
  name: "Redacting",
  props: Schema.Struct({ ticketId: TicketId, replies: Schema.Array(StaffReplyView), first: StaffReplyView }),
  model: Schema.Struct({ replyId: TicketReplyId, selected: Schema.Array(Schema.String) }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: ({ props }) => ({ replyId: props.first.id, selected: [] }),
    update: {
      Turned: (_, { to }) => ({ replyId: to, selected: [] }),
      Selected: ($, { words }) => ({ ...$.model, selected: words }),
      Sent: ($) => $.emit(Events.Redacted()),
    },
    view: (h, { replyId, selected }) => {
      const { texts, words } = h.reads;
      const { final, newTicket, redaction: own, ticket: roles } = texts.support;
      const { format } = words;
      const { first, replies, ticketId } = h.props;
      const { message } = Option.getOrElse(
        Array.findFirst(replies, ({ id }) => id === replyId),
        () => first,
      );
      return RedactionForm(h, {
        props: { subject: ticketId, initial: { words: [] } },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const cell = fields.cell("words");
          const chosen = cell.value;
          const pieces = Array.map(chosen, (word, index) => ({ word, number: format.number(index + 1) }));
          const text = redacted(message, chosen);
          const more = Array.difference(selected, chosen);
          const places = Number.sumAll(Array.map(replies, (reply) => placesOf(reply.message, chosen).length));
          return fields.form(
            SelectField(h, words, {
              id: "redacted-reply",
              isRequired: true,
              name: "reply",
              label: newTicket.message,
              value: replyId,
              options: Array.map(replies, ({ author, createdAt, id, name }) => ({
                value: id,
                label: Array.join([name ?? roles[author], format.instant(createdAt)], " · "),
              })),
              onPick: (to) => Message.Turned({ to }),
            }),
            fields.composed(
              cell,
              { label: own.text, hint: own.hint },
              h.div.class("stack").children(
                h.textarea
                  .attrs({ readonly: "", rows: "8", "aria-label": own.text })
                  .value(text)
                  .on("selectionchange", ({ selectionEnd, selectionStart }) =>
                    selectionStart === null || selectionEnd === null
                      ? undefined
                      : Message.Selected({ words: wordsIn(String.slice(selectionStart, selectionEnd)(text)) }),
                  ),
                h.div.class("row").children(
                  form.changes(
                    Button(h, {
                      label: own.add,
                      icon: "add",
                      look: "side",
                      isOff: Array.isReadonlyArrayEmpty(more),
                    }),
                    cell.set([...chosen, ...more]),
                  ),
                ),
              ),
            ),
            Array.isReadonlyArrayNonEmpty(pieces) &&
              h.div.key("chosen").children(
                Table(h, words, {
                  rows: pieces,
                  key: ({ word }) => word,
                  isFixed: true,
                  columns: [
                    { name: own.selected, cell: ({ number }) => own.piece(number) },
                    {
                      name: own.length,
                      isNumber: true,
                      cell: ({ word }) => format.number(Array.fromIterable(word).length),
                    },
                    {
                      name: null,
                      cell: ({ number, word }) =>
                        fields.changesBeside(
                          "close",
                          own.remove(number),
                          cell.set(Array.filter(chosen, (other) => other !== word)),
                        ),
                    },
                  ],
                }),
              ),
            RedactionEffects(h, { props: { ticketId, words: chosen } }),
            h.p(final),
            fields.finish(
              places === 0 ? roles.redact : own.send(format.count(places)),
              StaffRoute.Ticket.href({ params: { id: ticketId } }),
              "bad",
            ),
          );
        },
      });
    },
  })
  .pipe(Component.provide(Redact.layer));
