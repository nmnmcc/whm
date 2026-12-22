/** Other options for a running service. What they cost is said before they are ordered. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Changes from "#components/Changes";
import { ChoiceField, choicesOf, Settings, settingsOf } from "#components/Choices";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { ServiceChange, ServiceOption } from "#domain/Upgrades";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class ChangeService extends UiHttpApi.CommandService<ChangeService>()("customer/ChangeService", {
  ...commands,
  group: "services",
  endpoint: "change",
}) {}
class QuoteChange extends UiHttpApi.QueryService<QuoteChange>()("customer/QuoteChange", {
  ...queries,
  group: "services",
  endpoint: "quoteChange",
}) {}

const Subject = Schema.Struct({ id: ServiceId, ...Struct.omit(ServiceChange.fields, ["choices", "quantity"]) });

const Input = Schema.Struct({ quantity: ServiceChange.fields.quantity, settings: Settings });

const ChoiceForm = Form.about("ChoiceForm", Subject, {
  input: Input,
  command: ChangeService,
  args: ({ quantity, settings }, { cycle, id, productId }) => ({
    params: { id },
    payload: { productId, cycle, quantity, choices: choicesOf(settings) },
  }),
  isFleeting: true,
});

/** What the options cost as they are chosen at the moment. */
const ChangePrice = Html.component({
  name: "ChangePrice",
  props: Schema.Struct({ id: ServiceId, change: ServiceChange }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    quote: {
      query: QuoteChange,
      args: ({ props: { change, id } }) => ({ params: { id }, payload: change }),
      debounce: "300 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Changes.ChangePrice(h, h.reads.words, h.reads.texts.services.upgrade, h.queries.quote),
});

const Events = UiSchema.TaggedEnum({ Ordered: { invoice: Schema.NullOr(InvoiceName) } });

export const OptionsForm = Html.component({
  name: "OptionsForm",
  props: Schema.Struct({
    subject: Subject,
    quantity: ServiceChange.fields.quantity,
    /** Whether the quantity can be another one. */
    isScaling: Schema.Boolean,
    choices: ServiceChange.fields.choices,
    options: Schema.Array(ServiceOption),
  }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { choices, isScaling, options, quantity, subject } = h.props;
      const { id, ...current } = subject;
      const initial = { quantity, settings: settingsOf(options, choices) };
      return ChoiceForm(h, {
        props: { success: null, subject, initial },
        onEmit: { Sent: ({ result }) => Events.Ordered({ invoice: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            isScaling && fields.integer(fields.cell("quantity"), { label: words.messages.document.quantity }),
            ...Array.map(options, (option) =>
              h.div.key(option.id).children(ChoiceField(words, fields, fields.cell("settings"), option)),
            ),
            Option.match(Schema.decodeOption(Input)(form.whole.value), {
              onNone: () => null,
              onSome: ({ quantity: wanted, settings }) =>
                !Equal.equals(form.whole.value, initial) &&
                ChangePrice(h, {
                  props: { id, change: { ...current, quantity: wanted, choices: choicesOf(settings) } },
                }),
            }),
            fields.submit(texts.services.upgrade.apply),
          );
        },
      });
    },
  })
  .pipe(Component.provide([QuoteChange.layer, ChangeService.layer]));
