import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProducts } from "./Parts.ts";
import { ArrangeProducts, ProductTable } from "./ProductTable.ts";

/** The products that are sold with others only. */
export const Addons = Html.component({
  name: "Addons",
  props: Schema.Struct({ route: StaffRoute.subset(["Addons"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { products: { query: ListProducts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const add = { label: titles.NewAddon, href: StaffRoute.NewAddon.href() };
      return Page(h, {
        props: { title: titles.Addons },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.products, (products) =>
              ProductTable(
                h,
                words,
                texts,
                Array.filter(products, ({ place }) => place === null),
                { seesServices: visit.sees("Services"), empty: { add } },
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProducts.layer, ArrangeProducts.layer]));
