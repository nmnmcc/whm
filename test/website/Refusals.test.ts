/** What the first page shows of the database is true. */
import { assert, layer } from "@effect/vitest";
import { Effect, Predicate } from "effect";
import { SqlClient } from "effect/sql";

import { refusals } from "#website/Refusals";

import * as World from "../support/world.ts";

layer(World.layer)("The refusals on the website", (it) => {
  it.effect("are what PostgreSQL answers", () =>
    Effect.gen(function* () {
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
      assert.deepStrictEqual(answers, [...refusals]);
    }),
  );
});
