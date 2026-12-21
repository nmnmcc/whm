import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref } from "effect";
import { TestClock } from "effect/testing";

import * as Balances from "#server/Balances";
import { inquiry } from "#server/Operation";

import * as World from "../support/world.ts";

const asked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.filter((call) => call === "balance"),
  ),
);

const told = Effect.map(
  inquiry(Balances.list),
  Array.map((balances) => (balances._tag === "Told" ? balances.balances : balances.problem)),
);

layer(World.layer, { buildPerTest: true })("Balances at payment providers", (test) => {
  test.effect("are asked for once a quarter of an hour, unless staff ask again", () =>
    Effect.gen(function* () {
      const balances = [{ available: World.dollars(900_00), total: World.dollars(1000_00) }];
      assert.deepStrictEqual(yield* told, [balances]);
      assert.deepStrictEqual(yield* told, [balances]);
      assert.lengthOf(yield* asked, 1);

      yield* TestClock.adjust("15 minutes");
      yield* told;
      assert.lengthOf(yield* asked, 2);

      yield* Balances.forget;
      yield* told;
      assert.lengthOf(yield* asked, 3);
    }),
  );

  test.effect("tell what the provider said if it told nothing", () =>
    Effect.gen(function* () {
      yield* World.Outside.use(({ trouble }) => Ref.set(trouble, World.unreachable));
      assert.deepStrictEqual(yield* told, ["No answer."]);
    }),
  );
});
