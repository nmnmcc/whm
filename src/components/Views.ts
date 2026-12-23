/** Names in a row, of which one is underlined: pages that belong together, or the parts and spans of one page. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Icon, type IconName } from "./Icon.ts";

export type ViewLink<M> = {
  readonly label: string;
  /** The language of its name, if that is not the one of the page. */
  readonly lang?: string | undefined;
  /** How many there are, or how many wait. */
  readonly count?: string | undefined;
  /** What there is to know of it before it is opened. */
  readonly mark?: { readonly icon: IconName; readonly label: string } | undefined;
  readonly isCurrent: boolean;
} & ({ readonly href: string } | { readonly onPress: M });

const drawn = <M>(h: Html.H<M>, look: string, label: string, views: ReadonlyArray<ViewLink<M>>) =>
  h.nav
    .class(look)
    .attr("aria-label", label)
    .children(
      ...Array.map(views, (view) => {
        const { count, label: name, mark } = view;
        const inside = [
          name,
          count !== undefined && h.span.class("views-count").children(count),
          mark !== undefined &&
            h.span
              .class("views-mark")
              .attrs({ role: "img", "aria-label": mark.label, title: mark.label })
              .children(Icon(h, mark.icon)),
        ] as const;
        return "href" in view
          ? h.a
              .key(view.label)
              .attrs({ href: view.href, lang: view.lang, "aria-current": view.isCurrent ? "page" : undefined })
              .children(...inside)
          : h.button
              .key(view.label)
              .attrs({ type: "button", lang: view.lang, "aria-pressed": `${view.isCurrent}` })
              .on("click", () => view.onPress)
              .children(...inside);
      }),
    );

export const Views = <M>(h: Html.H<M>, label: string, views: ReadonlyArray<ViewLink<M>>) =>
  drawn(h, "views", label, views);

/** The pages of one view, below the views. */
export const Within = <M>(h: Html.H<M>, label: string, views: ReadonlyArray<ViewLink<M>>) =>
  drawn(h, "within", label, views);
