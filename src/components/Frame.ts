/** What the frames of both sides have in common. */
import { Icon } from "@nmnmcc/material/Icon";
import { Ripple } from "@nmnmcc/material/Ripple";
import { SnackbarProviderProps, Snackbars } from "@nmnmcc/material/Snackbar";
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Wording } from "./Words.ts";

export interface TabLink {
  readonly href: string;
  readonly label: string;
  readonly current: "page" | "true" | undefined;
}

/** Pages that belong together, above each of them. They are links, as each has an address of its own. */
export const Tabs = <M>(h: Html.H<M>, label: string, tabs: ReadonlyArray<TabLink>) =>
  h.nav
    .class("tabs")
    .attr("aria-label", label)
    .children(
      ...Array.map(tabs, (tab) =>
        h.a
          .key(tab.href)
          .class("tab md-interactive")
          .attrs({ href: tab.href, "aria-current": tab.current })
          .children(Ripple(h), h.span(tab.label)),
      ),
    );

/** The most important thing to do, if that is a page of its own. The button of the library can only be pressed. */
export const FabLink = <M>(
  h: Html.H<M>,
  {
    href,
    icon,
    isWide,
    label,
  }: { readonly icon: string; readonly label: string; readonly href: string; readonly isWide: boolean },
) =>
  h.a
    .class("fab md-interactive")
    .attrs({ href, "aria-label": label, title: isWide ? undefined : label })
    .children(Ripple(h), Icon(h, icon), isWide && h.span(label));

/** A page together with what is told at the edge of its window. */
export const Telling = <M, R>(h: Html.H<M>, { messages: { common } }: Wording, page: () => View.Content<M, R>) =>
  ToastProvider(h, {
    props: SnackbarProviderProps,
    view: (toasts) =>
      h.div
        .class("window")
        .children(page(), Snackbars(h, toasts, { label: common.notifications, closeLabel: common.close })),
  });
