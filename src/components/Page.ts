/**
 * One page, with its title in the window and above the content. Those that
 * share a place in the menu are called together above the content, and one by
 * one in the window and in the row of names below that.
 */
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { Around } from "./Place.ts";

/** Has the name of the operator stand in the window after the title of each page, unless that is the title already. */
export const titledBy = (companyName: string) =>
  Head.titleTemplate((title) => (title === companyName ? title : `${title} · ${companyName}`));

export const Page = Html.component({
  name: "Page",
  props: Schema.Struct({
    title: Schema.String,
    /** What stands in the window and in search results, if it is not the title of the page. */
    headTitle: Schema.optionalKey(Schema.String),
    description: Schema.optionalKey(Schema.String),
    /** What the page is about, in the words of https://schema.org, for programs that read it. */
    about: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
    /** Search engines are not shown what is there for one reader only, or not there at all. */
    isPrivate: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { around: Around },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props: { about, description, headTitle, isPrivate, title } }) => [
    Head.title(headTitle ?? title),
    ...(description === undefined ? [] : [HtmlHead.meta({ name: "description", content: description })]),
    ...(isPrivate === true ? [HtmlHead.meta({ name: "robots", content: "noindex" })] : []),
    ...(about === undefined ? [] : [HtmlHead.jsonLd({ "@context": "https://schema.org", ...about })]),
  ],
  parts: (p) => {
    const { beside, shared } = p.reads.around;
    return {
      title: p.part("h1", (b) =>
        // Beside a list it is one of the parts of the page with the list.
        b.attr("aria-level", beside === null ? undefined : "2").children(shared?.name ?? p.props.title),
      ),
    };
  },
});
