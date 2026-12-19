import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const NewTicket = Html.component({
  name: "NewTicket",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewTicket"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.NewTicket },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
