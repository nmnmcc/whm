/** The form in front of the statement that says whether and how often it is sent by itself. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { StatementRhythm, StatementSending } from "#domain/Statements";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ChooseSending extends UiHttpApi.CommandService<ChooseSending>()("customer/ChooseSending", {
  ...commands,
  group: "statements",
  endpoint: "chooseSending",
}) {}

const Sending = Form.about("StatementSending", Schema.Null, {
  input: StatementSending,
  command: ChooseSending,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Chosen: {} });
const Events = UiSchema.TaggedEnum({ Saved: {} });

export const SendingForm = Html.component({
  name: "SendingForm",
  props: Schema.Struct({
    ...StatementSending.fields,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Chosen: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { sending: own } = texts.billing;
      const { back, every } = h.props;
      return Sending(h, {
        props: { subject: null, initial: { every } },
        onEmit: { Sent: () => Message.Chosen() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.optionalSelect(fields.cell("every"), {
              label: own.every,
              hint: own.about,
              none: own.never,
              options: Array.map(StatementRhythm.literals, (value) => ({ value, label: vocabulary.cycle[value] })),
            }),
            fields.finish(common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(ChooseSending.layer));
