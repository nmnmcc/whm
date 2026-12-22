/**
 * The fields for what a module has to be told, drawn from the schema of it:
 * a panel, a registrar, or a module of a plugin, whose words come with it.
 */
import { Array, Match, Option, Order, pipe, Predicate, Record, Redacted } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { type Field, type Input, type ModuleSettings, neededBy, onlyFor, type SettingName } from "#domain/Modules";
import type { TranslatedNotes } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Setting = ModuleSettings[string];

/** A setting with the words that stand at it. */
interface Labelled {
  readonly name: string;
  readonly input: Input;
  readonly label: string;
  readonly hint: string | undefined;
  /** The names of the choices, where they are more than what is chosen. */
  readonly choices: Readonly<Record<string, string>>;
}

export type Inputs = ReadonlyArray<Labelled>;

/** The settings of a panel or a registrar, whose words are in the catalog. */
export const catalogued = (
  { modules }: StaffTexts,
  module: string,
  fields: ReadonlyArray<{ readonly name: SettingName; readonly input: Input }>,
): Inputs => {
  const help: Readonly<Record<string, string>> = modules.help;
  return Array.map(fields, ({ input, name }) => ({
    name,
    input,
    label: modules.setting[name],
    hint: help[`${module}.${name}`],
    choices: modules.guest,
  }));
};

/** The settings of a module of a plugin, in the words that the plugin brings. */
export const brought = ({ translate }: Wording, fields: ReadonlyArray<Field>): Inputs =>
  Array.map(fields, ({ choices, hint, input, label, name }) => ({
    name,
    input,
    label: translate(label),
    hint: hint === null ? undefined : translate(hint),
    choices: Record.map(choices, translate),
  }));

const blankOf = (input: Input): Option.Option<Setting> =>
  Match.valueTags(input, {
    Choice: ({ choices }) => Array.head(choices),
    Flag: () => Option.some(false),
    Number: () => Option.some(null),
    // Nobody has typed one yet.
    Secret: () => Option.none(),
    Address: () => Option.some(""),
    Text: () => Option.some(""),
    Translated: () => Option.some({}),
  });

/** What a module is told before anyone has filled in anything. */
export const blankSettings = (
  inputs: ReadonlyArray<{ readonly name: string; readonly input: Input }>,
): ModuleSettings =>
  pipe(
    inputs,
    Array.map(({ input, name }) => Option.map(blankOf(input), (blank) => [name, blank] as const)),
    Array.getSomes,
    Record.fromEntries,
  );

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
  const guest = cell.value["guest"];
  const guestOf: Readonly<Record<string, string>> = onlyFor;

  // What has to be filled in comes before what can be switched on.
  const inputs = Array.sort(
    module.inputs,
    Order.mapInput(Order.Boolean, ({ input }: Inputs[number]) => input._tag === "Flag"),
  );

  return h.div.class("stack").children(
    ...Array.map(inputs, ({ choices: named, hint, input, label, name }) => {
      if (guest !== undefined && (guestOf[name] ?? guest) !== guest) return null;
      const options = { label, hint, isDemanded: Array.contains<string>(neededBy, name) };
      const at = <A extends Setting>(value: A): Form.Cell<A, Whole> => ({
        path: `${cell.path}.${name}`,
        value,
        set: (next) => cell.set({ ...cell.value, [name]: next }),
      });
      const setting = cell.value[name];
      const field = h.div.key(name).children(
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
              { ...options, isDemanded: true, isStored: Array.contains(module.stored ?? [], name) },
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
