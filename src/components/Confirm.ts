/** A button for what cannot be taken back. It asks once more before it is done. */
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { AlertDialog } from "effect/ui/kit";

import { Words } from "./Words.ts";

const Message = UiSchema.TaggedEnum({ Opened: {}, Closed: {}, Confirmed: {} });
const Events = UiSchema.TaggedEnum({ Confirmed: {} });

export const Confirm = Html.component({
  name: "Confirm",
  props: Schema.Struct({
    /** What is done, as the button and the question say it: "Remove", "Remove Ada?" */
    action: Schema.String,
    question: Schema.String,
    /** What follows from it. */
    consequence: Schema.String,
    /** The button stands within a row of a list. */
    isPlain: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ isOpen: false }),
  update: {
    Opened: () => ({ isOpen: true }),
    Closed: () => ({ isOpen: false }),
    Confirmed: ($) => $.set({ isOpen: false }).emit(Events.Confirmed()),
  },
  view: (h, { isOpen }) => {
    const { action, consequence, isPlain = false, question } = h.props;
    const { common } = h.reads.words.messages;
    return AlertDialog(h, {
      props: { open: isOpen },
      onEmit: {
        RequestedOpen: () => Message.Opened(),
        RequestedClose: () => Message.Closed(),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.span(
          dialog.trigger(h.button.class(isPlain ? "button button-plain" : "button button-bad")).children(action),
          dialog
            .portal(h.div)
            ?.children(
              dialog.backdrop(h.div.class("backdrop")),
              dialog
                .viewport(h.div.class("viewport"))
                .children(
                  dialog
                    .popup(h.div.class("dialog stack"))
                    .children(
                      dialog.title(h.h2).children(question),
                      dialog.description(h.p).children(consequence),
                      h.div
                        .class("row")
                        .children(
                          h.button
                            .class("button button-bad")
                            .attr("type", "button")
                            .on("click", Message.Confirmed())
                            .children(action),
                          dialog.initialFocus(dialog.close(h.button.class("button"))).children(common.cancel),
                        ),
                    ),
                ),
            ),
        ),
    });
  },
});
