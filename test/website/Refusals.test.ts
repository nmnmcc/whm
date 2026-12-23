/** What the manual shows of the database is true. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Predicate, String } from "effect";
import { SqlClient } from "effect/sql";

import * as World from "../support/world.ts";

/** Each statement in the guide, with the answer below it. */
const shownIn = (guide: string) =>
  Array.map(
    Array.fromIterable(String.matchAll(/^wsctl=# (.*)\nERROR: {2}(.*)$/gm)(guide)),
    ([, statement = "", answer = ""]) => ({ statement, answer }),
  );

layer(Layer.merge(World.layer, NodeServices.layer))("The refusals in the guide to security", (it) => {
  it.effect("are what PostgreSQL answers", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const refusals = shownIn(yield* files.readFileString("docs/security.md"));
      assert.isNotEmpty(refusals);

      const sql = yield* SqlClient.SqlClient;
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      yield* World.pay(invoice, "first");

      const answers = yield* Effect.forEach(refusals, ({ statement }) =>
        sql.unsafe(statement).pipe(
          Effect.flip,
          Effect.map(({ reason: { cause } }) => ({
            statement,
            answer: Predicate.hasProperty(cause, "message") ? cause.message : cause,
          })),
        ),
      );
      assert.deepStrictEqual(answers, refusals);
    }),
  );
});
