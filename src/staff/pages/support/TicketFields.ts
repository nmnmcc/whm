/** The custom fields of a ticket, which staff change where they see them, and what it kept from other departments. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFacts, QuestionFields, withoutSecrets } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { questionsOf, withAnswers, withQuestions } from "#domain/CustomFields";
import { ActivityId, TicketId } from "#domain/Ids";
import { StaffTicketView, TicketFieldsInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class FillTicket extends UiHttpApi.CommandService<FillTicket>()("staff/FillTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "fill",
}) {}

const Latest = Schema.NullOr(ActivityId);

const FieldsForm = Form.about("FieldsForm", Schema.Struct({ id: TicketId, seen: Latest }), {
  input: withQuestions(TicketFieldsInput.fields),
  command: FillTicket,
  args: (values, { id, seen }) => ({ params: { id }, payload: { ...withAnswers(values), seen } }),
  forget: ({ questions }) => ({ questions: withoutSecrets(questions) }),
});

const Message = UiSchema.TaggedEnum({ Filled: { latest: Latest } });
const Events = UiSchema.TaggedEnum({ Filled: { latest: Latest } });

export const TicketFields = Html.component({
  name: "TicketFields",
  props: Schema.Struct({
    ticket: StaffTicketView,
    /** The last thing of the ticket that the reader knows of. */
    seen: Latest,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Filled: ($, { latest }) => $.emit(Events.Filled({ latest })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { seen, ticket } = h.props;
      const { fields: asked, id, keptFields } = ticket;
      return h.section.class("card stack").children(
        h.h2(own.fields),
        Array.isReadonlyArrayNonEmpty(asked) &&
          FieldsForm(h, {
            props: { subject: { id, seen }, initial: { questions: questionsOf(asked) } },
            onEmit: { Sent: ({ result }) => Message.Filled({ latest: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                ...QuestionFields(h, words, fields, fields.cell("questions"), asked),
                fields.submit(words.messages.common.save),
              );
            },
          }),
        Array.isReadonlyArrayNonEmpty(keptFields) &&
          h.div.class("stack").children(h.h3(own.keptFields), Facts(h, keptFacts(words, keptFields))),
      );
    },
  })
  .pipe(Component.provide(FillTicket.layer));
