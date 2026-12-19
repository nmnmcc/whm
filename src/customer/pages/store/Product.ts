import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const Product = Html.component({
  name: "Product",
  props: Schema.Struct({ route: CustomerRoute.subset(["Product"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.Product },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
