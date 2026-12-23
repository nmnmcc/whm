/** The custom fields of one's own ticket, which can be changed at any time, and what it kept from other departments. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFacts, QuestionFields, withoutSecrets } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { FilledField, questionsOf } from "#domain/CustomFields";
import { withAnswers, withQuestions } from "#domain/Questions";
import { TicketFieldsInput } from "#domain/Support";

import { commands } from "../../Client.ts";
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

export const TicketFields = Html.component({
  name: "TicketFields",
  props: Schema.Struct({
    ticket: Reference,
    fields: Schema.Array(FilledField),
    keptFields: Schema.Array(FilledField),
  }),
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
      const { fields: asked, keptFields, ticket } = h.props;
      return h.section.class("card stack").children(
        h.h2(own.details),
        Array.isReadonlyArrayNonEmpty(asked) &&
          FieldsForm(h, {
            props: { subject: ticket, initial: { questions: questionsOf(asked) } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.p.class("small faint").children(own.detailsHint),
                ...QuestionFields(h, words, fields, fields.cell("questions"), asked),
                fields.save(),
              );
            },
          }),
        Array.isReadonlyArrayNonEmpty(keptFields) &&
          h.div.class("stack").children(h.h3(own.kept), Facts(h, keptFacts(words, keptFields))),
      );
    },
  })
  .pipe(Component.provide([FillAsCustomer.layer, FillAsGuest.layer]));
