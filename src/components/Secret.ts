/** A field for what nobody shall read over the shoulder. Whoever types it can have a look. */
import { TextField } from "@nmnmcc/material/TextField";
import { Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "./Words.ts";

const Typed = { value: Schema.Redacted(Schema.String) };
const Message = UiSchema.TaggedEnum({ Typed, Toggled: {} });
const Events = UiSchema.TaggedEnum({ Typed });

export const Secret = Html.component({
  name: "Secret",
  props: Schema.Struct({
    label: Schema.String,
    name: Schema.String,
    value: Schema.Redacted(Schema.String),
    hint: Schema.UndefinedOr(Schema.String),
    problem: Schema.UndefinedOr(Schema.String),
    isRequired: Schema.Boolean,
    /** What the browser may fill in, or that it may not. */
    autocomplete: Schema.String,
    /** Digits that are good for a moment only, which need not be hidden. */
    hasDigits: Schema.optionalKey(Schema.Boolean),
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
    const { autocomplete, hasDigits = false, hint, isRequired, label, name, problem, value } = h.props;
    const { common } = h.reads.words.messages;
    return TextField(h, {
      key: name,
      name,
      style: "outlined",
      fullWidth: true,
      label,
      required: isRequired,
      supportingText: hint,
      error: problem !== undefined,
      errorText: problem,
      errorIconLabel: common.error,
      autocomplete,
      type: isShown || hasDigits ? "text" : "password",
      inputMode: hasDigits ? "numeric" : undefined,
      trailing: hasDigits
        ? undefined
        : { icon: "visibility", label: common.reveal, pressed: isShown, onPress: Message.Toggled() },
      value: Redacted.value(value),
      onUpdate: (text) => Message.Typed({ value: Redacted.make(text) }),
    });
  },
});
