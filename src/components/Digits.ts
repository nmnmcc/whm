/**
 * A field for the six digits of a code that a mail or an authenticator tells.
 * Each has a box, a whole code can be pasted, and it is sent as soon as all of
 * them are there. The browser has no such control, so this one is of the kit.
 */
import { Array, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OTPField } from "effect/ui/kit";

import { About, Note, saying } from "./Control.ts";
import { Words } from "./Words.ts";

const Typed = { value: Schema.Redacted(Schema.String) };
const Message = UiSchema.TaggedEnum({ Typed });
const Events = UiSchema.TaggedEnum({ Typed });

export const Digits = Html.component({
  name: "Digits",
  props: Schema.Struct({
    about: About,
    name: Schema.String,
    value: Schema.Redacted(Schema.String),
    /** Whether something above it has its name already, so that it is only heard. */
    isNamed: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => null,
  update: { Typed: ($, { value }) => $.emit(Events.Typed({ value })) },
  view: (h) => {
    const { about, isNamed, name, value } = h.props;
    const { format, messages } = h.reads.words;
    const { digit } = messages.entrance.code;
    const { "aria-describedby": note, "aria-invalid": isWrong } = saying(about);
    return h.div.class("field").children(
      h.label
        .class("field-label", isNamed && "unseen")
        .attr("for", about.id)
        .children(about.label),
      OTPField(h, {
        props: { id: about.id, name, value, length: 6, autoSubmit: true },
        onEmit: {
          Updated: ({ value: typed }) => Message.Typed({ value: typed }),
          Completed: () => undefined,
          Rejected: () => undefined,
        },
        view: (boxes) =>
          boxes.root(h.div.class("digits")).children(
            ...Array.makeBy(boxes.length, (index) =>
              boxes.input({
                element: h.input.class("digit").attrs({
                  "aria-label": digit(format.number(index + 1), format.number(boxes.length)),
                  "aria-describedby": note,
                  "aria-invalid": isWrong,
                  // It is what a page or a question is there for that has one.
                  autofocus: index === 0 ? "" : undefined,
                }),
                index,
              }),
            ),
          ),
      }),
      Note(h, about),
    );
  },
});
