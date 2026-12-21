/** A link that leads to a form. Who may not send the form does not see it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Need } from "#domain/Permission";

import { Look, looks } from "./Action.ts";
import { Rights } from "./Rights.ts";

export const Opening = Html.component({
  name: "Opening",
  props: Schema.Struct({
    label: Schema.String,
    href: Schema.String,
    look: Schema.optionalKey(Look),
    /** The icon before the label, if there is one. */
    icon: Schema.optionalKey(Schema.String),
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
    const { href, icon, label, look = "usual", needs } = h.props;
    if (!h.reads.rights.may(needs)) return h.span.attr("hidden", "");
    const link = LinkButton(h, { label, href, ...looks[look], ...(icon === undefined ? {} : { icon }) });
    // What destroys something is in the colour of errors.
    return look === "bad" ? h.span.class("danger").children(link) : link;
  },
});
