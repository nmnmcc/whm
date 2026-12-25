/**
 * What somebody has just asked for, in the words of the page. Where they have to show once more who they are before it is
 * done, they read it again there, and so know what they confirm.
 */
import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";

const Said = Schema.Struct({
  /** What was pressed, or the title of the form that was sent. Nothing if the page alone says it. */
  operation: Schema.NullOr(Schema.String),
  /** What or whom it is about, unless the operation names it. */
  object: Schema.NullOr(Schema.String),
});

const Message = UiSchema.TaggedEnum({ Pursued: Said.fields });

/** Stands around all pages. Everything that sends something tells it what that is. */
export const Purpose = Component.define({
  name: "Purpose",
  model: Said,
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Pursued"] },
}).make({
  init: () => ({ operation: null, object: null }),
  update: { Pursued: (_, { object, operation }) => ({ object, operation }) },
});

export const pursued = (operation: string | null, object: string | null = null) =>
  Message.Pursued({ operation, object });
