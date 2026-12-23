import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { stripeScript } from "#components/Element";

layer(NodeServices.layer)("The form of Stripe", (it) => {
  it.effect("runs the version of their script for which the types are made", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const typed = yield* path.fromFileUrl(new URL(import.meta.resolve("@stripe/stripe-js/pure")));
      const [, version = ""] = /RELEASE_TRAIN = '(\w+)'/u.exec(yield* files.readFileString(typed)) ?? [];
      assert.strictEqual(stripeScript, `https://js.stripe.com/${version}/stripe.js`);
    }),
  );
});
