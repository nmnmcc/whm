/** Other options for a running service. What they cost is said before they are ordered. */
import { Array, Equal, Option, pipe, Record, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { type Wording, Words } from "#components/Words";
import type { Choices } from "#domain/Choice";
import { ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { ServiceChange, ServiceOption } from "#domain/Upgrades";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { choicesOf, Settings } from "../store/Configuration.ts";
import { ChangeService, consequenceOf, Offered } from "./Change.ts";

class QuoteChange extends UiHttpApi.QueryService<QuoteChange>()("customer/QuoteChange", {
  ...queries,
  group: "services",
  endpoint: "quoteChange",
}) {}

const Subject = Schema.Struct({ id: ServiceId, ...Struct.omit(ServiceChange.fields, ["choices", "quantity"]) });

const Input = Schema.Struct({ quantity: ServiceChange.fields.quantity, settings: Settings });
type Written = typeof Input.Encoded;

const ChoiceForm = Form.about("ChoiceForm", Subject, {
  input: Input,
  command: ChangeService,
  args: ({ quantity, settings }, { cycle, id, productId }) => ({
    params: { id },
    payload: { productId, cycle, quantity, choices: choicesOf(settings) },
  }),
});

/** The options as they are set. One that the service does not have is off, with its first value at hand. */
const settingsOf = (options: ReadonlyArray<ServiceOption>, choices: Choices): Written["settings"] =>
  Record.fromEntries(
    Array.map(options, ({ id, kind, values }) => [
      id,
      pipe(
        Array.findFirst(choices, ({ value }) => Array.some(values, (offered) => offered.id === value)),
        Option.getOrElse(() => ({ value: values[0].id, quantity: kind === "select" ? 1 : 0 })),
      ),
    ]),
  );

const OptionField = <M>(
  words: Wording,
  { upgrade: own }: CustomerTexts["services"],
  fields: Fields.Fields<M, Written>,
  { id, kind, name, values }: ServiceOption,
) => {
  const setting = Form.at(fields.cell("settings"), id);
  const price = (value: ServiceOption["values"][number]) => words.format.money(value.price);
  const label = words.translate(name);
  if (kind === "select") {
    return fields.select(Form.at(setting, "value"), {
      label,
      options: Array.map(values, (value) => ({
        value: value.id,
        label:
          value.price.amount > 0 ? own.priced(words.translate(value.name), price(value)) : words.translate(value.name),
      })),
    });
  }
  const quantity = Form.at(setting, "quantity");
  const [only] = values;
  return kind === "toggle"
    ? fields.checkbox(
        { path: quantity.path, value: quantity.value > 0, set: (isOn) => quantity.set(isOn ? 1 : 0) },
        { label: only.price.amount > 0 ? own.priced(label, price(only)) : label },
      )
    : fields.integer(quantity, { label, hint: only.price.amount > 0 ? own.each(price(only)) : undefined });
};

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
  view: (h) => {
    const { texts, words } = h.reads;
    const { services } = texts;
    return h.div
      .class("card stack")
      .attr("aria-live", "polite")
      .children(
        Offered(h, words, h.queries.quote, ({ cycle, due, recurring }) =>
          h.div
            .class("stack")
            .children(
              recurring.amount > 0 &&
                h.p(
                  h.span.class("faint").children(`${services.upgrade.after} `),
                  h.strong.children(words.format.money(recurring)),
                  h.span.class("faint").children(` · ${words.messages.vocabulary.cycle[cycle]}`),
                ),
              h.p(consequenceOf(words, services, due)),
            ),
        ),
      );
  },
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
      const { services } = texts;
      const { choices, isScaling, options, quantity, subject } = h.props;
      const { id, ...current } = subject;
      const initial = { quantity, settings: settingsOf(options, choices) };
      return ChoiceForm(h, {
        props: { subject, initial },
        onEmit: { Sent: ({ result }) => Events.Ordered({ invoice: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            isScaling && fields.integer(fields.cell("quantity"), { label: words.messages.document.quantity }),
            ...Array.map(options, (option) =>
              h.div.key(option.id).children(OptionField(words, services, fields, option)),
            ),
            Option.match(Schema.decodeOption(Input)(form.whole.value), {
              onNone: () => null,
              onSome: ({ quantity: wanted, settings }) =>
                !Equal.equals(form.whole.value, initial) &&
                ChangePrice(h, {
                  props: { id, change: { ...current, quantity: wanted, choices: choicesOf(settings) } },
                }),
            }),
            fields.submit(services.upgrade.apply),
          );
        },
      });
    },
  })
  .pipe(Component.provide([QuoteChange.layer, ChangeService.layer]));
