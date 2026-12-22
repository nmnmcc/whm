/** The fields for what a panel, a registrar or a payment processor has to be told, drawn from the schema of it. */
import { Array, Match, Option, Order, pipe, Predicate, Record, Redacted, Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import { type Input, neededBy, onlyFor, type SettingName } from "#domain/Modules";
import { TranslatedNotes } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** What a setting can be in a form, whichever module it belongs to. The schema of the module says what is right. */
const Setting = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Null,
  Schema.Redacted(Schema.String),
  Schema.toEncoded(TranslatedNotes),
]);
type Setting = typeof Setting.Type;

export const ModuleSettings = Schema.Record(Schema.String, Setting);
export type ModuleSettings = typeof ModuleSettings.Type;

export type Inputs = ReadonlyArray<{ readonly name: SettingName; readonly input: Input }>;

const blankOf = (input: Input): Option.Option<Setting> =>
  Match.valueTags(input, {
    Choice: ({ choices }) => Array.head(choices),
    Flag: () => Option.some(false),
    Number: () => Option.some(null),
    // Nobody has typed one yet.
    Secret: () => Option.none(),
    Text: () => Option.some(""),
    Translated: () => Option.some({}),
  });

/** What a module is told before anyone has filled in anything. */
export const blankSettings = (inputs: Inputs): ModuleSettings =>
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
  { modules }: StaffTexts,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ModuleSettings, Whole>,
  module: {
    readonly name: string;
    readonly inputs: Inputs;
    readonly stored?: ReadonlyArray<string>;
    /** What stands above one of the fields, such as what has to be done elsewhere before it can be filled in. */
    readonly before?: { readonly setting: SettingName; readonly view: Before } | undefined;
  },
) => {
  const guest = cell.value["guest"];
  const help: Readonly<Record<string, string>> = modules.help;
  const guests: Readonly<Record<string, string>> = modules.guest;
  const guestOf: Readonly<Record<string, string>> = onlyFor;

  // What has to be filled in comes before what can be switched on.
  const inputs = Array.sort(
    module.inputs,
    Order.mapInput(Order.Boolean, ({ input }: Inputs[number]) => input._tag === "Flag"),
  );

  return h.div.class("stack").children(
    ...Array.map(inputs, ({ input, name }) => {
      if (guest !== undefined && (guestOf[name] ?? guest) !== guest) return null;
      const options = {
        label: modules.setting[name],
        hint: help[`${module.name}.${name}`],
        isDemanded: Array.contains<SettingName>(neededBy, name),
      };
      const at = <A extends Setting>(value: A): Form.Cell<A, Whole> => ({
        path: `${cell.path}.${name}`,
        value,
        set: (next) => cell.set({ ...cell.value, [name]: next }),
      });
      const setting = cell.value[name];
      const field = h.div.key(name).children(
        Match.valueTags(input, {
          Choice: ({ choices }) =>
            fields.select(at(Predicate.isString(setting) ? setting : ""), {
              ...options,
              options: Array.map(choices, (value) => ({ value, label: guests[value] ?? value })),
            }),
          Flag: () => fields.checkbox(at(setting === true), options),
          Number: () =>
            fields.optionalInteger(at<number | null>(Predicate.isNumber(setting) ? setting : null), options),
          Secret: () =>
            fields.secret(
              {
                ...at(""),
                value: Redacted.isRedacted(setting) ? setting : undefined,
                set: (typed) =>
                  cell.set(typed === undefined ? Record.remove(cell.value, name) : { ...cell.value, [name]: typed }),
              },
              { ...options, isDemanded: true, isStored: Array.contains(module.stored ?? [], name) },
            ),
          Text: () => fields.text(at(Predicate.isString(setting) ? setting : ""), options),
          Translated: () => fields.translated(at(isTranslated(setting) ? setting : {}), { ...options, rows: 6 }),
        }),
      );
      return module.before?.setting === name
        ? h.div.key(name).class("stack").children(module.before.view, field)
        : field;
    }),
  );
};
