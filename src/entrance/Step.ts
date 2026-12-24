/**
 * A step that takes the place of another on the same page. The focus goes
 * along to its first field, or else whoever types or listens would be left
 * behind at a place that is not there any more.
 */
import { Effect, Option, Schema } from "effect";
import { Command, Component, Renderer } from "effect/ui";
import { Html } from "effect/ui/html";

const Place = Html.ref("Place", "div");

class FocusFirst extends Command.Service<FocusFirst>()("FocusFirst", { args: {} }) {
  static readonly layer = this.toLayer(() =>
    Renderer.Refs.use((refs) => refs.lookup(Place)).pipe(
      Effect.map(Option.map((place) => place.querySelector("input")?.focus())),
      Effect.asVoid,
    ),
  );
}

export const Step = Html.component({
  name: "Step",
  model: Schema.Null,
  message: Schema.Never,
  slots: ["step"],
})
  .make({
    init: ($) => $.set(null).run(FocusFirst.make({}).pipe(Command.asNoop)),
    update: ($) => $.model,
    view: (h) => h.div.ref(Place).children(h.slots.step),
  })
  .pipe(Component.provide(FocusFirst.layer));
