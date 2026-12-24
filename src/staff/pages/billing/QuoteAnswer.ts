/** Where staff answer a customer about a quote. The customer gets it as a mail too. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { QuoteId } from "#domain/Ids";
import { QuoteMessageInput } from "#domain/Quotes";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class AnswerQuote extends UiHttpApi.CommandService<AnswerQuote>()("staff/AnswerQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "answer",
}) {}

const Body = Form.about("QuoteAnswerForm", QuoteId, {
  input: QuoteMessageInput,
  command: AnswerQuote,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const QuoteAnswer = Html.component({
  name: "QuoteAnswer",
  props: Schema.Struct({ id: QuoteId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const {
        texts: {
          billing: { quote: own },
        },
        words,
      } = h.reads;
      return Body(h, {
        props: { success: null, subject: h.props.id, initial: { message: "" } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.writing(fields.cell("message"), { label: own.answer, rows: 4, isOwn: true }),
            fields.submit(own.answer, "side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(AnswerQuote.layer));
