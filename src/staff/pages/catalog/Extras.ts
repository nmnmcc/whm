/** What goes with products: the add-ons, which are services of their own, and the options, which belong to a product. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { OptionGroupId, ProductId } from "#domain/Ids";
import type { OptionGroupEntry } from "#domain/Options";
import type { ProductEntry } from "#domain/Products";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewOptionGroup } from "./NewOptionGroup.ts";
import { NewProduct } from "./NewProduct.ts";
import { ListOptionGroups, ListProducts } from "./Parts.ts";
import { ArrangeProducts, GetProductIncomes, namesOf, ProductTable, shareOf } from "./ProductTable.ts";

const { OptionGroup: optionsAddress, Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId }, GroupAdded: { id: OptionGroupId } });

/** The groups of options, with what is chosen of them and what they add to a price. */
const OptionTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rows: ReadonlyArray<OptionGroupEntry>,
  products: ReadonlyArray<ProductEntry>,
) => {
  const { catalog, titles } = texts;
  const { format, messages, translate } = words;
  const cost = (adds: OptionGroupEntry["adds"], which: "least" | "most") => {
    if (adds === null) return null;
    const money = adds[which];
    return h.div.children(
      money === null ? messages.vocabulary.unlimited : format.money(money),
      h.div.class("faint small").children(messages.vocabulary.cycle[adds.cycle]),
    );
  };
  return Table(h, words, {
    rows,
    key: ({ id }) => id,
    empty: { text: catalog.options.empty, add: null },
    columns: [
      {
        name: catalog.name,
        cell: ({ id, name }) =>
          h.a.attr("href", StaffRoute.OptionGroup.href({ params: { id } })).children(translate(name)),
      },
      { name: catalog.options.options, cell: ({ options }) => format.list(Array.map(options, translate)) },
      { name: titles.Products, cell: ({ products: own }) => namesOf(words, products, own) },
      { name: catalog.options.least, isNumber: true, cell: ({ adds }) => cost(adds, "least") },
      { name: catalog.options.most, isNumber: true, cell: ({ adds }) => cost(adds, "most") },
      {
        name: titles.Services,
        isNumber: true,
        cell: ({ products: own, services }) => shareOf(words, texts, services, products, own),
      },
    ],
  });
};

export const Extras = Html.component({
  name: "Extras",
  props: Schema.Struct({ route: StaffRoute.subset(["Extras"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    products: { query: ListProducts, args: () => ({}) },
    options: { query: ListOptionGroups, args: () => ({}) },
    incomes: {
      query: GetProductIncomes,
      args: ({ reads: { visit } }) => (visit.may("reports.recurring") ? {} : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Started: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      GroupAdded: ($, { id }) => $.run(optionsAddress.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, titles } = texts;
      const { edit, ...search } = h.props.route.search;
      const at = (next: typeof h.props.route.search) => StaffRoute.Extras.href({ search: next });
      const back = at(search);
      const addAddon = { label: titles.NewAddon, href: at({ ...search, edit: "addon" }) };
      const addOptions = { label: titles.NewOptionGroup, href: at({ ...search, edit: "options" }) };

      const sought = String.toLowerCase(String.trim(search.search ?? ""));
      const isFound = (...names: ReadonlyArray<InEach<string>>) =>
        Array.some(names, (name) => String.includes(sought)(String.toLowerCase(words.translate(name))));
      const goesWith = (own: ReadonlyArray<ProductId>) =>
        search.productId === undefined || Array.contains(own, search.productId);

      return Page(h, {
        props: { title: titles.Extras },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, { key: "addon", props: { ...addAddon, look: "main", icon: "add" } }),
                Opening(h, { key: "options", props: addOptions }),
              ],
            }),
            Front(h, {
              props: {
                title: edit === "addon" ? titles.NewAddon : edit === "options" ? titles.NewOptionGroup : null,
                name: "edit",
              },
              slots: {
                form:
                  edit === "addon"
                    ? NewProduct(h, {
                        props: { isAddon: true, status: "draft", back },
                        onEmit: { Started: ({ id }) => Message.Started({ id }) },
                      })
                    : edit === "options"
                      ? NewOptionGroup(h, {
                          props: { back },
                          onEmit: { Added: ({ id }) => Message.GroupAdded({ id }) },
                        })
                      : null,
              },
            }),
            Loaded(
              h,
              words,
              AsyncResult.all({ options: h.queries.options, products: h.queries.products }),
              ({ options, products }) => {
                const addons = Array.filter(products, ({ place }) => place === null);
                const hosts = Array.filter(products, ({ place }) => place !== null);
                const wanted = Array.filter(addons, ({ name, parents }) => isFound(name) && goesWith(parents));
                return h.div.class("stack stack-l").children(
                  Filter(
                    h,
                    FilterText({ label: catalog.name, name: "search", value: search.search }),
                    FilterChoice({
                      label: titles.Product,
                      name: "productId",
                      value: search.productId,
                      options: Array.map(hosts, ({ id, name }) => ({ value: id, label: words.translate(name) })),
                    }),
                  ),
                  Part(
                    h,
                    { title: titles.Addons },
                    ProductTable(h, words, texts, wanted, {
                      visit,
                      incomes: Option.getOrNull(AsyncResult.value(h.queries.incomes)),
                      isWhole: wanted.length === addons.length,
                      empty: { text: catalog.products.none, add: null },
                      hosts,
                    }),
                  ),
                  Part(
                    h,
                    { title: titles.OptionGroups },
                    OptionTable(
                      h,
                      words,
                      texts,
                      Array.filter(
                        options,
                        ({ name, options: all, products: own }) => isFound(name, ...all) && goesWith(own),
                      ),
                      products,
                    ),
                  ),
                );
              },
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProducts.layer,
      ListOptionGroups.layer,
      GetProductIncomes.layer,
      ArrangeProducts.layer,
      PatchAddress.layer,
    ]),
  );
