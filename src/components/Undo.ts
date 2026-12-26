/** What was just done can be taken back for a while, by a button in what is told about it. */
import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect";
import { Command, Subscription } from "effect/ui";
import { Toaster } from "effect/ui/kit";

import { reversible } from "./Toasts.ts";
import type { Wording } from "./Words.ts";

/** Carries a press on the button from the edge of the window to the part of the page that knows what to take back. */
class Presses extends Context.Service<Presses, PubSub.PubSub<string>>()("wsctl/components/Presses") {
  static readonly layer = Layer.effect(this, PubSub.unbounded<string>());
}

/** Somebody has pressed the button, which goes away with what was told, so that nothing is taken back twice. */
export class Undo extends Command.Service<Undo>()("Undo", { args: { id: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const presses = yield* Presses;
      const { close } = yield* Toaster;
      return ({ id }) => Effect.andThen(close(id), PubSub.publish(presses, id)).pipe(Effect.asVoid);
    }),
  ).pipe(Layer.provideMerge(Layer.merge(Presses.layer, Toaster.layer)));
}

/** Tells what was done, and offers to take it back. */
export const undoable = ({ messages: { common } }: Wording, id: string, message = common.saved) =>
  reversible(id, message, common.undo);

/** Hears of the button. Once nobody would hear of it any more, what was told goes away. */
export const undone = <M>(id: string, message: () => M) =>
  Subscription.make("undone", id, (subject) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const { close } = yield* Toaster;
        yield* Effect.addFinalizer(() => close(subject));
        return Stream.fromPubSub(yield* Presses).pipe(
          Stream.filter((pressed) => pressed === subject),
          Stream.map(message),
        );
      }),
    ),
  );
