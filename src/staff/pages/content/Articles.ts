import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const Articles = Html.component({
  name: "Articles",
  props: Schema.Struct({ route: StaffRoute.subset(["Articles"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.Articles },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
