/** A field for what nobody shall read over the shoulder. Whoever types it can have a look. */
import { Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { About, SecretField } from "./Control.ts";
import { Words } from "./Words.ts";

const Typed = { value: Schema.Redacted(Schema.String) };
const Message = UiSchema.TaggedEnum({ Typed, Toggled: {} });
const Events = UiSchema.TaggedEnum({ Typed });

export const Secret = Html.component({
  name: "Secret",
  props: Schema.Struct({
    about: About,
    name: Schema.String,
    value: Schema.Redacted(Schema.String),
    /** What the browser may fill in, or that it may not. */
    autocomplete: Schema.String,
    /** What it means that nothing is typed. It stands in the empty field. */
    none: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ isShown: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ isShown: false }),
  update: {
    Typed: ($, { value }) => $.emit(Events.Typed({ value })),
    Toggled: ($) => ({ isShown: !$.model.isShown }),
  },
  view: (h, { isShown }) => {
    const { about, autocomplete, name, none, value } = h.props;
    return SecretField(h, h.reads.words, {
      ...about,
      name,
      autocomplete,
      placeholder: none,
      value: Redacted.value(value),
      onUpdate: (text) => Message.Typed({ value: Redacted.make(text) }),
      isShown,
      onShown: Message.Toggled(),
    });
  },
});
