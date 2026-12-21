/** The options of a product as they are chosen in a form, which holds something for each of them. */
import { Array, Option, pipe, Record, Schema } from "effect";

import type { Choices } from "#domain/Choice";
import { OptionId, OptionValueId } from "#domain/Ids";
import type { ServiceOption } from "#domain/Upgrades";

import type * as Fields from "./Fields.ts";
import * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

/** What was chosen for an option. None of it means that the option is switched off. */
const Setting = Schema.Struct({
  value: OptionValueId,
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
});

/** What was chosen for each option. */
export const Settings = Schema.Record(OptionId, Setting);
export type Settings = typeof Settings.Encoded;

export const choicesOf = (settings: typeof Settings.Type): Choices =>
  Array.filter(Record.values(settings), ({ quantity }) => quantity > 0);

/** The options as they are set. One that is not chosen is off, with its first value at hand. */
export const settingsOf = (options: ReadonlyArray<ServiceOption>, choices: Choices): Settings =>
  Record.fromEntries(
    Array.map(options, ({ id, kind, values }) => [
      id,
      pipe(
        Array.findFirst(choices, ({ value }) => Array.some(values, (offered) => offered.id === value)),
        Option.getOrElse(() => ({ value: values[0].id, quantity: kind === "select" ? 1 : 0 })),
      ),
    ]),
  );

/** One option, with what it adds to the price of a service. */
export const ChoiceField = <M, Whole extends object>(
  words: Wording,
  fields: Fields.Fields<M, Whole>,
  settings: Form.Cell<Settings, Whole>,
  { id, kind, name, values }: ServiceOption,
) => {
  const { change } = words.messages.common;
  const setting = Form.at(settings, id);
  const price = (value: ServiceOption["values"][number]) => words.format.money(value.price);
  const label = words.translate(name);
  if (kind === "select") {
    return fields.select(Form.at(setting, "value"), {
      label,
      options: Array.map(values, (value) => ({
        value: value.id,
        label:
          value.price.amount > 0
            ? change.priced(words.translate(value.name), price(value))
            : words.translate(value.name),
      })),
    });
  }
  const quantity = Form.at(setting, "quantity");
  const [only] = values;
  return kind === "toggle"
    ? fields.checkbox(
        { path: quantity.path, value: quantity.value > 0, set: (isOn) => quantity.set(isOn ? 1 : 0) },
        { label: only.price.amount > 0 ? change.priced(label, price(only)) : label },
      )
    : fields.integer(quantity, { label, hint: only.price.amount > 0 ? change.each(price(only)) : undefined });
};
