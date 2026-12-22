/** What most people do not need stays closed, and opens by its title. */
import { Icon } from "@nmnmcc/material/Icon";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** The arrow is an icon, as each browser draws a mark of its own. */
export const Unfold = <M, Title extends View.Children<M>[number], C extends View.Children<M>>(
  h: Html.H<M>,
  title: Title,
  ...children: C
) => h.details.class("unfold").children(h.summary(title, Icon(h, "expand_more")), ...children);
