/** What goes with a product: those that it can be changed to, what can be had with it, and its options. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Menu, MenuButton, MenuPart } from "#components/Menu";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { subtract } from "#domain/Amount";
import { yearOf } from "#domain/CalendarDate";
import type { Currency } from "#domain/Money";
import type { OptionGroupEntry } from "#domain/Options";
import type { PaidCycle } from "#domain/Prices";
import type { ProductEntry, ProductMatches, ProductPart, ProductView } from "#domain/Products";
import { ExchangeBy } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import type { Marks, Values } from "./Drafts.ts";
import { filledShelves, ProductState, type Shelves } from "./Parts.ts";
import { cyclesOf, priceIn } from "./ProductTable.ts";

interface Context extends Shelves {
  readonly optionGroups: ReadonlyArray<OptionGroupEntry>;
  readonly currencies: ReadonlyArray<Currency>;
  /** How much all of it is used, once that is known. */
  readonly matches: Option.Option<ProductMatches>;
}

/** What stands in a list, or nothing if it is gone while the list waited in a draft. */
interface Listed {
  readonly product: Option.Option<ProductEntry>;
}

export const MatchInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  product: ProductView,
  { currencies, groups, matches, optionGroups, products }: Context,
  marks: Marks<M>,
) => {
  const fields = Fields.of(h, words, form);
  const { format, messages, translate } = words;
  const { catalog: common, titles } = texts;
  const own = common.products;
  const { delivery, place } = form.whole.value;
  const isAlike = ({ feature, module }: ProductEntry) =>
    (feature !== null) === (delivery._tag === "Feature") &&
    module === (delivery._tag === "Account" ? delivery.plan.name : null);

  const rowsOf = <Entry extends { readonly id: string }>(list: Form.Cell<ReadonlyArray<Entry>, Values>) =>
    Array.map(Form.entriesOf(list), (entry, index) => ({
      entry,
      index,
      product: Array.findFirst(products, ({ id }) => id === entry.value.id),
    }));

  /**
   * Opens all that can stand in a list, of which each is added by a press. What stands there already stays in sight: the
   * browser closes what an entry is in only as long as that entry is there.
   */
  const adding = (
    part: ProductPart,
    label: string,
    parts: ReadonlyArray<{
      readonly name: string | null;
      readonly entries: ReadonlyArray<{
        readonly id: string;
        readonly name: string;
        readonly isThere: boolean;
        readonly next: Values;
      }>;
    }>,
  ) => {
    const id = form.id(`${part}-add`);
    return form.maySend && Array.isReadonlyArrayNonEmpty(parts)
      ? Menu(h, {
          key: part,
          props: { id, label, icon: "add", look: "text" },
          slots: {
            entries: h.div.class("as-is").children(
              ...Array.map(parts, ({ entries, name }) =>
                MenuPart(
                  h,
                  name,
                  ...Array.map(entries, ({ id: key, isThere, name: called, next }) => {
                    const entry = MenuButton(h, { menu: id, label: called, isOff: isThere });
                    return (isThere ? entry : form.changes(entry, next)).key(key);
                  }),
                ),
              ),
            ),
          },
        })
      : null;
  };

  /** The same for products, which stand below their groups as in the store. */
  const addingTo = <Entry extends { readonly id: string }>(
    part: ProductPart,
    label: string,
    list: Form.Cell<ReadonlyArray<Entry>, Values>,
    isFitting: (one: ProductEntry) => boolean,
    entryOf: (one: ProductEntry) => Entry,
  ) => {
    const fitting = Array.filter(
      products,
      (one) => one.id !== product.id && one.status !== "retired" && isFitting(one),
    );
    return adding(
      part,
      label,
      Array.map(filledShelves({ groups, products: fitting }, words, texts), ({ name, products: some }) => ({
        name,
        entries: Array.map(some, (one) => ({
          id: one.id,
          name: translate(one.name),
          isThere: Array.some(list.value, ({ id }) => id === one.id),
          next: Form.added(list, entryOf(one)),
        })),
      })),
    );
  };

  const name = {
    name: common.name,
    cell: (row: Listed) =>
      Option.match(row.product, {
        onNone: () => "–",
        onSome: (one) =>
          h.a.attr("href", StaffRoute.Product.href({ params: { id: one.id } })).children(translate(one.name)),
      }),
  };
  const state = {
    name: common.state,
    isShort: true,
    cell: (row: Listed) => Option.getOrNull(Option.map(row.product, (one) => ProductState(h, texts, one))),
  };
  const priced = (cycle: PaidCycle) => ({
    name: messages.vocabulary.cycle[cycle],
    isNumber: true,
    cell: (row: Listed) =>
      pipe(
        row.product,
        Option.flatMap((one) => priceIn(currencies, one, cycle)),
        Option.match({ onNone: () => "–", onSome: format.money }),
      ),
  });
  const takesOut = <Entry>(list: Form.Cell<ReadonlyArray<Entry>, Values>) => ({
    name: null,
    cell: ({ index }: { readonly index: number }) =>
      form.maySend
        ? h.div
            .class("entry-changes")
            .children(fields.changesBeside("delete", messages.common.takeOut, Form.removed(list, index)))
        : null,
  });

  const exchanges = () => {
    const list = fields.cell("upgrades");
    const rows = rowsOf(list);
    const itself = Array.findFirst(products, ({ id }) => id === product.id);
    // Prices are only compared for the same time.
    const cycles = Array.take(cyclesOf(Array.getSomes([itself, ...Array.map(rows, (row) => row.product)])), 1);
    return Part(
      h,
      {
        title: own.upgrades,
        more: addingTo(
          "upgrades",
          own.addProduct,
          list,
          (one) => isAlike(one) && (one.place === null) === (place === null),
          ({ id }): Values["upgrades"][number] => ({ id, by: "customer" }),
        ),
      },
      Table(h, words, {
        rows,
        key: ({ entry }) => entry.value.id,
        empty: { add: null },
        columns: [
          name,
          ...Array.flatMap(cycles, (cycle) => [
            priced(cycle),
            {
              name: own.difference,
              isNumber: true,
              cell: (row: Listed) =>
                pipe(
                  Option.all({
                    from: Option.flatMap(itself, (one) => priceIn(currencies, one, cycle)),
                    to: Option.flatMap(row.product, (one) => priceIn(currencies, one, cycle)),
                  }),
                  Option.match({
                    onNone: () => "–",
                    onSome: ({ from, to }) => format.moneyChange({ ...to, amount: subtract(to.amount, from.amount) }),
                  }),
                ),
            },
          ]),
          ...Array.map(Array.fromOption(matches), ({ changes, since }) => ({
            name: own.changesIn(yearOf(since)),
            isNumber: true,
            cell: ({ entry }: (typeof rows)[number]) =>
              Option.match(
                Array.findFirst(changes, ({ id }) => id === entry.value.id),
                { onNone: () => "–", onSome: (one) => format.number(one.changes) },
              ),
          })),
          state,
          {
            name: own.changedBy,
            cell: ({ entry }) =>
              h.div.class("cell-field").children(
                fields.select(Form.at(entry, "by"), {
                  label: own.changedBy,
                  options: Array.map(ExchangeBy.literals, (by) => ({ value: by, label: own.exchangeBy[by] })),
                }),
              ),
          },
          takesOut(list),
        ],
      }),
      marks(["upgrades"]),
    );
  };

  /** The add-ons of a product, or the products of an add-on. */
  const extras = (part: "addons" | "parents") => {
    const list = fields.cell(part);
    const rows = rowsOf(list);
    const isOfProduct = part === "addons";
    return Part(
      h,
      {
        title: isOfProduct ? own.addons : common.forProducts,
        more: addingTo(
          part,
          isOfProduct ? own.addAddon : own.addProduct,
          list,
          (one) => isOfProduct || one.place !== null,
          ({ id }) => ({ id, atOrder: true }),
        ),
      },
      Table(h, words, {
        rows,
        key: ({ entry }) => entry.value.id,
        empty: { add: null },
        columns: [
          name,
          ...Array.map(isOfProduct ? cyclesOf(Array.getSomes(Array.map(rows, (row) => row.product))) : [], priced),
          ...Array.map(isOfProduct ? Array.fromOption(matches) : [], ({ addons, services }) => ({
            name: titles.Services,
            isNumber: true,
            cell: ({ entry }: (typeof rows)[number]) =>
              common.options.shareOf(
                format.number(
                  Option.match(
                    Array.findFirst(addons, ({ id }) => id === entry.value.id),
                    { onNone: () => 0, onSome: (one) => one.services },
                  ),
                ),
                format.number(services),
              ),
          })),
          state,
          {
            name: own.atOrder,
            cell: ({ entry, product: one }) =>
              fields.rowSwitch(
                {
                  path: `${entry.path}.atOrder`,
                  value: entry.value.atOrder ? true : null,
                  set: (isOn) => entry.set({ ...entry.value, atOrder: isOn !== null }),
                },
                {
                  label: Option.match(one, {
                    onNone: () => own.atOrder,
                    onSome: (found) => messages.common.about(translate(found.name), own.atOrder),
                  }),
                  start: true,
                },
              ),
          },
          takesOut(list),
        ],
      }),
      marks([part]),
    );
  };

  const options = () => {
    const list = fields.cell("optionGroups");
    const rows = Array.map(list.value, (id, index) => ({
      id,
      index,
      group: Array.findFirst(optionGroups, (one) => one.id === id),
    }));
    return Part(
      h,
      {
        title: titles.OptionGroups,
        more: adding(
          "optionGroups",
          own.addOptionGroup,
          Array.isReadonlyArrayNonEmpty(optionGroups)
            ? [
                {
                  name: null,
                  entries: Array.map(optionGroups, (one) => ({
                    id: one.id,
                    name: translate(one.name),
                    isThere: Array.contains(list.value, one.id),
                    next: Form.added(list, one.id),
                  })),
                },
              ]
            : [],
        ),
      },
      Table(h, words, {
        rows,
        key: ({ id }) => id,
        empty: { add: null },
        columns: [
          {
            name: common.name,
            cell: ({ group }) =>
              Option.match(group, {
                onNone: () => "–",
                onSome: (one) =>
                  h.a
                    .attr("href", StaffRoute.OptionGroup.href({ params: { id: one.id } }))
                    .children(translate(one.name)),
              }),
          },
          {
            name: common.options.options,
            cell: ({ group }) =>
              Option.getOrNull(Option.map(group, (one) => format.list(Array.map(one.options, translate)))),
          },
          takesOut(list),
        ],
      }),
      marks(["optionGroups"]),
    );
  };

  return [exchanges(), extras(place === null ? "parents" : "addons"), options()] as const;
};
