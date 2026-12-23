/** A field for what somebody looks for on another page. It works before any script has run. */
import { Button } from "@nmnmcc/material/Button";
import { TextField } from "@nmnmcc/material/TextField";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

const Typing = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

/** The field itself, which begins with what the address asks for and keeps what is typed. */
const SearchField = Html.component({
  name: "SearchField",
  props: Schema.Struct({ label: Schema.String, asked: Schema.String }),
  model: Schema.Struct({ text: Schema.String }),
  message: Typing,
}).make({
  init: ({ props }) => ({ text: props.asked }),
  update: (_, { text }) => ({ text }),
  view: (h, { text }) =>
    TextField(h, {
      key: "search",
      name: "search",
      type: "search",
      label: h.props.label,
      value: text,
      onUpdate: (next) => Typing.Typed({ text: next }),
      style: "outlined",
      maxLength: 100,
      counter: false,
      leading: "search",
    }),
});

export const Find = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { address, label, sought }: { readonly address: string; readonly label: string; readonly sought: string },
) =>
  h.form
    .class("filter filter-wide")
    .attrs({ method: "get", action: address, role: "search" })
    .children(
      SearchField(h, { key: sought, props: { label, asked: sought } }),
      Button(h, { label: common.search, type: "submit" }),
    );
