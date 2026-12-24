/** Where a customer writes to the operator about a quote. */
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

class WriteAboutQuote extends UiHttpApi.CommandService<WriteAboutQuote>()("customer/WriteAboutQuote", {
  ...commands,
  group: "quotes",
  endpoint: "write",
}) {}

const Body = Form.about("QuoteReplyForm", QuoteId, {
  input: QuoteMessageInput,
  command: WriteAboutQuote,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const QuoteReply = Html.component({
  name: "QuoteReply",
  props: Schema.Struct({ id: QuoteId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return Body(h, {
        props: { success: null, subject: h.props.id, initial: { message: "" } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.area(fields.cell("message"), { label: texts.billing.quotes.reply, rows: 3 }),
            fields.submit(texts.support.question.send, "side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(WriteAboutQuote.layer));
