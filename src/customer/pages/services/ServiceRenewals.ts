/** What the customer can pay for before it is invoiced. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { RenewalOffers } from "./RenewalOffers.ts";

export const ServiceRenewals = Html.component({
  name: "ServiceRenewals",
  props: Schema.Struct({ route: CustomerRoute.subset(["ServiceRenewals"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      props: { title: h.reads.texts.titles.ServiceRenewals, isPrivate: true },
      view: (page) =>
        h.section.class("stack").children(page.title(h.h1), RenewalOffers(h, { props: { service: null } })),
    }),
});
