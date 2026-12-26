/** Something that people need elsewhere, such as a link or the number for a bank transfer, with a button that copies it. */
import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button, IconButton, Look } from "./Button.ts";
import { Breaking } from "./Show.ts";
import { told } from "./Toasts.ts";
import { Words } from "./Words.ts";

const Message = UiSchema.TaggedEnum({ Pressed: {}, Copied: {}, NotCopied: {} });

/** Browsers let only pages with a secure connection copy something. */
const Copy = Command.make("Copy", { args: { text: Schema.String } }, ({ text }) =>
  Effect.tryPromise({
    try: () => navigator.clipboard.writeText(text),
    catch: () => Message.NotCopied(),
  }).pipe(Effect.as(Message.Copied()), Effect.catch(Effect.succeed)),
);

export const Copyable = Html.component({
  name: "Copyable",
  props: Schema.Struct({
    text: Schema.String,
    /** What is copied, if it is written in another way. */
    copied: Schema.optionalKey(Schema.String),
    /** What the button says, in the place of the text that is too long to be read. */
    label: Schema.optionalKey(Schema.String),
    look: Schema.optionalKey(Look),
    /** Whether it is a name or an address, which is cut where it finds no room. All others are read to their end. */
    isName: Schema.optionalKey(Schema.Boolean),
    /** Whether there is only the button, beside what says by itself what is copied. */
    isAlone: Schema.optionalKey(Schema.Boolean),
    /** Where the text leads, if it is an address. */
    href: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({ outcome: Schema.Literals(["none", "copied", "notCopied"]) }),
  message: Message,
  reads: { words: Words },
}).make({
  init: () => ({ outcome: "none" }),
  update: {
    Pressed: ($) => $.run(Copy.make({ text: $.props.copied ?? $.props.text })),
    Copied: ($) => $.set({ outcome: "copied" }).send(ToastProvider, told($.reads.words.messages.common.copied)),
    NotCopied: () => ({ outcome: "notCopied" }),
  },
  view: (h, { outcome }) => {
    const { copy, notCopied } = h.reads.words.messages.common;
    const { href, isAlone = false, isName = false, label, look = "side", text } = h.props;
    const shown = isName ? Breaking(h, text) : h.span(text);
    const icon = outcome === "copied" ? "check" : "copy";
    const onPress = Message.Pressed();
    return h.span
      .class("copyable")
      .children(
        label === undefined && !isAlone && (href === undefined ? shown : h.a.attr("href", href).children(shown)),
        label === undefined
          ? IconButton(h, { icon, label: copy, onPress })
          : Button(h, { label, look, ...(look === "text" ? {} : { icon }), onPress }),
        outcome === "notCopied" && h.span.class("faint small").attr("role", "status").children(notCopied),
      );
  },
});
