import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProductGroups, ListProducts } from "./Parts.ts";
import { ArrangeProducts, ProductTable } from "./ProductTable.ts";

export const Products = Html.component({
  name: "Products",
  props: Schema.Struct({ route: StaffRoute.subset(["Products"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog: common, titles } = texts;
      const own = common.products;
      const add = { label: titles.NewProduct, href: StaffRoute.NewProduct.href() };
      return Page(h, {
        props: { title: titles.Products },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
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
                              empty: { text: own.empty, add: null },
                            }),
                          );
                      }),
                    )
                  : h.p
                      .class("notice")
                      .children(
                        own.none,
                        " ",
                        h.a
                          .attr("href", StaffRoute.ProductGroups.href({ search: { edit: "new" } }))
                          .children(common.groups.add),
                      ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProductGroups.layer, ListProducts.layer, ArrangeProducts.layer]));
