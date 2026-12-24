/** Where a program gets what is new. Browsers and feed readers find it in the head of the page. */
import { Schema } from "effect";
import { Html, HtmlHead } from "effect/ui/html";

import { LinkButton } from "#components/Button";

export const Feed = Html.component({
  name: "Feed",
  props: Schema.Struct({ href: Schema.String, label: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props: { href } }) => [HtmlHead.link({ rel: "alternate", type: "application/atom+xml", href })],
  view: (h) => LinkButton(h, { href: h.props.href, icon: "announce", label: h.props.label }).attr("rel", "external"),
});
