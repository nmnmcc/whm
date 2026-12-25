/** Pages about one thing: what it is and what state it is in, what can be done with it, and all there is to know about it. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Onward, Siblings } from "./Place.ts";

/** What is not given has a type of its own, or it would need anything there is. */
type Content<M> = View.Children<M>[number];

/** The top of the page, with the ways to those that share its place. It has one button that stands out at most, and the menu has what is not needed every day. */
export const Head = <
  M,
  Title extends Content<M>,
  State extends Content<M> = null,
  About extends Content<M> = null,
  const Actions extends View.Children<M> = [],
>(
  h: Html.H<M>,
  {
    about,
    actions,
    state,
    title,
  }: {
    readonly title: Title;
    /** The state that it is in. */
    readonly state?: State;
    /** One line about it, such as whose it is. */
    readonly about?: About;
    readonly actions?: Actions;
  },
) =>
  h.header
    .class("head")
    .children(
      h.div
        .class("head-text")
        .children(
          h.div.class("head-title").children(title, state),
          about !== undefined && h.div.class("head-about").children(about),
        ),
      actions !== undefined && h.div.class("head-actions").children(...actions, Onward(h, {})),
      Siblings(h, {}),
    );

/** A part of the page with its name above it, and what leads on from it at the end of that line. */
export const Part = <M, C extends View.Children<M>, More extends Content<M> = null>(
  h: Html.H<M>,
  { more, title }: { readonly title: string; readonly more?: More },
  ...children: C
) => h.section.class("stack").children(h.div.class("row-apart").children(h.h2(title), more), ...children);

/** What one wants to know first about a thing, side by side: when it is due, what it costs, whose it is. */
export const Figures = <M, const Values extends ReadonlyArray<Content<M>>>(
  h: Html.H<M>,
  figures: { readonly [Index in keyof Values]: readonly [name: string, value: Values[Index]] },
) => {
  const all: ReadonlyArray<readonly [name: string, value: Values[number]]> = figures;
  return h.dl
    .class("figures")
    .children(
      ...Array.flatMap(all, ([name, value]) =>
        value === null || value === "" ? [] : [h.div.key(name).children(h.dt(name), h.dd.children(value))],
      ),
    );
};

/** The parts of a page, and beside them what else is known: its terms, what it belongs to. In a small window that comes last. */
export const Beside = <M, Aside extends View.Children<M>, C extends View.Children<M>>(
  h: Html.H<M>,
  aside: Aside,
  ...children: C
) =>
  h.div
    .class("beside")
    .children(h.div.class("stack stack-l").children(...children), h.aside.class("stack stack-l").children(...aside));

/**
 * A page about one thing. Its order is the same everywhere, so that everybody
 * knows where to look: what it is and what can be done with it, what there is
 * to say now, the figures, when what happens, and then its parts.
 */
export const Detail = <
  M,
  Title extends Content<M>,
  Aside extends View.Children<M>,
  C extends View.Children<M>,
  State extends Content<M> = null,
  About extends Content<M> = null,
  const Actions extends View.Children<M> = [],
  Beyond extends Content<M> = null,
  const Notices extends View.Children<M> = [],
  Known extends Content<M> = null,
  Times extends Content<M> = null,
  Wide extends Content<M> = null,
>(
  h: Html.H<M>,
  {
    across,
    aside,
    figures,
    notices,
    timeline,
    views,
    ...head
  }: {
    readonly title: Title;
    readonly state?: State;
    readonly about?: About;
    readonly actions?: Actions;
    /** The other pages about it. */
    readonly views?: Beyond;
    /** What has to be known before anything is done. */
    readonly notices?: Notices;
    readonly figures?: Known;
    readonly timeline?: Times;
    /** A part that needs the whole width, such as a table with many columns. */
    readonly across?: Wide;
    readonly aside: Aside;
  },
  ...children: C
) =>
  h.article
    .class("stack stack-l")
    .children(Head(h, head), views, ...(notices ?? []), figures, timeline, across, Beside(h, aside, ...children));
