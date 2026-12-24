/** The options of a group, each in a part of its own: what it is called, what the panel is told, and what it costs. */
import { Array, Match, Option, pipe, Record, Struct } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Within } from "#components/Views";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { addonPrefix, isLimit } from "#domain/Modules";
import type { OptionGroupInput, OptionGroupView, OptionInput, ValueInput } from "#domain/Options";
import { PaidCycle } from "#domain/Prices";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { TextTabs } from "../setup/Drafts.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";
import { ExtraPriceFields, inAllCurrencies, PriceCell, type PricePlace } from "./PriceFields.ts";

type Values = typeof OptionGroupInput.Encoded;
type Choice = typeof OptionInput.Encoded;
type Kind = Choice["kind"];
type Of<K extends Kind> = Extract<Choice, { readonly kind: K }>;
type Value = typeof ValueInput.Encoded;

const blankValue: Value = { id: null, name: {}, moduleValue: "", hidden: false, prices: [] };
const common = { id: null, name: {}, moduleKey: "", hidden: false };
const blankOptions = {
  select: { ...common, kind: "select", values: [blankValue] },
  toggle: { ...common, kind: "toggle", moduleValue: "", prices: [] },
  quantity: { ...common, kind: "quantity", minimum: 0, maximum: null, step: 1, unit: {}, onlyMore: false, prices: [] },
} as const satisfies { readonly [K in Kind]: Of<K> };

/** As many cycles are shown where nothing says which ones there are. */
const usualCycles: ReadonlyArray<PaidCycle> = ["monthly"];

interface Context extends Shelves {
  readonly group: OptionGroupView;
  readonly currencies: ReadonlyArray<CurrencyView>;
  readonly others: CatalogChoices;
  /** What the tables of values show. */
  readonly search: Extract<StaffRoute, { readonly _tag: "OptionGroup" }>["search"];
}

