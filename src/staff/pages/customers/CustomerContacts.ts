import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const CustomerContacts = Html.component({
  name: "CustomerContacts",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerContacts"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.CustomerContacts },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
