import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const Quotes = Html.component({
  name: "Quotes",
  props: Schema.Struct({ route: StaffRoute.subset(["Quotes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.Quotes },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
