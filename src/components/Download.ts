/** A file that only whoever has shown again that it is them gets. A link could not ask for that, so a button does. */
import { Button } from "@nmnmcc/material/Button";
import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Confirmer } from "./Confirming.ts";

/** The address answers with a file to keep. A link says so to the browser, which then knows that the page stays. */
class Keep extends Command.Service<Keep>()("Keep", { args: { href: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.map(
      Confirmer,
      ({ ask }) =>
        ({ href }) =>
          Effect.map(ask, (isConfirmed) => {
            if (!isConfirmed) return;
            const link = Object.assign(document.createElement("a"), { href, download: "" });
            document.body.append(link);
            link.click();
            link.remove();
          }),
    ),
  );
}

const Message = UiSchema.TaggedEnum({ Pressed: {} });

export const Download = Html.component({
  name: "Download",
  props: Schema.Struct({
    label: Schema.String,
    href: Schema.String,
    /** Within a line of a list. */
    isPlain: Schema.optionalKey(Schema.Boolean),
    /** Which one it is, where several stand together. */
    description: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
})
  .make({
    init: () => null,
    update: { Pressed: ($) => $.run(Keep.make({ href: $.props.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { description, isPlain = false, label } = h.props;
      return Button(h, {
        label,
        icon: "download",
        color: isPlain ? "text" : "filled",
        onPress: Message.Pressed(),
      }).attr("aria-description", description);
    },
  })
  .pipe(Component.provide(Keep.layer));
