/** A field for what somebody looks for on another page. It works before any script has run. */
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "./Button.ts";
import { SearchInput } from "./Control.ts";
import type { Wording } from "./Words.ts";

const Typing = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

/** The field itself, which begins with what the address asks for and keeps what is typed. */
const SearchField = Html.component({
  name: "SearchField",
  props: Schema.Struct({ label: Schema.String, asked: Schema.String, name: Schema.String }),
  model: Schema.Struct({ text: Schema.String }),
  message: Typing,
}).make({
  init: ({ props }) => ({ text: props.asked }),
  update: (_, { text }) => ({ text }),
  view: (h, { text }) =>
    SearchInput(h, {
      label: h.props.label,
      name: h.props.name,
      value: text,
      onUpdate: (next) => Typing.Typed({ text: next }),
    }),
});

export const Find = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    action = common.search,
    address,
    label,
    name = "search",
    sought,
  }: {
    readonly address: string;
    readonly label: string;
    readonly sought: string;
    /** What the address calls it. */
    readonly name?: string;
    /** What its button says, if that is not to search. */
    readonly action?: string;
  },
) =>
  h.form
    .class("filter find")
    .attrs({ method: "get", action: address, role: "search" })
    .children(
      SearchField(h, { key: sought, props: { label, name, asked: sought } }),
      Button(h, { label: action, type: "submit", look: "main" }),
    );
