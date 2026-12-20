/** Where staff answer a ticket, or leave a note for each other. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { ReplyInput, StaffReplyInput } from "#domain/Support";
import { TicketStatus } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCannedReplies } from "./Desk.ts";
import { inserted } from "./Insertion.ts";

const pack = packing(StaffReplyInput);

class AnswerTicket extends UiHttpApi.CommandService<AnswerTicket>()("staff/AnswerTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "answer",
  args: { params: Schema.Struct({ id: TicketId }), input: StaffReplyInput, files: Files },
  request: ({ files, input, params }) => ({ params, payload: pack(input, files) }),
}) {}

const AnswerForm = Form.about("AnswerForm", TicketId, {
  input: Schema.Struct({
    ...ReplyInput.fields,
    internal: Schema.Boolean,
    /** Nothing leaves it to the server what becomes of the ticket. */
    status: Schema.NullOr(TicketStatus),
    enclosures: Enclosures,
  }),
  command: AnswerTicket,
  args: ({ enclosures, internal, message, status }, id) => ({
    params: { id },
    input: { message, internal, ...(status === null ? {} : { status }) },
    files: enclosures.files,
  }),
  // After a note the next message is a note again, so that nothing goes to the other side that was not meant for it.
  forget: (values) => ({ ...values, message: "", status: null, enclosures: { ...values.enclosures, files: [] } }),
});

/** What a message can do besides what it does anyway. */
const outcomes = TicketStatus.pick(["in_progress", "on_hold", "closed"]).literals;

const Message = UiSchema.TaggedEnum({
  Looked: {},
  Selected: { start: Schema.Int, end: Schema.Int },
  Inserted: { end: Schema.Int },
  Placed: {},
  Sent: {},
});

const Text = Html.ref("Text", "textarea");

export const Composer = Html.component({
  name: "Composer",
  props: Schema.Struct({
    ticketId: TicketId,
    /** Who gets the answer, and in which language. */
    requester: Schema.String,
    language: Language,
  }),
  model: Schema.Struct({
    /** Whether the texts are shown that can be inserted. */
    isLooking: Schema.Boolean,
    selection: Schema.NullOr(Schema.Struct({ start: Schema.Int, end: Schema.Int })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { replies: { query: ListCannedReplies, args: () => ({}) } },
})
  .make({
    init: () => ({ isLooking: false, selection: null }),
    update: {
      Looked: ($) => ({ ...$.model, isLooking: !$.model.isLooking }),
      Selected: ($, { end, start }) => ({ ...$.model, selection: { start, end } }),
      // One goes on writing behind what was inserted.
      Inserted: ($, { end }) =>
        $.set({ isLooking: false, selection: { start: end, end } }).run(
          HtmlCommand.focus(Text, () => Message.Placed()),
          HtmlCommand.select(Text, () => Message.Placed(), { start: end, end }),
        ),
      Placed: ($) => $.model,
      Sent: ($) => ({ ...$.model, selection: null }),
    },
    view: (h, { isLooking, selection }) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { ticket: own } = texts.support;
      const { language, requester, ticketId } = h.props;
      const replies = Option.getOrElse(AsyncResult.value(h.queries.replies), Array.empty);

      return AnswerForm(h, {
        props: {
          success: own.sent,
          subject: ticketId,
          initial: {
            message: "",
            internal: false,
            status: null,
            enclosures: { files: [], limits: visit.site.attachments },
          },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const message = fields.cell("message");
          const internal = fields.cell("internal");
          const isNote = internal.value;
          const kind = (isInternal: boolean, label: string) =>
            form
              .changes(h.button.class("button"), internal.set(isInternal))
              .attr("aria-pressed", isInternal === isNote ? "true" : "false")
              .children(label);

          return h.section.class(isNote ? "card message-note" : "card").children(
            fields.form(
              h.h2(own.write),
              h.div
                .class("row")
                .attrs({ role: "group", "aria-label": own.write })
                .children(kind(false, own.answer), kind(true, own.note)),
              h.p
                .class("small")
                .attr("role", "status")
                .children(isNote ? own.noteHint : own.answerHint(requester, endonyms[language])),
              Array.isReadonlyArrayNonEmpty(replies) &&
                h.div.class("stack").children(
                  h.div(
                    h.button
                      .class("button button-plain")
                      .attrs({ type: "button", "aria-expanded": isLooking ? "true" : "false" })
                      .on("click", Message.Looked())
                      .children(own.canned),
                  ),
                  isLooking &&
                    h.ul.class("card stack choices").children(
                      ...Array.map(replies, (reply) => {
                        const { end, text } = inserted(message.value, reply.message, selection);
                        return h.li
                          .key(reply.id)
                          .children(
                            form
                              .changes(h.button.class("button button-plain"), message.set(text))
                              .on("click", Message.Inserted({ end }))
                              .children(reply.name),
                            h.div.class("glimpse faint small").children(reply.message),
                          );
                      }),
                    ),
                ),
              fields.message(message, fields.cell("enclosures"), {
                label: isNote ? own.note : own.answer,
                rows: 8,
                control: h.textarea
                  .ref(Text)
                  .attr("lang", isNote ? undefined : language)
                  .on("selectionchange", ({ selectionEnd, selectionStart }) =>
                    selectionStart === null || selectionEnd === null
                      ? undefined
                      : Message.Selected({ start: selectionStart, end: selectionEnd }),
                  ),
              }),
              fields.optionalSelect(fields.cell("status"), {
                label: own.after,
                none: isNote ? own.unchanged : vocabulary.ticketStatus.answered,
                isExpected: true,
                options: Array.map(outcomes, (value) => ({ value, label: vocabulary.ticketStatus[value] })),
              }),
              fields.submit(isNote ? own.saveNote : own.send),
            ),
          );
        },
      });
    },
  })
  .pipe(Component.provide([ListCannedReplies.layer, AnswerTicket.layer]));
