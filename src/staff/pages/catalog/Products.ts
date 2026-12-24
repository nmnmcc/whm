import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewProduct } from "./NewProduct.ts";
import { ListProductGroups, ListProducts } from "./Parts.ts";
import { ArrangeProducts, ProductTable } from "./ProductTable.ts";

const { Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId } });

export const Products = Html.component({
  name: "Products",
  props: Schema.Struct({ route: StaffRoute.subset(["Products"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Started: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, titles } = texts;
      const own = catalog.products;
      const add = { label: own.add, href: StaffRoute.Products.href({ search: { edit: "new" } }) };
      const isAdding = h.props.route.search.edit === "new";
      return Page(h, {
        props: { title: titles.Products },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            Front(h, {
              props: { title: isAdding ? own.add : null, name: "edit" },
              slots: {
                form: isAdding
                  ? NewProduct(h, {
                      props: { isAddon: false, status: "draft", back: StaffRoute.Products.href() },
                      onEmit: { Started: ({ id }) => Message.Started({ id }) },
                    })
                  : null,
              },
            }),
            Loaded(
              h,
              words,
              AsyncResult.all({ groups: h.queries.groups, products: h.queries.products }),
              ({ groups, products }) =>
                Array.isReadonlyArrayNonEmpty(groups)
                  ? h.div.class("stack stack-l").children(
                      ...Array.map(groups, (group) => {
                        const rows = Array.filter(products, ({ place }) => place?.groupId === group.id);
                        return h.section
                          .key(group.id)
                          .class("stack")
                          .children(
                            h.h2(
                              h.a
                                .attr("href", StaffRoute.ProductGroups.href({ search: { edit: group.id } }))
                                .children(words.translate(group.name)),
                            ),
                            ProductTable(h, words, texts, rows, {
                              seesServices: visit.sees("Services"),
                              empty: { text: own.none, add: null },
                            }),
                          );
                      }),
                    )
                  : Empty(h, { text: own.none, add }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProductGroups.layer, ListProducts.layer, ArrangeProducts.layer]));
