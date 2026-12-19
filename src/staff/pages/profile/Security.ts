import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const Security = Html.component({
  name: "Security",
  props: Schema.Struct({ route: StaffRoute.subset(["Security"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.Security },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
