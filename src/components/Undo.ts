/** What was just done can be taken back for a while, by a button in what is told about it. */
import { show } from "@nmnmcc/material/Snackbar";
import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect";
import { Command, Subscription } from "effect/ui";
import { Toaster } from "effect/ui/kit";

import type { Wording } from "./Words.ts";

/** Carries a press on the button from the edge of the window to the part of the page that knows what to take back. */
class Presses extends Context.Service<Presses, PubSub.PubSub<string>>()("wsctl/components/Presses") {
  static readonly layer = Layer.effect(this, PubSub.unbounded<string>());
}

/** Somebody has pressed the button. */
export class Undo extends Command.Service<Undo>()("Undo", { args: { id: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.map(
      Presses,
      (presses) =>
        ({ id }) =>
          Effect.asVoid(PubSub.publish(presses, id)),
    ),
  ).pipe(Layer.provideMerge(Presses.layer), Layer.merge(Toaster.layer));
}

/** Tells something with a button. What is told next of the same thing takes its place. */
export const offering = (id: string, message: string, action: string) =>
  show({ id, message, action, duration: "long", showClose: true });

/** Tells what was done, and offers to take it back. */
export const undoable = ({ messages: { common } }: Wording, id: string, message = common.saved) =>
  offering(id, message, common.undo);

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
