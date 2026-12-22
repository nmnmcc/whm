/** What the frames of both sides have in common. */
import { Badge } from "@nmnmcc/material/Badge";
import { Icon } from "@nmnmcc/material/Icon";
import { Ripple } from "@nmnmcc/material/Ripple";
import { SnackbarProviderProps, Snackbars } from "@nmnmcc/material/Snackbar";
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { SiteView } from "#domain/Site";

import { Question, Unsaved } from "./Unsaved.ts";
import type { Wording } from "./Words.ts";

export interface TabLink {
  readonly href: string;
  readonly label: string;
  readonly current: "page" | "true" | undefined;
  /** A number at the link, and what it means. */
  readonly badge?: string;
  readonly badgeLabel?: string;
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
          .children(
            Ripple(h),
            h.span
              .class("tab-label")
              .children(tab.label, tab.badge !== undefined && Badge(h, { value: tab.badge, label: tab.badgeLabel })),
          ),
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

/** The company, at the top of every page. The way back to where everyone begins. */
export const Brand = <M>(h: Html.H<M>, { companyName, logo }: SiteView, href: string) =>
  h.a
    .class("brand")
    .attr("href", href)
    .children(
      ...(logo === null
        ? [companyName]
        : Array.map(
            logo.dark === null
              ? [{ ...logo.light, on: undefined }]
              : [
                  { ...logo.light, on: "only-light" },
                  { ...logo.dark, on: "only-dark" },
                ],
            ({ height, on, url, width }) =>
              h.img
                .class("brand-logo", on)
                .attrs({ src: url, alt: companyName, width: `${width}`, height: `${height}` }),
          )),
    );

/** A page together with what is told at the edge of its window. Whoever leaves it with something unsaved is asked. */
export const Telling = <M, R>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  page: () => View.Content<M, R>,
  /** Hears of the button in what is told, for pages that have something to take back. */
  onAction?: (id: string) => M,
) =>
  ToastProvider(h, {
    props: SnackbarProviderProps,
    view: (toasts) =>
      Unsaved(h, {
        props: { isInFront: false },
        view: () =>
          h.div
            .class("window")
            .children(
              page(),
              Question(h, { props: { of: "page" } }),
              Snackbars(h, toasts, { label: common.notifications, closeLabel: common.close, onAction }),
            ),
      }),
  });
