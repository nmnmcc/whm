/** The custom fields of a ticket, which staff change where they see them, and what it kept from other departments. */
import { Array, Predicate, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFactsWith, QuestionFields, withoutSecrets } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { questionsOf, withAnswers, withQuestions } from "#domain/CustomFields";
import { ActivityId, FieldId, TicketId } from "#domain/Ids";
import { StaffTicketView, type TicketField, TicketFieldsInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class FillTicket extends UiHttpApi.CommandService<FillTicket>()("staff/FillTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "fill",
}) {}

class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("staff/ShowTicketPassword", {
  ...commands,
  invalidates: () => [],
  group: "staffTickets",
  endpoint: "showPassword",
}) {}

const FieldPassword = Revealed.make("TicketFieldPassword", Schema.Struct({ id: TicketId, field: FieldId }), {
  command: ShowPassword,
  args: (params) => ({ params }),
  secretOf: ({ password }) => password,
});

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
      const factsOf = (filled: ReadonlyArray<TicketField>) =>
        Facts(
          h,
          keptFactsWith(words, filled, (field) =>
            FieldPassword(h, {
              props: {
                id: { id, field: field.id },
                label: texts.sales.service.showPassword,
                hint: texts.sales.shownHint,
              },
            }),
          ),
        );
      const stored = Array.filter(asked, ({ value }) => Predicate.isObject(value) && value.isStored);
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
        Array.isReadonlyArrayNonEmpty(stored) && factsOf(stored),
        Array.isReadonlyArrayNonEmpty(keptFields) &&
          h.div.class("stack").children(h.h3(own.keptFields), factsOf(keptFields)),
      );
    },
  })
  .pipe(Component.provide([FillTicket.layer, ShowPassword.layer]));
