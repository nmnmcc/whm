import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Layer, Result } from "effect";
import { RateLimiter } from "effect/persistence";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { refuse } from "#server/Ledger";
import * as Limits from "#server/Limits";
import { operation } from "#server/Operation";
import * as Tries from "#server/Tries";

import * as TestDatabase from "../support/database.ts";
import * as World from "../support/world.ts";

/** What one more process counts with, which has its own connections to the database of the test. */
const another = Effect.gen(function* () {
  const client = yield* SqlClient.SqlClient;
  const [current] = yield* client<{ readonly name: string }>`SELECT current_database() AS name`;
  const store = Layer.effect(RateLimiter.RateLimiterStore, Tries.make).pipe(
    Layer.provide(TestDatabase.layerOf(current?.name ?? "")),
  );
  return yield* TestClock.withLive(Layer.build(Layer.provide(RateLimiter.layer, store)));
});

const limit: Limits.Limit = { limit: 10, window: "15 minutes" };
const attempt = Limits.allow(["sign-in", "ada@example.com"], limit);

layer(World.layer, { buildPerTest: true })("Tries", (test) => {
  test.effect("are counted together by all processes, and come back one by one", () =>
    Effect.gen(function* () {
      const [here, there] = [yield* another, yield* another];
      const sql = yield* SqlClient.SqlClient;
      const several = Array.flatMap(Array.range(1, 10), () => [
        Effect.provideContext(attempt, here),
        Effect.provideContext(attempt, there),
      ]);
      const outcomes = yield* Effect.all(Array.map(several, Effect.result), { concurrency: "unbounded" });
      assert.lengthOf(Array.filter(outcomes, Result.isSuccess), 10);

      const again = Effect.provideContext(attempt, there);
      const { limit: most, policy, seconds } = yield* Effect.flip(again);
      assert.deepStrictEqual([policy, most, seconds], ["sign-in", 10, 900]);
      // Others have tries of their own.
      yield* Effect.provideContext(Limits.allow(["sign-in", "grace@example.com"], limit), here);

      // A tenth of the time later there is one of the ten again, and no more.
      yield* sql`UPDATE tries SET back_at = back_at - interval '90 seconds'`;
      yield* again;
      yield* Effect.flip(again);
      yield* sql`UPDATE tries SET back_at = back_at - interval '1 day'`;
      yield* Effect.replicateEffect(again, 10, { discard: true });
      yield* Effect.flip(again);
    }),
  );

  test.effect("say how long it takes until there is another", () =>
    Effect.gen(function* () {
      const process = yield* another;
      const limiter = Effect.provideContext(RateLimiter.RateLimiter, process);
      const consume = Effect.flatMap(limiter, (it) =>
        it.consume({ algorithm: "token-bucket", key: "once", limit: 2, window: "1 minute" }),
      );
      assert.strictEqual((yield* consume).remaining, 1);
      assert.strictEqual((yield* consume).remaining, 0);
      const { reason } = yield* Effect.flip(consume);
      const wait = reason._tag === "RateLimitExceeded" ? reason.retryAfter : Duration.zero;
      assert.closeTo(Duration.toSeconds(wait), 30, 5);
    }),
  );

  test.effect("count even if what they were for is undone", () =>
    Effect.gen(function* () {
      const process = yield* another;
      const undone = operation(Effect.andThen(attempt, refuse("nothing_to_invoice")));
      const outcomes = yield* Effect.replicateEffect(Effect.flip(Effect.provideContext(undone, process)), 11);
      assert.deepStrictEqual(
        Array.map(outcomes, ({ _tag }) => _tag),
        [...Array.replicate("Refused", 10), "TooMany"],
      );
    }),
  );
});
