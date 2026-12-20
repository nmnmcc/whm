/** A link that leads to a form. Who may not send the form does not see it. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Need } from "#domain/Permission";

import { classes, Look } from "./Action.ts";
import { Rights } from "./Rights.ts";

export const Opening = Html.component({
  name: "Opening",
  props: Schema.Struct({
    label: Schema.String,
    href: Schema.String,
    look: Schema.optionalKey(Look),
    /** What the form needs, if that is not what is usual on the page. */
    needs: Schema.optionalKey(Need),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { rights: Rights },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { href, label, look = "usual", needs } = h.props;
    return h.reads.rights.may(needs)
      ? h.a.class(classes[look]).attr("href", href).children(label)
      : h.span.attr("hidden", "");
  },
});
