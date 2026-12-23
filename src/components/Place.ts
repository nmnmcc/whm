/** Where a page stands, above its title: the pages that lead to it, and those that share its place. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type ViewLink, Views } from "./Views.ts";

export interface Place {
  /** The pages above it, from the outermost. A page of the menu has none. */
  readonly above: ReadonlyArray<{ readonly label: string; readonly href: string }>;
  /** Itself and those beside it, if there are any. */
  readonly beside: ReadonlyArray<ViewLink<never>>;
  /** What those beside it are called together. */
  readonly name: string;
}

export const Whereabouts = <M>(h: Html.H<M>, { above, beside, name }: Place) =>
  beside.length > 1
    ? Views(h, name, beside)
    : Array.isReadonlyArrayNonEmpty(above) &&
      h.nav
        .class("crumbs")
        .attr("aria-label", name)
        .children(
          h.ol(
            ...Array.map(above, ({ href, label }) => h.li.key(href).children(h.a.attr("href", href).children(label))),
          ),
        );
