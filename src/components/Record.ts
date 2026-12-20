/** Pages about one thing: what it is and what state it is in, what can be done with it, and all there is to know about it. */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** What is not given has a type of its own, or it would need anything there is. */
type Content<M> = View.Children<M>[number];

/** The top of the page. It has one button that stands out at most, and the menu has what is not needed every day. */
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
      actions !== undefined && h.div.class("head-actions").children(...actions),
    );

/** A part of the page with its name above it, and what leads on from it at the end of that line. */
export const Part = <M, C extends View.Children<M>, More extends Content<M> = null>(
  h: Html.H<M>,
  { more, title }: { readonly title: string; readonly more?: More },
  ...children: C
) => h.section.class("stack").children(h.div.class("row-apart").children(h.h2(title), more), ...children);

/** Its parts, with the facts about it beside them if the window is wide enough, and above them if not. */
export const Beside = <M, Aside extends Content<M>, C extends View.Children<M>>(
  h: Html.H<M>,
  aside: Aside,
  ...children: C
) =>
  h.div
    .class("beside")
    .children(h.aside.class("card stack").children(aside), h.div.class("stack stack-l").children(...children));
