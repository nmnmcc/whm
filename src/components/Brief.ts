/** The newest of something in a few lines, with the way to all of it. */
import { Array } from "effect";
import type { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "./Failure.ts";
import { Loaded } from "./Loaded.ts";
import { Opening } from "./Opening.ts";
import type { Nothing } from "./Show.ts";
import type { Wording } from "./Words.ts";

const most = 5;

export const Brief = <
  M,
  A extends { readonly id: string },
  What extends View.Content<M, any>,
  State extends View.Children<M>[number],
>(
  h: Html.H<M>,
  words: Wording,
  found: AsyncResult.AsyncResult<{ readonly entries: ReadonlyArray<A> }, Failure>,
  {
    all,
    empty,
    state,
    title,
    what,
  }: {
    readonly title: string;
    readonly all: { readonly label: string; readonly href: string };
    readonly empty: Nothing;
    readonly what: (entry: A) => What;
    /** Stands at the end of the line, if there is anything to say. */
    readonly state: (entry: A) => State;
  },
) =>
  h.section.class("stack").children(
    h.div.class("row-apart").children(h.h2(title), h.a.attr("href", all.href).children(all.label)),
    Loaded(h, words, found, ({ entries }) =>
      Array.isReadonlyArrayEmpty(entries)
        ? h.div
            .class("stack")
            .children(
              h.p.class("faint").children(empty.text ?? words.messages.common.nothing),
              empty.add !== null && Opening(h, { props: { icon: "add", ...empty.add, look: "first" } }),
            )
        : h.ul
            .class("brief")
            .children(
              ...Array.map(Array.take(entries, most), (entry) =>
                h.li.key(entry.id).children(h.div(what(entry)), h.div(state(entry))),
              ),
            ),
    ),
  );
