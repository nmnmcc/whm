/** The world of the demo, before anybody lives in it. */
import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Redacted, Ref, Schema } from "effect";
import { Cookies, HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import * as Browser from "#demo/Browser";
import * as Dump from "#demo/Dump";
import { address } from "#demo/Story";
import { World } from "#demo/World";
import { SharedSide } from "#domain/api/SharedSide";
import { SignIn } from "#domain/Credentials";
import { Unproven } from "#domain/Errors";

/** A world sets the clock of its thread, which other tests go by as well. */
const world = Dump.empty.pipe(
  Layer.provide(
    Layer.effectDiscard(
      Effect.acquireRelease(
        Effect.sync(() => Date.now),
        (now) => Effect.sync(() => void (Date.now = now)),
      ),
    ),
  ),
);

layer(world, { timeout: "1 minute", excludeTestServices: true })("The world of the demo", (test) => {
  test.effect("keeps nobody waiting with a puzzle", () =>
    Effect.gen(function* () {
      const { client } = yield* World;
      // Unlike the other browsers of the demo, it solves none.
      const { entrance } = yield* HttpApiClient.make(SharedSide, {
        baseUrl: address.href,
        transformClient: Browser.keepingIn(yield* Ref.make(Cookies.empty)),
      }).pipe(Effect.provideService(HttpClient.HttpClient, client));
      const payload = yield* Browser.given(SignIn, {
        email: "ada@example.com",
        password: Redacted.make(Browser.password),
        code: null,
      });
      const error = yield* Effect.flip(entrance.signIn({ params: { realm: "staff" }, payload }));
      const isPuzzle = Schema.is(Unproven)(error) && error.puzzle._tag === "Work";
      assert.strictEqual(isPuzzle ? error.puzzle.bits : error, 0);
    }),
  );
});
