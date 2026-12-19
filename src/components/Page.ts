/** One page, with its title in the window and above the content. */
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

export const Page = Html.component({
  name: "Page",
  props: Schema.Struct({
    title: Schema.String,
    description: Schema.optionalKey(Schema.String),
    /** Search engines are not shown what is there for one reader only, or not there at all. */
    isPrivate: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props: { description, isPrivate, title } }) => [
    Head.title(title),
    ...(description === undefined ? [] : [HtmlHead.meta({ name: "description", content: description })]),
    ...(isPrivate === true ? [HtmlHead.meta({ name: "robots", content: "noindex" })] : []),
  ],
  parts: (p) => ({ title: p.part("h1", (b) => b.children(p.props.title)) }),
});
