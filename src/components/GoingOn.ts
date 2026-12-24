/** Leads on from a page after the thing that it was about is gone, such as one that was deleted there. */
import { Array, Effect, Schema, Stream } from "effect";
import { Command, Component, Query, Router, UiSchema } from "effect/ui";

import { Everything } from "./Everything.ts";

/** What the `removals` of a side make old. No page asks for anything of that name, but whatever sends one knows it by that. */
export const Removal = Query.Tag("removal");

/** Whether a command takes away the thing of its page, so that it has not made anything old whether it was done or not. */
export const isRemoval = ({ invalidates }: Command.Declared): boolean => Array.contains(invalidates, Removal);

/** Leads to another page, and makes everything old once that is there. */
export class GoOn extends Command.Service<GoOn>()("GoOn", {
  /** Where to, or null if the page stays. */
  args: { href: Schema.NullOr(Schema.String) },
  invalidates: () => [Everything],
}) {
  static readonly layer = this.toLayer(
    Effect.map(Router.Router, (router) =>
      Effect.fnUntraced(function* ({ href }: { readonly href: string | null }) {
        if (href === null) return;
        const { seq } = router.location();
        const outcome = yield* router.navigate(href, { replace: true });
        // Whoever is there already stays, and sees what has become of it.
        if (outcome === "navigated" && router.location().seq === seq) return;
        // If something on the page is not saved, somebody is asked first, and as long as they stay it is still there.
        yield* router.settled.pipe(
          Stream.filter(({ location }) => location.seq > seq),
          Stream.runHead,
        );
      }),
    ),
  );
}

const Message = UiSchema.TaggedEnum({
  /** The thing of the page is gone. */
  Gone: { href: Schema.String },
  /** It was not to be, and nobody has asked since whether the thing is as it was. */
  Kept: {},
  /** The page has gone, and all that the others know is asked for anew. */
  Arrived: {},
});

/**
 * Belongs to the frame, and leads on from a page whose thing is gone. A command that makes everything old would have the
 * page ask once more for that thing, and be told that it is not there, for as long as the page is. So what takes away the
 * thing of a page is one of the `removals` of its side, which make nothing old by themselves, and this does so once the
 * page has gone. The page itself cannot, as whatever it does ends with it, and a moment too early.
 *
 * Between the two a list still has the thing. What shows something of a list by itself waits for as long.
 */
export const GoingOn = Component.define({
  name: "GoingOn",
  model: Schema.Struct({ isUnderway: Schema.Boolean }),
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Gone", "Kept"] },
}).make({
  init: () => ({ isUnderway: false }),
  update: {
    Gone: ($, { href }) => $.set({ isUnderway: true }).run(GoOn.make({ href }).pipe(Command.as(Message.Arrived()))),
    Kept: ($) => $.run(GoOn.make({ href: null }).pipe(Command.asNoop)),
    Arrived: () => ({ isUnderway: false }),
  },
});

/** What a page tells `GoingOn` once its thing is gone, and what if that was refused. */
export const goneTo = (href: string) => Message.Gone({ href });
export const kept = Message.Kept();
