/** Where a page stands, above its title: the pages that lead to it, and those that share its place. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type ViewLink, Views } from "./Views.ts";
import type { Wording } from "./Words.ts";

interface Step {
  readonly label: string;
  readonly href: string;
  /** The language of the label, if it is not that of the page. */
  readonly lang?: string | undefined;
}

export interface Place {
  /** The pages above it, from the outermost. A page of the menu has none. */
  readonly above: ReadonlyArray<Step>;
  /** Itself and those beside it, if there are any. */
  readonly beside: ReadonlyArray<ViewLink<never>>;
  /** What those beside it are called together. */
  readonly name: string;
}

/** The pages above this one, from the outermost. */
export const Path = <M>(h: Html.H<M>, words: Wording, above: Place["above"]) =>
  h.nav
    .class("crumbs")
    .attr("aria-label", words.messages.common.path)
    .children(
      h.ol(
        // The first page of an area has the address of the area, so that addresses are no keys here.
        ...Array.map(above, ({ href, label, lang }) => h.li(h.a.attrs({ href, lang }).children(label))),
      ),
    );

export const Whereabouts = <M>(h: Html.H<M>, words: Wording, { above, beside, name }: Place) =>
  beside.length > 1 ? Views(h, name, beside) : Array.isReadonlyArrayNonEmpty(above) && Path(h, words, above);
