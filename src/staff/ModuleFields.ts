/** The fields for what a module of a plugin has to be told, drawn from what the plugin says of its settings. */
import { Array, Match, Order, Predicate, Record, Redacted } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Field, Input, ModuleSettings } from "#domain/Modules";
import type { TranslatedNotes } from "#domain/Translated";

type Setting = ModuleSettings[string];

/** A setting with the words that stand at it. */
interface Labelled {
  readonly name: string;
  readonly input: Input;
  readonly isRequired: boolean;
  readonly occasion: Field["occasion"];
  readonly label: string;
  readonly hint: string | undefined;
  /** The names of the choices, where they are more than what is chosen. */
  readonly choices: Readonly<Record<string, string>>;
}

export type Inputs = ReadonlyArray<Labelled>;

/** The settings of a module of a plugin, in the words that the plugin brings. */
export const brought = ({ translate }: Wording, fields: ReadonlyArray<Field>): Inputs =>
  Array.map(fields, ({ choices, hint, input, isRequired, label, name, occasion }) => ({
    name,
    input,
    isRequired,
    occasion,
    label: translate(label),
    hint: hint === null ? undefined : translate(hint),
    choices: Record.map(choices, translate),
  }));

const isTranslated = (setting: Setting | undefined): setting is typeof TranslatedNotes.Encoded =>
  Predicate.isObject(setting) && !Redacted.isRedacted(setting);

export const ModuleFields = <M, Whole extends object, Before extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ModuleSettings, Whole>,
  module: {
    readonly inputs: Inputs;
    readonly stored?: ReadonlyArray<string>;
    /** What stands above one of the fields, such as what has to be done elsewhere before it can be filled in. */
    readonly before?: { readonly setting: string; readonly view: Before } | undefined;
  },
) => {
  // What has to be filled in comes before what can be switched on, and what a switch asks for stays below that switch.
  const inputs = Array.sort(
    module.inputs,
    Order.mapInput(
      Order.Boolean,
      ({ input, occasion }: Inputs[number]) => input._tag === "Flag" || Predicate.isBoolean(occasion?.is),
    ),
  );

  return h.div.class("stack").children(
    ...Array.map(inputs, ({ choices: named, hint, input, isRequired, label, name, occasion }) => {
      if (occasion !== null && cell.value[occasion.setting] !== occasion.is) return null;
      const options = { label, hint, isDemanded: isRequired };
      const at = <A extends Setting>(value: A): Form.Cell<A, Whole> => ({
        path: `${cell.path}.${name}`,
        value,
        set: (next) => cell.set({ ...cell.value, [name]: next }),
      });
      const setting = cell.value[name];
      const field = h.div
        .key(name)
        .class("as-is")
        .children(
          Match.valueTags(input, {
            Address: () =>
              fields.text(at(Predicate.isString(setting) ? setting : ""), {
                ...options,
                type: "url",
              }),
            Choice: ({ choices }) =>
              fields.select(at(Predicate.isString(setting) ? setting : ""), {
                ...options,
                options: Array.map(choices, (value) => ({ value, label: named[value] ?? value })),
              }),
            Flag: () => fields.checkbox(at(setting === true), options),
            Number: () =>
              fields.optionalInteger(at<number | null>(Predicate.isNumber(setting) ? setting : null), options),
            Secret: ({ lines }) =>
              (lines ? fields.secretArea : fields.secret)(
                {
                  ...at(""),
                  value: Redacted.isRedacted(setting) ? setting : undefined,
                  set: (typed) =>
                    cell.set(typed === undefined ? Record.remove(cell.value, name) : { ...cell.value, [name]: typed }),
                },
                { ...options, isStored: Array.contains(module.stored ?? [], name) },
              ),
            Text: ({ lines }) =>
              (lines ? fields.area : fields.text)(at(Predicate.isString(setting) ? setting : ""), options),
            Translated: () => fields.translated(at(isTranslated(setting) ? setting : {}), { ...options, rows: 6 }),
          }),
        );
      return module.before?.setting === name
        ? h.div.key(name).class("stack").children(module.before.view, field)
        : field;
    }),
  );
};
