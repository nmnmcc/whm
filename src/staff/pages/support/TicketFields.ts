/** The custom fields of a ticket, and what it kept from other departments. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFactsWith, QuestionFields, withGaps, withoutSecrets } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Opening } from "#components/Opening";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { questionsOf } from "#domain/CustomFields";
import { ActivityId, FieldId, TicketId } from "#domain/Ids";
import { withAnswers, withQuestions } from "#domain/Questions";
import { StaffTicketView, type TicketField, TicketFieldsInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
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

/** Whether there is anything to show, or to fill in. */
export const hasFields = ({ fields, keptFields }: Pick<StaffTicketView, "fields" | "keptFields">) =>
  Array.isReadonlyArrayNonEmpty(fields) || Array.isReadonlyArrayNonEmpty(keptFields);

export const TicketFields = Html.component({
  name: "TicketFields",
  props: StaffTicketView.mapFields(Struct.pick(["id", "fields", "keptFields"])),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { fields: asked, id, keptFields } = h.props;
      const factsOf = (filled: ReadonlyArray<TicketField>) =>
        Facts(
          h,
          withGaps(
            words,
            keptFactsWith(words, filled, (field) =>
              FieldPassword(h, {
                props: {
                  id: { id, field: field.id },
                  label: texts.sales.service.showPassword,
                  hint: texts.sales.shownHint,
                },
              }),
            ),
          ),
        );
      return h.section.class("card stack").children(
        h.div.class("row-apart").children(
          h.h2(own.fields),
          Array.isReadonlyArrayNonEmpty(asked) &&
            Opening(h, {
              props: {
                label: words.messages.common.edit,
                icon: "edit",
                look: "plain",
                href: StaffRoute.Ticket.href({ params: { id }, search: { form: "fields" } }),
              },
            }),
        ),
        factsOf(asked),
        Array.isReadonlyArrayNonEmpty(keptFields) &&
          h.div.class("stack").children(h.h3(own.keptFields), factsOf(keptFields)),
      );
    },
  })
  .pipe(Component.provide(ShowPassword.layer));

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Filled: {} });

/** Fills them in, or anew. */
export const Filling = Html.component({
  name: "Filling",
  props: Schema.Struct({
    ticketId: TicketId,
    fields: StaffTicketView.fields.fields,
    /** The last thing of the ticket that the reader knows of. */
    seen: Latest,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Filled()) },
    view: (h) => {
      const { words } = h.reads;
      const { fields: asked, seen, ticketId } = h.props;
      return FieldsForm(h, {
        props: { subject: { id: ticketId, seen }, initial: { questions: questionsOf(asked) } },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            ...QuestionFields(h, words, fields, fields.cell("questions"), asked),
            fields.finish(words.messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(FillTicket.layer));
