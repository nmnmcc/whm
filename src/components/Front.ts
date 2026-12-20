/** A form in front of the page that it belongs to. The address says whether it is open, so that the way back closes it. */
import { dialogVariant } from "@nmnmcc/material/adaptive/AdaptiveDialog";
import { Adaptive } from "@nmnmcc/material/adaptive/Breakpoint";
import { Dialog } from "@nmnmcc/material/Dialog";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PatchAddress } from "./Searching.ts";
import { Words } from "./Words.ts";

const Message = UiSchema.TaggedEnum({ Closed: {} });

export const Front = Html.component({
  name: "Front",
  props: Schema.Struct({
    /** What the form is about, or null while it is not open. */
    title: Schema.NullOr(Schema.String),
    /** What the address has as long as it is open, such as `edit` or `form`. */
    name: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
  slots: ["form"],
})
  .make({
    init: () => null,
    update: {
      Closed: ($) =>
        $.run(PatchAddress.make({ patch: { [$.props.name]: undefined }, isStep: true }).pipe(Command.asNoop)),
    },
    view: (h) =>
      Adaptive(h, {
        view: ({ breakpoint, root, window }) =>
          root(h.div).children(
            Dialog(h, {
              props: {
                open: h.props.title !== null,
                // It fills a small window, and stands in front of the page in others.
                variant: dialogVariant(breakpoint, window.height),
                headline: h.props.title ?? "",
                closeLabel: h.reads.words.messages.common.close,
                // What was typed would be lost by a press that missed.
                disablePointerDismissal: true,
              },
              slots: { content: [h.div.class("dialog-form").children(h.slots.form)], actions: [], actionBar: [] },
              onEmit: { RequestedClose: () => Message.Closed(), Settled: () => undefined },
            }),
          ),
      }),
  })
  .pipe(Component.provide(PatchAddress.layer));
