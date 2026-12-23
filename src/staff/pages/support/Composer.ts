/**
 * Where staff answer a ticket, or leave a note for each other. It takes one
 * line until somebody writes, so that there is room for what was said.
 */
import { IconButton } from "@nmnmcc/material/IconButton";
import { SegmentedButton } from "@nmnmcc/material/SegmentedButton";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { quotesIn } from "#components/Writing";
import { ActivityId, DepartmentId, TicketId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { ReplyInput, StaffReplyInput, StaffReplyView } from "#domain/Support";
import { TicketStatusId } from "#domain/TicketStatus";
import { statusName } from "#localization/Statuses";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  cannedIn,
  ListCannedReplies,
  ListColleagues,
  ListStatuses,
  ListPlaceholders,
  mentionsIn,
  placeholdersIn,
  statusesIn,
} from "./Desk.ts";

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
    status: Schema.NullOr(TicketStatusId),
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

const Message = UiSchema.TaggedEnum({ Sent: { isNote: Schema.Boolean }, Turned: { isOpen: Schema.Boolean } });
const Events = UiSchema.TaggedEnum({ Written: { isNote: Schema.Boolean } });

export const Composer = Html.component({
  name: "Composer",
  props: Schema.Struct({
    ticketId: TicketId,
    departmentId: DepartmentId,
    /** Who gets the answer, and in which language. */
    requester: Schema.String,
    language: Language,
    /** The last thing of the ticket that the reader knows of. */
    seen: Latest,
    /** Whether nobody takes care of the ticket yet, as whoever answers it does from then on. */
    isUntaken: Schema.Boolean,
    /** What was said so far, to be quoted. */
    replies: Schema.Array(StaffReplyView),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    canned: { query: ListCannedReplies, args: () => ({}) },
    statuses: { query: ListStatuses, args: () => ({}) },
    colleagues: { query: ListColleagues, args: () => ({}) },
    placeholders: { query: ListPlaceholders, args: () => ({}) },
  },
})
  .make({
    init: () => ({ isOpen: false }),
    update: {
      Sent: ($, { isNote }) => $.set({ isOpen: false }).emit(Events.Written({ isNote })),
      Turned: (_, { isOpen }) => ({ isOpen }),
    },
    view: (h, { isOpen }) => {
      const { texts, visit, words } = h.reads;
      const { ticket: own } = texts.support;
      const { departmentId, isUntaken, language, replies, requester, seen, ticketId } = h.props;
      const canned = Option.getOrElse(AsyncResult.value(h.queries.canned), Array.empty);
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), Array.empty);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);
      const placeholders = Option.getOrElse(AsyncResult.value(h.queries.placeholders), Array.empty);
      const answered = Array.findFirst(statuses, (status) => status.id === "answered");

      return AnswerForm(h, {
        props: {
          success: own.sent,
          subject: { id: ticketId, seen },
          initial: {
            message: "",
            internal: false,
            status: null,
            enclosures: { files: [], limits: visit.site.files.messages },
          },
        },
        onEmit: { Sent: ({ values }) => Message.Sent({ isNote: values.internal }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const message = fields.cell("message");
          const internal = fields.cell("internal");
          const isNote = internal.value;
          return h.section
            .class("composer", isNote && "message-note")
            .attrs({ "aria-label": own.write, "data-open": isOpen ? "" : undefined })
            .children(
              fields.form(
                h.div.class("composer-kind").children(
                  form.control(h, internal.path, (within, tell) =>
                    SegmentedButton(within, {
                      ariaLabel: own.write,
                      required: true,
                      segments: [
                        { value: "answer", label: own.answer },
                        { value: "note", label: own.note },
                      ],
                      value: [isNote ? "note" : "answer"],
                      onChange: (chosen) => tell(internal.set(Array.contains(chosen, "note"))),
                    }),
                  ),
                ),
                h.p
                  .class("composer-hint small")
                  .attr("role", "status")
                  .children(isNote ? own.noteHint : own.answerHint(requester, endonyms[language])),
                h.div.class("composer-tools").children(
                  IconButton(h, {
                    icon: isOpen ? "keyboard_arrow_down" : "keyboard_arrow_up",
                    ariaLabel: own.tools,
                    onPress: Message.Turned({ isOpen: !isOpen }),
                  }).attrs({ title: own.tools, "aria-expanded": isOpen ? "true" : "false" }),
                ),
                h.div
                  .class("composer-text")
                  // Whoever begins to write sees all that belongs to it.
                  .on("focusin", Message.Turned({ isOpen: true }))
                  .children(
                    fields.writing(message, {
                      label: isNote ? own.note : own.answer,
                      hint: isNote || visit.session === null || visit.session.signature === "" ? undefined : own.signed,
                      rows: 1,
                      isOwn: true,
                      lang: isNote ? undefined : language,
                      ready: [
                        cannedIn(texts, canned, [language, words.house]),
                        quotesIn(
                          words,
                          replies,
                          ({ author, name }) =>
                            name ?? { staff: own.staff, customer: own.customer, guest: own.guest }[author],
                        ),
                        isNote
                          ? mentionsIn(texts, colleagues, departmentId, visit.session)
                          : placeholdersIn(words, texts, placeholders),
                      ],
                      enclosures: fields.cell("enclosures"),
                    }),
                  ),
                h.div.class("composer-status").children(
                  fields.optionalSelect(fields.cell("status"), {
                    label: own.after,
                    none: isNote || Option.isNone(answered) ? own.unchanged : statusName(words, answered.value),
                    // A message does not make a ticket one that waits for staff.
                    options: statusesIn(
                      words,
                      Array.filter(statuses, ({ id, meaning }) => id !== "answered" && meaning !== "waiting"),
                    ),
                  }),
                ),
                fields.submit(isNote ? own.saveNote : own.send),
                !isNote && isUntaken && h.p.class("composer-takes small").children(own.takes),
              ),
            );
        },
      });
    },
  })
  .pipe(
    Component.provide([
      ListCannedReplies.layer,
      ListStatuses.layer,
      ListColleagues.layer,
      ListPlaceholders.layer,
      AnswerTicket.layer,
    ]),
  );
