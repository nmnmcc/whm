/** Where a page stands: the pages that lead to it, above its title, and those that share its place, below that. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Views } from "./Views.ts";
import type { Wording } from "./Words.ts";

export interface Step {
  readonly label: string;
  readonly href: string;
  /** The language of the label, if it is not that of the page. */
  readonly lang?: string | undefined;
}

/** The pages above this one, from the outermost. A page of the menu has none. */
export const Path = <M>(h: Html.H<M>, words: Wording, above: ReadonlyArray<Step>) =>
  Array.isReadonlyArrayNonEmpty(above) &&
  h.nav
    .class("crumbs")
    .attr("aria-label", words.messages.common.path)
    .children(
      h.ol(
        // The first page of an area has the address of the area, so that addresses are no keys here.
        ...Array.map(above, ({ href, label, lang }) => h.li(h.a.attrs({ href, lang }).children(label))),
      ),
    );

const Shared = Schema.Struct({
  /** What the menu calls them together. All of them have it as their title. */
  name: Schema.String,
  /** Itself and those beside it. */
  pages: Schema.Array(Schema.Struct({ label: Schema.String, href: Schema.String, isCurrent: Schema.Boolean })),
});
export type Shared = typeof Shared.Type;

/** The place that the page shares with others, if it does. The frame knows, as it has the menu. */
export const Around = Component.define({
  name: "Around",
  props: Schema.Struct({ shared: Schema.optionalKey(Schema.NullOr(Shared)) }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props: { shared = null } }) => shared,
}).make({ init: () => null, update: ($) => $.model });

/** The ways to the pages beside this one. */
export const Siblings = Html.component({
  name: "Siblings",
  model: Schema.Null,
  message: Schema.Never,
  reads: { shared: Around },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { shared } = h.reads;
    return shared === null ? h.span.attr("hidden", "") : Views(h, shared.name, shared.pages);
  },
});
