/** The custom fields of one's own ticket, which a form in front of it changes at any time, and what it kept from other departments. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFacts, QuestionFields, withGaps, withoutSecrets } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { FilledField, questionsOf } from "#domain/CustomFields";
import { withAnswers, withQuestions } from "#domain/Questions";
import { TicketFieldsInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { either, Reference } from "./Reference.ts";

class FillAsCustomer extends UiHttpApi.CommandService<FillAsCustomer>()("customer/FillAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "fill",
}) {}
class FillAsGuest extends UiHttpApi.CommandService<FillAsGuest>()("customer/FillAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "fill",
}) {}

const FieldsForm = Form.about("FieldsForm", Reference, {
  input: withQuestions(TicketFieldsInput.fields),
  command: either(FillAsCustomer, FillAsGuest),
  args: (values, { key, number }) => ({ key, args: { params: { number }, payload: withAnswers(values) } }),
  forget: ({ questions }) => ({ questions: withoutSecrets(questions) }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const TicketFields = Html.component({
  name: "TicketFields",
  props: Schema.Struct({
    ticket: Reference,
    fields: Schema.Array(FilledField),
    keptFields: Schema.Array(FilledField),
    /** Whether they are being changed. */
    isEdited: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "edit" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { ticket: own } = texts.support;
      const { fields: asked, isEdited, keptFields, ticket } = h.props;
      const { key, number } = ticket;
      const search = key === undefined ? {} : { key };
      return h.div(
        Part(
          h,
          {
            title: own.details,
            more:
              Array.isReadonlyArrayNonEmpty(asked) &&
              Opening(h, {
                props: {
                  label: common.edit,
                  look: "text",
                  href: CustomerRoute.Ticket.href({ params: { number }, search: { ...search, edit: "fields" } }),
                },
              }),
          },
          Array.isReadonlyArrayNonEmpty(asked) && Facts(h, withGaps(words, keptFacts(words, asked))),
          Array.isReadonlyArrayNonEmpty(keptFields) &&
            h.div.class("stack").children(h.h3(own.kept), Facts(h, keptFacts(words, keptFields))),
        ),
        Front(h, {
          props: { title: isEdited ? own.details : null, name: "edit" },
          slots: {
            form: isEdited
              ? FieldsForm(h, {
                  props: { subject: ticket, initial: { questions: questionsOf(asked) } },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      ...QuestionFields(h, words, fields, fields.cell("questions"), asked),
                      fields.finish(common.save, CustomerRoute.Ticket.href({ params: { number }, search })),
                    );
                  },
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([FillAsCustomer.layer, FillAsGuest.layer, Close.layer]));