export const OptionInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  { currencies, group, others, search, ...shelves }: Context,
) => {
  const fields = Fields.of(h, words, form);
  const { format, messages, translate } = words;
  const { catalog, modules, titles } = texts;
  const own = catalog.options;
  const at = (next: typeof search) =>
    StaffRoute.OptionGroup.href({ params: { id: group.id }, search: { ...search, ...next } });
  const options = fields.cell("options");
  const { products } = form.whole.value;

  /** The products that have these options, or all as long as none is chosen. */
  const having = pipe(
    shelves.products,
    Array.filter(({ id }) => products.length === 0 || Array.contains(products, id)),
  );

  /** The cycles of these products, and those in which something here has a price already. */
  const cycles = pipe(
    PaidCycle.literals,
    Array.filter((cycle) => {
      const isPriced = (prices: Value["prices"]) => Array.some(prices, (price) => price.cycle === cycle);
      return (
        Array.some(having, ({ prices }) => Array.some(prices, (price) => price.cycle === cycle)) ||
        Array.some(options.value, (option) =>
          option.kind === "select"
            ? Array.some(option.values, ({ prices }) => isPriced(prices))
            : isPriced(option.prices),
        )
      );
    }),
    (found) => (Array.isReadonlyArrayNonEmpty(found) ? found : usualCycles),
  );

  const changesOf = <A>(list: Form.Cell<ReadonlyArray<A>, Values>, index: number, isNeeded: boolean) =>
    h.div
      .class("entry-changes")
      .children(
        fields.changesBeside("up", messages.common.moveUp, Form.moved(list, index, -1), index > 0),
        fields.changesBeside(
          "down",
          messages.common.moveDown,
          Form.moved(list, index, 1),
          index < list.value.length - 1,
        ),
        fields.changesBeside("delete", messages.common.takeOut, Form.removed(list, index), !isNeeded),
      );

  /** How many services have a value. */
  const servicesOf = ({ id }: Value): number =>
    id === null ? 0 : Option.getOrElse(Record.get<string, number>(group.services, id), () => 0);

  /** The table of the values of a choice, in one language and with the prices in one currency. */
  const valuesOf = (values: Form.Cell<ReadonlyArray<Value>, Values>) => {
    const language = search.language ?? words.house;
    const currency = pipe(
      currencies,
      Array.findFirst(({ code, isDefault }) => (search.currency === undefined ? isDefault : code === search.currency)),
      Option.orElse(() => Array.head(currencies)),
    );
    const amount = search.shows ?? "price";
    const places: ReadonlyArray<PricePlace> = Option.match(currency, {
      onNone: () => [],
      onSome: (chosen) => Array.map(cycles, (cycle) => ({ currency: chosen, cycle, amount })),
    });
    const rows = Array.map(Form.entriesOf(values), (cell, index) => ({ cell, index }));
    const preset = Array.findFirstIndex(values.value, ({ hidden }) => !hidden);
    const filled = Array.map(values.value, (value) => ({
      ...value,
      prices: inAllCurrencies(words, texts, value.prices, currencies),
    }));
    const isFilled = Array.every(filled, ({ prices }, index) => prices.length === values.value[index]?.prices.length);
    return TextTabs(
      h,
      words,
      texts,
      form,
      {
        language,
        cells: Array.map(rows, ({ cell }) => Form.at(cell, "name")),
        open: (next) => ({ href: at({ language: next }) }),
      },
      h.div.class("stack").children(
        Within(
          h,
          own.pricesIn,
          Array.flatMap(currencies, ({ code }) =>
            Array.map(["price", "setupFee"] as const, (shows) => ({
              label: shows === "price" ? code : messages.common.about(code, catalog.prices.setupFee),
              isCurrent: amount === shows && Option.exists(currency, (one) => one.code === code),
              href: StaffRoute.OptionGroup.href({
                params: { id: group.id },
                search: { ...Struct.omit(search, ["shows"]), currency: code, ...(shows === "price" ? {} : { shows }) },
              }),
            })),
          ),
        ),
        Table(h, words, {
          rows,
          key: ({ cell, index }) => cell.value.id ?? `new ${index}`,
          empty: { add: null },
          columns: [
            {
              name: catalog.name,
              cell: ({ cell }) =>
                h.div.class("cell-name").children(
                  fields.textCell(Form.at(cell, "name"), language, {
                    label: catalog.name,
                    none: translate(cell.value.name) || own.unnamedValue,
                  }),
                ),
            },
            {
              name: own.value,
              cell: ({ cell }) =>
                h.div
                  .class("cell-field cell-name")
                  .children(fields.text(Form.at(cell, "moduleValue"), { label: own.value })),
            },
            ...Array.map(places, (place) => ({
              name: messages.vocabulary.cycle[place.cycle],
              cell: ({ cell }: (typeof rows)[number]) =>
                PriceCell(
                  h,
                  words,
                  texts,
                  form,
                  Form.at(cell, "prices"),
                  place,
                  messages.common.about(translate(cell.value.name), messages.vocabulary.cycle[place.cycle]),
                ),
            })),
            {
              name: titles.Services,
              isNumber: true,
              cell: ({ cell: { value } }) => format.number(servicesOf(value)),
            },
            {
              name: own.selectable,
              cell: ({ cell, index }) =>
                h.div.children(
                  fields.rowSwitch(
                    {
                      path: `${cell.path}.hidden`,
                      value: cell.value.hidden ? null : true,
                      set: (isOpen) => cell.set({ ...cell.value, hidden: isOpen === null }),
                    },
                    { label: messages.common.about(translate(cell.value.name), own.selectable), start: true },
                  ),
                  Option.contains(preset, index) && h.div.class("faint small").children(own.first),
                ),
            },
            {
              name: null,
              cell: ({ cell, index }) =>
                // Who has it keeps it, so it can only be hidden.
                changesOf(values, index, rows.length === 1 || servicesOf(cell.value) > 0),
            },
          ],
        }),
        form.maySend &&
          h.div
            .class("row")
            .children(
              fields.changes(own.addValue, Form.added(values, blankValue), "add"),
              !isFilled && fields.changes(catalog.prices.fill, values.set(filled)),
            ),
      ),
    );
  };

  /**
   * What the modules of these products take. Each option can give one add-on
   * plan, so there is a name for each.
   */
  const names = (current: string) => {
    const chosen = pipe(
      products.length === 0 ? [] : having,
      Array.flatMap(({ module }) => (module === null ? [] : [module])),
      Array.dedupe,
    );
    const offered = pipe(
      others.panels,
      Array.filter(({ enabled, name }) =>
        Array.isReadonlyArrayNonEmpty(chosen) ? Array.contains(chosen, name) : enabled,
      ),
      Array.flatMap(({ fields: settings, options: taken }) =>
        Array.map(taken, (name) => ({
          name,
          // Two panels may have a setting of one name. The first of them says what it is.
          label: Option.map(
            Array.findFirst(settings, (setting) => setting.name === name),
            ({ label }) => translate(label),
          ),
        })),
      ),
      Array.dedupeWith((one, other) => one.name === other.name),
      Array.flatMap(({ label, name }) =>
        name === addonPrefix
          ? Array.makeBy(options.value.length, (index) => ({
              value: `${addonPrefix}${index + 1}`,
              label: `${modules.addons} ${format.number(index + 1)}`,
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

  const pricesOf = (cell: Form.Cell<Value["prices"], Values>, title: string) =>
    ExtraPriceFields(cycles)(h, words, texts, form, cell, currencies, { title, hint: own.free });

  /** What only the options of one kind have: more fields, and what stands below all of them. */
  const particulars = ({ path, set, value }: Form.Cell<Choice, Values>) =>
    Match.value(value).pipe(
      Match.discriminatorsExhaustive("kind")({
        select: (option) => ({
          more: null,
          below: valuesOf({
            path: `${path}.values`,
            value: option.values,
            set: (next) => set(Array.isReadonlyArrayNonEmpty(next) ? { ...option, values: next } : option),
          }),
        }),
        toggle: (option) => {
          const toggle = { path, set, value: option };
          return {
            more: fields.text(Form.at(toggle, "moduleValue"), { label: own.value }),
            below: pricesOf(Form.at(toggle, "prices"), catalog.prices.label),
          };
        },
        quantity: (option) => {
          const quantity = { path, set, value: option };
          const unit = translate(option.unit);
          return {
            more: h.div.class("as-is").children(
              fields.translated(Form.at(quantity, "unit"), { label: own.unit, hint: own.unitHint }),
              fields.integer(Form.at(quantity, "minimum"), { label: own.minimum, unit }),
              fields.optionalInteger(Form.at(quantity, "maximum"), {
                label: own.maximum,
                none: messages.vocabulary.unlimited,
                unit,
              }),
              fields.integer(Form.at(quantity, "step"), { label: own.step, unit }),
              fields.checkbox(Form.at(quantity, "onlyMore"), { label: own.onlyMore }),
            ),
            below: pricesOf(Form.at(quantity, "prices"), own.unitPrice),
          };
        },
      }),
    );

  const optionOf = (cell: Form.Cell<Choice, Values>, index: number) => {
    const { below, more } = particulars(cell);
    const { kind, name } = cell.value;
    return Part(
      h,
      {
        title: messages.common.about(messages.vocabulary.optionKind[kind], translate(name) || own.unnamed),
        more: form.maySend && changesOf(options, index, false),
      },
      h.div
        .class("stack")
        .children(
          fields.translated(Form.at(cell, "name"), { label: catalog.name }),
          fields.select(Form.at(cell, "moduleKey"), { label: own.key, options: names(cell.value.moduleKey) }),
          more,
          fields.checkbox(Form.at(cell, "hidden"), { label: catalog.status.unlisted }),
        ),
      below,
    ).key(cell.value.id ?? `new ${index}`);
  };

  return fields.sheet(
    fields.group(
      "about",
      { label: titles.OptionGroup },
      fields.translated(fields.cell("name"), { label: own.name }),
      fields.translated(fields.cell("description"), { label: own.notes, rows: 2 }),
      ProductChecks(h, words, texts, fields, fields.cell("products"), shelves, { label: catalog.forProducts }),
    ),
    ...Array.map(Form.entriesOf(options), optionOf),
    form.maySend &&
      h.div
        .class("stack")
        .children(
          h.div
            .class("row")
            .children(
              fields.changes(own.addSelect, Form.added(options, blankOptions.select), "add"),
              fields.changes(own.addQuantity, Form.added(options, blankOptions.quantity), "add"),
              fields.changes(own.addToggle, Form.added(options, blankOptions.toggle), "add"),
            ),
        ),
    fields.save(),
  );
};
