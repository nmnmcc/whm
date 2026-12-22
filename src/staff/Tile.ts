/** A number that stands for itself, with the way to what it counts. */
import type { Html } from "effect/ui/html";

export const Tile = <M>(
  h: Html.H<M>,
  {
    href,
    isOpen = false,
    isWaiting = false,
    label,
    note,
    value,
  }: {
    readonly label: string;
    readonly value: string;
    /** What the number is made of, such as how many. */
    readonly note?: string;
    readonly href?: string | undefined;
    /** Whether the page shows just what it counts. */
    readonly isOpen?: boolean;
    /** Whether someone has to do something about it. */
    readonly isWaiting?: boolean;
  },
) => {
  const look = isWaiting ? "tile tile-waiting" : "tile";
  const content = [
    h.span.class("figure").children(value),
    h.span(label),
    note !== undefined && h.span.class("faint small").children(note),
  ] as const;
  return href === undefined
    ? h.div.class(look).children(...content)
    : h.a
        .class(look)
        .attrs({ href, "aria-current": isOpen ? "true" : undefined })
        .children(...content);
};
