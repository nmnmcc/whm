import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewProduct } from "./NewProduct.ts";
import { ListProducts } from "./Parts.ts";
import { ArrangeProducts, GetProductIncomes, ProductTable } from "./ProductTable.ts";

const { Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId } });

/** The products that are sold with others only. */
export const Addons = Html.component({
  name: "Addons",
  props: Schema.Struct({ route: StaffRoute.subset(["Addons"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    products: { query: ListProducts, args: () => ({}) },
    incomes: { query: GetProductIncomes, args: ({ reads: { visit } }) => (visit.may("reports") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Started: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const add = { label: titles.NewAddon, href: StaffRoute.Addons.href({ search: { edit: "new" } }) };
      const isAdding = h.props.route.search.edit === "new";
      return Page(h, {
        props: { title: titles.Addons },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Front(h, {
              props: { title: isAdding ? titles.NewAddon : null, name: "edit" },
              slots: {
                form: isAdding
                  ? NewProduct(h, {
                      props: { isAddon: true, status: "draft", back: StaffRoute.Addons.href() },
                      onEmit: { Started: ({ id }) => Message.Started({ id }) },
                    })
                  : null,
              },
            }),
            Loaded(h, words, h.queries.products, (products) =>
              ProductTable(
                h,
                words,
                texts,
                Array.filter(products, ({ place }) => place === null),
                {
                  visit,
                  incomes: Option.getOrNull(AsyncResult.value(h.queries.incomes)),
                  isWhole: true,
                  empty: { add },
                },
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProducts.layer, GetProductIncomes.layer, ArrangeProducts.layer]));
