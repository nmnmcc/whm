/** A number that stands for itself, with the way to what it counts. */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export const Tile = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  {
    beside,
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
    /** What else there is to say of the number, below it. */
    readonly beside?: C;
  },
) => {
  const look = isWaiting ? "tile tile-waiting" : "tile";
  const content = [h.span.class("figure").children(value), h.span(label), beside ?? null] as const;
  return href === undefined
    ? h.div.class(look).children(...content)
    : h.a
        .class(look)
        .attr("href", href)
        .children(...content);
};
