/** One page, with its title in the window and above the content. */
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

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
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props: { about, description, headTitle, isPrivate, title } }) => [
    Head.title(headTitle ?? title),
    ...(description === undefined ? [] : [HtmlHead.meta({ name: "description", content: description })]),
    ...(isPrivate === true ? [HtmlHead.meta({ name: "robots", content: "noindex" })] : []),
    ...(about === undefined ? [] : [HtmlHead.jsonLd({ "@context": "https://schema.org", ...about })]),
  ],
  parts: (p) => ({ title: p.part("h1", (b) => b.children(p.props.title)) }),
});
