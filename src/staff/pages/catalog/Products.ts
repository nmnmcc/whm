import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { panels } from "#domain/Modules";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import * as Order from "./Order.ts";
import { ListProductGroups, ListProducts, ProductState } from "./Parts.ts";

class ArrangeProducts extends UiHttpApi.CommandService<ArrangeProducts>()("staff/ArrangeProducts", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeProducts",
}) {}

const ProductOrder = Order.make("ProductOrder", ProductId, ArrangeProducts);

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
      const { payType } = words.messages.vocabulary;
      const { number } = words.format;
      return Page(h, {
        props: { title: titles.Products },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), { label: titles.NewProduct, href: StaffRoute.NewProduct.href() }),
            Loaded(
              h,
              words,
              AsyncResult.all({ groups: h.queries.groups, products: h.queries.products }),
              ({ groups, products }) =>
                Array.isReadonlyArrayNonEmpty(groups)
                  ? h.div.class("stack stack-l").children(
                      ...Array.map(groups, (group) => {
                        const rows = Array.filter(products, ({ groupId }) => groupId === group.id);
                        const all = Array.map(rows, ({ id }) => id);
                        return h.section
                          .key(group.id)
                          .class("stack")
                          .children(
                            h.h2(
                              h.a
                                .attr("href", StaffRoute.ProductGroups.href({ search: { edit: group.id } }))
                                .children(words.translate(group.name)),
                            ),
                            Table(h, words, {
                              rows,
                              key: ({ id }) => id,
                              empty: own.empty,
                              columns: [
                                {
                                  name: common.name,
                                  cell: ({ id, name }) =>
                                    h.a
                                      .attr("href", StaffRoute.Product.href({ params: { id } }))
                                      .children(words.translate(name)),
                                },
                                {
                                  name: common.state,
                                  cell: (product) => ProductState(h, texts, product),
                                },
                                { name: own.payment, cell: (product) => payType[product.payType] },
                                {
                                  name: own.panel,
                                  cell: ({ module }) => (module === null ? "" : panels[module].label),
                                },
                                {
                                  name: own.stock,
                                  isNumber: true,
                                  cell: ({ stock }) => (stock === null ? own.unlimited : number(stock)),
                                },
                                {
                                  name: titles.Services,
                                  isNumber: true,
                                  cell: ({ id, services }) =>
                                    services > 0 && visit.sees("Services")
                                      ? h.a
                                          .attr("href", StaffRoute.Services.href({ search: { productId: id } }))
                                          .children(number(services))
                                      : number(services),
                                },
                                {
                                  name: common.order.name,
                                  cell: ({ id, name }) =>
                                    ProductOrder(h, { key: id, props: { id, all, label: words.translate(name) } }),
                                },
                              ],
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
