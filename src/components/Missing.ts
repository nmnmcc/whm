/** What stands in place of a page that does not exist, or of which nobody else may know, with the ways on from there. */
import { Array, Option, Order, pipe, Schema, String } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "./Button.ts";
import { Find } from "./Find.ts";
import { IconName } from "./Icon.ts";
import { Page } from "./Page.ts";
import { Head } from "./Record.ts";
import { Words } from "./Words.ts";

const WaysOn = Schema.Struct({
  /** The address that was asked for. */
  path: Schema.String,
  /** The likeliest first. */
  links: Schema.Array(Schema.Struct({ label: Schema.String, icon: IconName, href: Schema.String })),
  /** Where to look for what was meant, if there is such a place, beginning with what the address tells of it. */
  search: Schema.NullOr(Schema.Struct({ address: Schema.String, label: Schema.String, sought: Schema.String })),
});
export type WaysOn = typeof WaysOn.Type;

/** Where to go on from a page that is missing. The frame knows, as it has the address and who looks at it. */
export const Ways = Component.define({
  name: "Ways",
  props: WaysOn,
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props,
}).make({ init: () => null, update: ($) => $.model });

export const Missing = Html.component({
  name: "Missing",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, ways: Ways },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { ways, words } = h.reads;
    const title = words.messages.common.missingPage;
    return Page(h, {
      props: { title, isPrivate: true },
      view: (page) =>
        h.section
          .class("stack stack-l")
          .children(
            Head(h, { title: page.title(h.h1.class("display")), about: h.code(ways.path) }),
            ways.search !== null && Find(h, words, ways.search),
            h.div.class("row").children(...Array.map(ways.links, (link) => LinkButton(h, { ...link }).key(link.href))),
          ),
    });
  },
});

/** The page that is the nearest above an address, such as the list in which something would be. */
export const above = <A extends { readonly href: () => string }>(
  pages: ReadonlyArray<A>,
  path: string,
): Option.Option<A> =>
  pipe(
    pages,
    Array.filter(({ href }) => String.startsWith(`${href()}/`)(path)),
    Array.sortBy(Order.mapInput(Order.flip(Order.Number), ({ href }: A) => href().length)),
    Array.head,
  );

const identifiers = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/** The words in a part of an address, without what only programs read. */
export const wordsIn = (part: string): string => {
  const text = Option.getOrElse(Option.liftThrowable(decodeURIComponent)(part), () => part);
  const words = pipe(text, String.replace(identifiers, " "), String.matchAll(/\p{L}[\p{L}\p{M}\p{N}]*/gu));
  return String.takeLeft(100)(
    Array.join(
      Array.map(Array.fromIterable(words), ([word]) => word),
      " ",
    ),
  );
};
