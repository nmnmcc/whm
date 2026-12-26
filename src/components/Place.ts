/** Where a page stands: the pages that lead to it, above its title, and those that share its place, below that. */
import { Array, Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "./Button.ts";
import { Views } from "./Views.ts";
import type { Wording } from "./Words.ts";

export interface Step {
  readonly label: string;
  /** Where it leads, unless whoever reads it cannot go there. */
  readonly href: string | null;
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
        ...Array.map(above, ({ href, label, lang }) =>
          h.li(href === null ? label : h.a.attrs({ href, lang }).children(label)),
        ),
      ),
    );

const Shared = Schema.Struct({
  /** What the menu calls them together. All of them have it as their title. */
  name: Schema.String,
  /** Itself and those beside it. */
  pages: Schema.Array(Schema.Struct({ label: Schema.String, href: Schema.String, isCurrent: Schema.Boolean })),
});
export type Shared = typeof Shared.Type;

/** A page that stands beside a list, which is the page that somebody is on. */
const Beside = Schema.Struct({
  /** What the page with the list is called. The window goes on to have that name. */
  title: Schema.String,
  /** Where to go on in the list for whoever has removed what this page is about. */
  next: Schema.String,
  /** The way to the page itself. */
  open: Schema.Struct({ label: Schema.String, href: Schema.String }),
});

/** Where the page stands. The frame knows, as it has the menu, and so does a list that shows pages beside itself. */
export const Around = Component.define({
  name: "Around",
  props: Schema.Struct({
    /** The place that the page shares with others, if it does. */
    shared: Schema.optionalKey(Schema.NullOr(Shared)),
    beside: Schema.optionalKey(Beside),
  }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props: { beside = null, shared = null } }) => ({ beside, shared }),
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props: { beside } }) => (beside === undefined ? [] : [Head.reduce(() => ({ title: beside.title }))]),
});

/** The way to a page of its own from where it stands beside a list. */
export const Onward = Html.component({
  name: "Onward",
  model: Schema.Null,
  message: Schema.Never,
  reads: { around: Around },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { beside } = h.reads.around;
    return beside === null ? h.span.attr("hidden", "") : LinkButton(h, beside.open);
  },
});

/** The ways to the pages beside this one. */
export const Siblings = Html.component({
  name: "Siblings",
  model: Schema.Null,
  message: Schema.Never,
  reads: { around: Around },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { shared } = h.reads.around;
    return shared === null ? h.span.attr("hidden", "") : Views(h, shared.name, shared.pages);
  },
});
