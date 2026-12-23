/**
 * What stands in front of a page until it is answered: at the side of a wide
 * window, and at the lower edge of a narrow one. The browser puts it above
 * everything, keeps the rest out of reach and gives the focus back at the end.
 */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { IconButton } from "./Button.ts";
import type { Wording } from "./Words.ts";

export const Dialog = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { messages: { common } }: Pick<Wording, "messages">,
  {
    isOpen,
    isQuestion = false,
    onClosed,
    title,
  }: {
    readonly title: string;
    readonly isOpen: boolean;
    /** Whether something waits for the answer, so that it is read out at once. */
    readonly isQuestion?: boolean;
    /** Somebody wants to go back to the page. */
    readonly onClosed: M;
  },
  ...children: C
) =>
  h.dialog
    .class("front")
    .attrs({
      role: isQuestion ? "alertdialog" : undefined,
      "aria-label": title,
      // It is there before the script runs, for whoever follows a link to it.
      "data-open": isOpen ? "" : undefined,
    })
    .modal(isOpen)
    .on("cancel", onClosed)
    .children(
      h.div.class("front-head").children(h.h2(title)),
      ...children,
      // It stands beside the title, and comes last: the focus goes to what the window is for.
      IconButton(h, { icon: "close", label: common.close, isBare: true, onPress: onClosed }),
    );
