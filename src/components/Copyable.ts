/** Something that people need elsewhere, such as a link or the number for a bank transfer, with a button that copies it. */
import { IconButton } from "@nmnmcc/material/IconButton";
import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { told } from "./Submission.ts";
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
    return h.span.class("copyable").children(
      h.span(h.props.text),
      IconButton(h, {
        icon: outcome === "copied" ? "check" : "content_copy",
        ariaLabel: copy,
        size: "extraSmall",
        onPress: Message.Pressed(),
      }),
      outcome === "notCopied" && h.span.class("faint small").attr("role", "status").children(notCopied),
    );
  },
});
