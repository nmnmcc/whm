/** A group of products: the one table by which the store compares them, and what customers read of the group. */
import { Array, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ProductGroupId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { Measure } from "#domain/Packages";
import { ProductGroupInput, type ProductGroupView } from "#domain/ProductGroups";
import type { ProductEntry } from "#domain/Products";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LanguageTabs } from "../setup/Drafts.ts";
import { Held, heldBy, traitName } from "./Compared.ts";
import { GetProductGroup, ListProducts, ProductState } from "./Parts.ts";

class EditGroup extends UiHttpApi.CommandService<EditGroup>()("staff/EditProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "editGroup",
}) {}
class RemoveGroup extends UiHttpApi.CommandService<RemoveGroup>()("staff/RemoveProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "removeGroup",
}) {}

const EditForm = Form.about("ProductGroupForm", ProductGroupId, {
  input: ProductGroupInput,
  command: EditGroup,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ProductGroupInput);
type Values = typeof ProductGroupInput.Encoded;
type Trait = Values["traits"][number];

const Menu = More.make("ProductGroupDeeds", ProductGroupId, {
  remove: More.doing({
    command: RemoveGroup,
    args: (id) => ({ params: { id } }),
    needs: "catalog.delete",
    backTo: () => StaffRoute.Products.href(),
  }),
});

const blankTrait: Trait = { id: null, name: {}, measure: null, values: {} };

/** A text in one of its languages. One that is empty is left out. */
const inLanguage = <Whole extends object>(
  { path, set, value }: Form.Cell<InEach<string>, Whole>,
  language: Language,
): Form.Cell<string, Whole> => ({
  path: `${path}.${language}`,
  value: value[language] ?? "",
  set: (next) => set(next === "" ? Struct.omit(value, [language]) : { ...value, [language]: next }),
});

/** What the products cost and whether they are sold, and below that everything that they are compared by. */
const Comparison = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  form: Fields.Parts<Values>,
  {
    currencies,
    group,
    language,
    products,
  }: {
    readonly group: ProductGroupView;
    readonly products: ReadonlyArray<ProductEntry>;
    readonly currencies: ReadonlyArray<Currency>;
    readonly language: Language;
  },
) => {
  const { catalog: common } = texts;
  const own = common.groups;
  const { format, messages, translate } = words;
  const { vocabulary } = messages;
  const traits = fields.cell("traits");
  const { length } = traits.value;

  const priceOf = ({ payType, prices }: ProductEntry) => {
    const [first] = prices;
    const currency = Array.findFirst(currencies, ({ code }) => code === first?.currency);
    return first === undefined || currency._tag === "None"
      ? vocabulary.payType[payType]
      : h.div.children(
          format.money({ amount: first.price, currency: currency.value }),
          h.div.class("faint small").children(vocabulary.cycle[first.cycle]),
        );
  };

  const had = (cell: Form.Cell<Trait, Values>, product: ProductEntry) => {
    const { measure, values } = cell.value;
    const most = heldBy(group, product.id, measure);
    if (measure !== null && most !== undefined) return Held(h, words, texts, measure, most);
    const value = values[product.id];
    const at: Form.Cell<InEach<string> | null, Values> = {
      path: `${cell.path}.values.${product.id}`,
      value: value ?? null,
      set: (next) =>
        cell.set({
          ...cell.value,
          values: next === null ? Record.remove(values, product.id) : { ...values, [product.id]: next },
        }),
    };
    return h.div.class("cell-had").children(
      fields.rowSwitch(at, { label: `${traitName(words, cell.value)}: ${translate(product.name)}`, start: {} }),
      value !== undefined &&
        h.div.class("cell-field").children(
          fields.text(inLanguage({ ...at, value }, language), {
            label: own.amount,
            none: translate(value) || own.included,
          }),
        ),
    );
  };

  const rows = [
    {
      key: "state",
      name: common.state,
      of: (product: ProductEntry) => ProductState(h, texts, product),
      changes: null,
    },
    { key: "price", name: common.prices.price, of: priceOf, changes: null },
    ...Array.map(Form.entriesOf(traits), (cell, index) => ({
      key: cell.value.id ?? `new ${index}`,
      name: h.div.class("cell-field cell-name").children(
        fields.text(inLanguage(Form.at(cell, "name"), language), {
          label: own.trait,
          none: traitName(words, cell.value),
        }),
      ),
      of: (product: ProductEntry) => had(cell, product),
      changes: h.div
        .class("entry-changes")
        .children(
          fields.changesBeside("up", messages.common.moveUp, Form.moved(traits, index, -1), index > 0),
          fields.changesBeside("down", messages.common.moveDown, Form.moved(traits, index, 1), index < length - 1),
          fields.changesBeside("delete", messages.common.takeOut, Form.removed(traits, index)),
        ),
    })),
  ] as const;
  type Row = (typeof rows)[number];

  // What packages limit is offered where a product is set up with one.
  const measures = Array.some(products, ({ module }) => module !== null)
    ? Array.filter(Measure.literals, (measure) => !Array.some(traits.value, (trait) => trait.measure === measure))
    : [];
  const written = Array.flatMap(traits.value, ({ name }) => Struct.keys(name));

  return Part(
    h,
    { title: own.traits },
    LanguageTabs(
      h,
      words,
      {
        language,
        written: Array.dedupe(written),
        writtenLabel: texts.setup.ownTemplates.hasText,
        open: (next) => ({
          href: StaffRoute.ProductGroup.href({ params: { id: group.id }, search: { language: next } }),
        }),
      },
      Table(h, words, {
        rows,
        key: ({ key }) => key,
        empty: { add: null },
        columns: [
          { name: own.trait, cell: ({ name }) => name },
          ...Array.map(products, (product) => ({
            name: translate(product.name),
            cell: ({ of }: Row) => of(product),
          })),
          { name: null, cell: ({ changes }) => changes },
        ],
      }),
      form.maySend &&
        h.div
          .class("row")
          .children(
            fields.changes(own.addTrait, Form.added(traits, blankTrait), "add"),
            ...Array.map(measures, (measure) =>
              fields.changes(
                own.addMeasure(vocabulary.metric[measure]),
                Form.added(traits, { ...blankTrait, measure }),
              ),
            ),
          ),
    ),
  );
};

