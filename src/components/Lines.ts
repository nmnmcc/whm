/** Things below each other with a line between them, each with what is to say of it, and with what it leads to or offers. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Icon, type IconName } from "./Icon.ts";

export interface Line<M, C extends View.Children<M>[number] = null> {
  readonly key: string;
  readonly name: string;
  readonly icon?: IconName | undefined;
  readonly about?: string | undefined;
  /** Where it leads. Its name is the link. */
  readonly href?: string | undefined;
  /** The link, where a press on it does more than to follow it. */
  readonly link?: Html.Element<M, never, Html.Events, HTMLAnchorElement, "a">;
  /** What is sent when its name is pressed, if it leads nowhere. */
  readonly onPress?: M | undefined;
  /** Whether the page shows what it leads to. */
  readonly isCurrent?: boolean;
  /** What stands at its end, such as what can be done with it. */
  readonly end?: C;
}

export const LineItem = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  { about = "", end, href, icon, isCurrent = false, key, link = h.a, name, onPress }: Line<M, C>,
) =>
  h.li.key(key).children(
    icon !== undefined && Icon(h, icon),
    h.div.class("lines-text").children(
      href !== undefined
        ? link.attrs({ href, "aria-current": isCurrent ? "true" : undefined }).children(name)
        : onPress === undefined
          ? h.span(name)
          : h.button
              .attrs({ type: "button", "aria-current": isCurrent ? "true" : undefined })
              .on("click", () => onPress)
              .children(name),
      about !== "" && h.span.class("lines-about").children(about),
    ),
    end !== undefined && h.div.class("lines-end").children(end),
  );

export const Lines = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  label: string | null,
  lines: ReadonlyArray<Line<M, C>>,
) =>
  h.ul
    .class("lines")
    .attr("aria-label", label ?? undefined)
    .children(...Array.map(lines, (line) => LineItem(h, line)));
