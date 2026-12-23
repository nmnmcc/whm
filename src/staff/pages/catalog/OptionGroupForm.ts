/**
 * The form for a group of options, whether it is new or there already. Each
 * option and each of its values has a price table of its own, so those that
 * are there already are opened one by one.
 */
import { Array, Match, Option, pipe } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { OptionGroupId } from "#domain/Ids";
import { addonPrefix, isLimit } from "#domain/Modules";
import { OptionGroupInput, type OptionInput, type ValueInput } from "#domain/Options";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";
import { PriceFields } from "./PriceFields.ts";

export class AddOptionGroup extends UiHttpApi.CommandService<AddOptionGroup>()("staff/AddOptionGroup", {
  ...commands,
  group: "catalog",
  endpoint: "addOptionGroup",
}) {}
export class EditOptionGroup extends UiHttpApi.CommandService<EditOptionGroup>()("staff/EditOptionGroup", {
  ...commands,
  group: "catalog",
  endpoint: "editOptionGroup",
}) {}

export const AddForm = Form.make("AddForm", {
  input: OptionGroupInput,
  command: AddOptionGroup,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", OptionGroupId, {
  input: OptionGroupInput,
  command: EditOptionGroup,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const filled = Form.filled(OptionGroupInput);

type Values = typeof OptionGroupInput.Encoded;
type Choice = typeof OptionInput.Encoded;
type Value = typeof ValueInput.Encoded;

export const blank: Values = { name: {}, description: {}, products: [], options: [] };

const blankValue: Value = { id: null, name: {}, moduleValue: "", hidden: false, prices: [] };
const common = { id: null, name: {}, moduleKey: "", hidden: false };
const blankOptions = {
  select: { ...common, kind: "select", values: [blankValue] },
  toggle: { ...common, kind: "toggle", moduleValue: "", prices: [] },
  quantity: { ...common, kind: "quantity", minimum: 0, maximum: null, prices: [] },
} as const satisfies { readonly [Kind in Choice["kind"]]: Choice };

/** Which of the options and values are open, by their IDs. */
export interface Opening<M> {
  readonly open: ReadonlyArray<string>;
  readonly toggled: (id: string) => M;
}

export const OptionGroupInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    currencies,
    others,
    ...shelves
  }: Shelves & { readonly currencies: ReadonlyArray<CurrencyView>; readonly others: CatalogChoices },
  { open, toggled }: Opening<M>,
) => {
  const fields = Fields.of(h, words, form);
  const { catalog, modules } = texts;
  const own = catalog.options;
  const { remove, save } = words.messages.common;

  /** An option or a value in its list: a line that says what it is, and its fields if it is open. */
  const entry = <
    A extends { readonly id: string | null; readonly name: InEach<string>; readonly hidden: boolean },
    C extends View.Content<M, any>,
  >(
    list: Form.Cell<ReadonlyArray<A>, Values>,
    index: number,
    { id, hidden, name }: A,
    unnamed: string,
    about: string | null,
    /** The last one cannot be taken away where there has to be one. */
    isNeeded: boolean,
    inputs: () => C,
  ) => {
    const isOpen = id === null || Array.contains(open, id);
    const label = words.translate(name) || unnamed;
    const { length } = list.value;
    const path = `${list.path}.${index}`;
    const place = (to: "down" | "up", sign: string, by: -1 | 1) =>
      form
        .changes(h.button.class("button button-small"), Form.moved(list, index, by))
        .attrs({
          "aria-label": catalog.order[to](label),
          "aria-disabled": index + by < 0 || index + by >= length ? "true" : undefined,
        })
        .children(sign);
    return h.section
      .key(id ?? `${index}`)
      .class("card stack")
      .attr("aria-labelledby", form.id(`${path}-title`))
      .children(
        h.div.class("row-apart").children(
          h.div.class("row").children(
            h.h3.id(form.id(`${path}-title`)).children(label),
            about !== null && h.span.class("faint small").children(about),
            hidden && Badge(h, "warn", catalog.hidden),
            // What is wrong would not be seen otherwise.
            !isOpen && form.problem(path) !== undefined && Badge(h, "bad", own.incomplete),
          ),
          h.div.class("row").children(
            length > 1 && h.div.class("order").children(place("up", "↑", -1), place("down", "↓", 1)),
            id !== null &&
              h.button
                .class("button button-small")
                .attrs({ type: "button", "aria-expanded": isOpen ? "true" : "false" })
                .on("click", toggled(id))
                .children(isOpen ? own.close : own.open),
            !isNeeded &&
              form
                .changes(h.button.class("button button-small button-bad"), Form.removed(list, index))
                .children(remove),
          ),
        ),
        isOpen ? inputs() : null,
      );
  };

  const prices = (cell: Form.Cell<Value["prices"], Values>) => PriceFields(h, words, texts, form, cell, currencies);

  const moduleValue = (cell: Form.Cell<string, Values>) => fields.text(cell, { label: own.value, hint: own.valueHint });

  const value = (cell: Form.Cell<Value, Values>) =>
    h.div
      .class("stack")
      .children(
        h.div
          .class("form")
          .children(
            fields.translated(Form.at(cell, "name"), { label: catalog.name }),
            moduleValue(Form.at(cell, "moduleValue")),
          ),
        prices(Form.at(cell, "prices")),
        fields.checkbox(Form.at(cell, "hidden"), { label: catalog.hidden, hint: own.hiddenHint }),
      );

  /** What only the options of one kind have. */
  const particulars = (cell: Form.Cell<Choice, Values>) => {
    const { path, set } = cell;
    return Match.value(cell.value).pipe(
      Match.discriminatorsExhaustive("kind")({
        select: (option) => {
          const values: Form.Cell<ReadonlyArray<Value>, Values> = {
            path: `${path}.values`,
            value: option.values,
            set: (next) => set(Array.isReadonlyArrayNonEmpty(next) ? { ...option, values: next } : option),
          };
          return h.div
            .key("select")
            .class("stack")
            .children(
              h.h4(own.values),
              ...Array.map(Form.entriesOf(values), (each, index) =>
                entry(values, index, each.value, own.unnamedValue, null, option.values.length === 1, () => value(each)),
              ),
              h.div(form.changes(h.button.class("button"), Form.added(values, blankValue)).children(own.addValue)),
            );
        },
        toggle: (option) => {
          const toggle = { path, set, value: option };
          return h.div
            .key("toggle")
            .class("stack")
            .children(
              h.div.class("form").children(moduleValue(Form.at(toggle, "moduleValue"))),
              prices(Form.at(toggle, "prices")),
            );
        },
        quantity: (option) => {
          const quantity = { path, set, value: option };
          return h.div
            .key("quantity")
            .class("stack")
            .children(
              h.div.class("form").children(
                fields.integer(Form.at(quantity, "minimum"), { label: own.minimum }),
                fields.optionalInteger(Form.at(quantity, "maximum"), {
                  label: own.maximum,
                  none: catalog.products.unlimited,
                }),
              ),
              PriceFields(h, words, texts, form, Form.at(quantity, "prices"), currencies, own.unitPrices),
            );
        },
      }),
    );
  };

  /**
   * What the modules of the chosen products take, or of all if none is chosen.
   * Each option can give one add-on plan, so there is a name for each.
   */
  const names = (current: string) => {
    const products = fields.cell("products").value;
    const chosen = pipe(
      shelves.products,
      Array.filter(({ id }) => Array.contains(products, id)),
      Array.flatMap(({ module }) => (module === null ? [] : [module])),
      Array.dedupe,
    );
    const offered = pipe(
      others.panels,
      Array.filter(({ enabled, name }) =>
        Array.isReadonlyArrayNonEmpty(chosen) ? Array.contains(chosen, name) : enabled,
      ),
      Array.flatMap(({ fields: settings, options }) =>
        Array.map(options, (name) => ({
          name,
          // Two panels may have a setting of one name. The first of them says what it is.
          label: Option.map(
            Array.findFirst(settings, (setting) => setting.name === name),
            ({ label }) => words.translate(label),
          ),
        })),
      ),
      Array.dedupeWith((one, other) => one.name === other.name),
      Array.flatMap(({ label, name }) =>
        name === addonPrefix
          ? Array.makeBy(fields.cell("options").value.length, (index) => ({
              value: `${addonPrefix}${index + 1}`,
              label: `${modules.addons} ${words.format.number(index + 1)}`,
            }))
          : [{ value: name, label: isLimit(name) ? modules.limit[name] : Option.getOrElse(label, () => name) }],
      ),
    );
    // A name that was given before stays possible.
    const kept = current === "" || Array.some(offered, (offer) => offer.value === current) ? [] : [current];
    return [
      { value: "", label: own.keyNone },
      ...Array.map(kept, (name) => ({ value: name, label: name })),
      ...offered,
    ];
  };

  const option = (cell: Form.Cell<Choice, Values>) =>
    h.div.class("stack").children(
      h.div.class("form").children(
        fields.translated(Form.at(cell, "name"), { label: catalog.name }),
        fields.select(Form.at(cell, "moduleKey"), {
          label: own.key,
          hint: own.keyHint,
          options: names(cell.value.moduleKey),
        }),
      ),
      particulars(cell),
      fields.checkbox(Form.at(cell, "hidden"), { label: catalog.hidden, hint: own.hiddenHint }),
    );

  const options = fields.cell("options");
  const add = (kind: Choice["kind"], label: string) =>
    form.changes(h.button.class("button"), Form.added(options, blankOptions[kind])).children(label);

  return fields.sections(
    h.section
      .class("form")
      .children(
        fields.translated(fields.cell("name"), { label: catalog.name, hint: own.nameHint }),
        fields.translated(fields.cell("description"), { label: own.notes, rows: 2 }),
      ),
    ProductChecks(h, words, texts, fields, fields.cell("products"), shelves, { label: catalog.forProducts }),
    h.section
      .class("stack")
      .children(
        h.h2(own.options),
        options.value.length === 0 && h.p.class("faint").children(own.empty),
        ...Array.map(Form.entriesOf(options), (each, index) =>
          entry(
            options,
            index,
            each.value,
            own.unnamed,
            words.messages.vocabulary.optionKind[each.value.kind],
            false,
            () => option(each),
          ),
        ),
        h.div
          .class("row")
          .children(add("select", own.addSelect), add("toggle", own.addToggle), add("quantity", own.addQuantity)),
      ),
    fields.submit(save),
  );
};
