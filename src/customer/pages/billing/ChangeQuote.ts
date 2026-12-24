/** The form in front of a quote that says what the customer wants to have changed before they accept it. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { QuoteId } from "#domain/Ids";
import { QuoteChange, QuoteView } from "#domain/Quotes";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const pack = packing(QuoteChange);

class AskForChange extends UiHttpApi.CommandService<AskForChange>()("customer/AskForChange", {
  ...commands,
  group: "quotes",
  endpoint: "askForChange",
  args: { id: QuoteId, input: QuoteChange, files: Files },
  request: ({ files, id, input }) => ({ params: { id }, payload: pack(input, files) }),
}) {}

const { id, lines, version } = QuoteView.fields;

const Body = Form.about("ChangeQuoteForm", Schema.Struct({ id, version }), {
  input: Schema.Struct({ ...Struct.omit(QuoteChange.fields, ["version"]), enclosures: Enclosures }),
  command: AskForChange,
  args: ({ enclosures: { files }, ...input }, { id: quoteId, version: read }) => ({
    id: quoteId,
    input: { ...input, version: read },
    files,
  }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Asked: {} });

export const ChangeQuote = Html.component({
  name: "ChangeQuote",
  props: Schema.Struct({
    id,
    version,
    lines,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Asked()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document } = words.messages;
      const { quotes: own } = texts.billing;
      const { question } = texts.support;
      return Body(h, {
        props: {
          success: null,
          subject: { id: h.props.id, version: h.props.version },
          initial: {
            line: 0,
            quantity: h.props.lines[0]?.quantity ?? 1,
            on: null,
            message: "",
            enclosures: { files: [], limits: visit.site.files.messages },
          },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.placeOf(fields.cell("line"), {
              label: own.item,
              options: Array.map(h.props.lines, ({ description }) => description),
            }),
            h.div
              .class("form-pairs")
              .children(
                h.div
                  .class("stack")
                  .children(
                    fields.integer(fields.cell("quantity"), { label: document.quantity }),
                    fields.optionalDay(fields.cell("on"), { label: own.workOn }),
                  ),
              ),
            fields.writing(fields.cell("message"), {
              label: question.message,
              rows: 5,
              isOwn: false,
              enclosures: fields.cell("enclosures"),
            }),
            fields.finish(question.send, h.props.back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(AskForChange.layer));
