/** The part of the address behind the question mark, which says what a page shows of its list and what is open in front of it. */
import { Effect, Schema } from "effect";
import { Command, Router } from "effect/ui";

/**
 * Changes some of it and leaves the rest. The page stays the same one: its
 * focus, what is typed in it and how far it was scrolled.
 */
export class PatchAddress extends Command.Service<PatchAddress>()("PatchAddress", {
  args: {
    /** What is undefined goes away. */
    patch: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    /** Whether one can go back to how it was. */
    isStep: Schema.Boolean,
  },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ isStep, patch }) =>
          Effect.asVoid(router.patchSearch(router.location().route, patch, { history: isStep ? "push" : "replace" })),
    ),
  );
}
