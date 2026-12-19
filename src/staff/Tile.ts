/** A number that stands for itself, with the way to what it counts. */
import type { Html } from "effect/ui/html";

export const Tile = <M>(
  h: Html.H<M>,
  {
    href,
    isWaiting = false,
    label,
    value,
  }: {
    readonly label: string;
    readonly value: string;
    readonly href?: string | undefined;
    /** Whether someone has to do something about it. */
    readonly isWaiting?: boolean;
  },
) => {
  const look = isWaiting ? "tile tile-waiting" : "tile";
  const content = [h.span.class("figure").children(value), h.span(label)] as const;
  return href === undefined
    ? h.div.class(look).children(...content)
    : h.a
        .class(look)
        .attr("href", href)
        .children(...content);
};
