import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { stripeScript } from "#components/Element";

layer(NodeServices.layer)("The form of Stripe", (it) => {
  it.effect("runs the version of their script for which the types are made", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const [, version = ""] =
        /RELEASE_TRAIN = '(\w+)'/u.exec(yield* files.readFileString("node_modules/@stripe/stripe-js/dist/pure.mjs")) ??
        [];
      assert.strictEqual(stripeScript, `https://js.stripe.com/${version}/stripe.js`);
    }),
  );
});
