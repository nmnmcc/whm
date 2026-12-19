import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export const ServiceUpgrade = Html.component({
  name: "ServiceUpgrade",
  props: Schema.Struct({ route: CustomerRoute.subset(["ServiceUpgrade"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.ServiceUpgrade },
      view: (page) => h.section.class("stack").children(page.title(h.h1)),
    }),
});
