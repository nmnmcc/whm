/** What the frames of both sides have in common. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { SiteView } from "#domain/Site";

import { GoingOn, Renewal } from "./GoingOn.ts";
import { Purpose } from "./Purpose.ts";
import * as Toasts from "./Toasts.ts";
import { Question, Unsaved } from "./Unsaved.ts";
import type { Wording } from "./Words.ts";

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
  words: Wording,
  /** Hears of the button in what is told. Without it nothing on the page can be taken back, and there is no button. */
  onAction: ((id: string) => M) | null,
  page: () => View.Content<M, R>,
) =>
  Unsaved(h, {
    props: { isInFront: false },
    view: () =>
      GoingOn(h, {
        view: () =>
          Purpose(h, {
            view: () =>
              Toasts.Telling(
                h,
                words.messages.common,
                onAction,
                () => [page(), Question(h, { props: { of: "page" } }), Renewal(h, {})] as const,
              ),
          }),
      }),
  });
