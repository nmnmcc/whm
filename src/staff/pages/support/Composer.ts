/** Where staff answer a ticket, or leave a note for each other. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { quotesIn, Writing } from "#components/Writing";
import { ActivityId, TicketId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { ReplyInput, StaffReplyInput, StaffReplyView } from "#domain/Support";
import { TicketStatus } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { cannedIn, ListCannedReplies, placeholdersIn } from "./Desk.ts";

const pack = packing(StaffReplyInput);

class AnswerTicket extends UiHttpApi.CommandService<AnswerTicket>()("staff/AnswerTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "answer",
  args: { params: Schema.Struct({ id: TicketId }), input: StaffReplyInput, files: Files },
  request: ({ files, input, params }) => ({ params, payload: pack(input, files) }),
}) {}

const Latest = Schema.NullOr(ActivityId);

const AnswerForm = Form.about("AnswerForm", Schema.Struct({ id: TicketId, seen: Latest }), {
  input: Schema.Struct({
    ...ReplyInput.fields,
    internal: Schema.Boolean,
    /** Nothing leaves it to the server what becomes of the ticket. */
    status: Schema.NullOr(TicketStatus),
    enclosures: Enclosures,
  }),
  command: AnswerTicket,
  args: ({ enclosures, internal, message, status }, { id, seen }) => ({
    params: { id },
    input: { message, internal, seen, ...(status === null ? {} : { status }) },
    files: enclosures.files,
  }),
  // After a note the next message is a note again, so that nothing goes to the other side that was not meant for it.
  forget: (values) => ({ ...values, message: "", status: null, enclosures: { ...values.enclosures, files: [] } }),
});

/** What a message can do besides what it does anyway. */
const outcomes = TicketStatus.pick(["in_progress", "on_hold", "closed"]).literals;

const Message = UiSchema.TaggedEnum({ Sent: { latest: Latest, isNote: Schema.Boolean } });
const Events = UiSchema.TaggedEnum({ Written: { latest: Latest, isNote: Schema.Boolean } });

export const Composer = Html.component({
  name: "Composer",
  props: Schema.Struct({
    ticketId: TicketId,
    /** Who gets the answer, and in which language. */
    requester: Schema.String,
    language: Language,
    /** The last thing of the ticket that the reader knows of. */
    seen: Latest,
    /** What was said so far, to be quoted. */
    replies: Schema.Array(StaffReplyView),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { canned: { query: ListCannedReplies, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Sent: ($, { isNote, latest }) => $.emit(Events.Written({ latest, isNote })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { ticket: own } = texts.support;
      const { language, replies, requester, seen, ticketId } = h.props;
      const canned = Option.getOrElse(AsyncResult.value(h.queries.canned), Array.empty);

      return AnswerForm(h, {
        props: {
          subject: { id: ticketId, seen },
          initial: {
            message: "",
            internal: false,
            status: null,
            enclosures: { files: [], limits: visit.site.attachments },
          },
        },
        onEmit: { Sent: ({ result, values }) => Message.Sent({ latest: result, isNote: values.internal }) },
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
              Writing(h, words, form, message, {
                isOwn: true,
                lang: isNote ? undefined : language,
                ready: [
                  cannedIn(texts, canned),
                  quotesIn(
                    words,
                    replies,
                    ({ author, name }) =>
                      name ?? { staff: own.staff, customer: own.customer, guest: own.guest }[author],
                  ),
                  ...(isNote ? [] : [placeholdersIn(texts)]),
                ],
                field: (control) =>
                  fields.message(message, fields.cell("enclosures"), {
                    label: isNote ? own.note : own.answer,
                    hint: isNote || visit.session === null || visit.session.signature === "" ? undefined : own.signed,
                    rows: 8,
                    control,
                  }),
              }),
              fields.optionalSelect(fields.cell("status"), {
                label: own.after,
                none: isNote ? own.unchanged : vocabulary.ticketStatus.answered,
                isExpected: true,
                options: Array.map(outcomes, (value) => ({ value, label: vocabulary.ticketStatus[value] })),
              }),
              fields.submit(isNote ? own.saveNote : own.send, own.sent),
            ),
          );
        },
      });
    },
  })
  .pipe(Component.provide([ListCannedReplies.layer, AnswerTicket.layer]));