export const ProductGroup = Html.component({
  name: "ProductGroup",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductGroup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    group: { query: GetProductGroup, args: ({ props: { route } }) => ({ params: route.params }) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog: common } = texts;
      const own = common.groups;
      const { group: wanted, products } = h.queries;
      return LoadedPage(h, words, AsyncResult.all({ group: wanted, products }), ({ group, products: all }) => {
        const name = words.translate(group.name);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: group.hidden
                  ? Status(h, "quiet", common.status.unlisted)
                  : Status(h, "good", common.status.listed),
                actions: [
                  h.a
                    .class("button")
                    .attrs({
                      href: CustomerRoute.ProductGroup.href({ params: { group: group.slug } }),
                      rel: "external",
                    })
                    .children(common.view),
                  Menu(h, {
                    props: {
                      subject: group.id,
                      entries: [
                        {
                          name: "remove",
                          label: words.messages.common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: common.question(name), consequence: common.consequence },
                        },
                      ],
                    },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: group.id, initial: filled(group) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.sheet(
                    Comparison(h, words, texts, fields, form, {
                      group,
                      products: Array.filter(all, ({ place }) => place?.groupId === group.id),
                      currencies: visit.site.currencies,
                      language: h.props.route.search.language ?? words.house,
                    }),
                    fields.group(
                      "about",
                      { label: own.about },
                      fields.translated(fields.cell("name"), { label: common.name }),
                      fields.text(fields.cell("slug"), { label: common.address }),
                      fields.translated(fields.cell("headline"), { label: own.headline, rows: 3 }),
                      fields.checkbox(fields.cell("hidden"), { label: common.status.unlisted }),
                    ),
                    searchFields(fields, common, fields.cell("searchTexts")),
                    fields.save(),
                  );
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetProductGroup.layer, ListProducts.layer, EditGroup.layer, RemoveGroup.layer]));
