/** What the first page and the manual say that wsctl refuses, tried. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Predicate, String } from "effect";
import { SqlClient, type SqlError } from "effect/sql";

import * as World from "../support/world.ts";

/** Each statement in the guide, with the answer below it. */
const shownIn = (guide: string) =>
  Array.map(
    Array.fromIterable(String.matchAll(/^wsctl=# (.*)\nERROR: {2}(.*)$/gm)(guide)),
    ([, statement = "", answer = ""]) => ({ statement, answer }),
  );

/** What PostgreSQL says about a statement that it does not carry out. */
const answerTo = <A>(statement: Effect.Effect<A, SqlError.SqlError>, part: "constraint" | "message") =>
  Effect.map(Effect.flip(statement), ({ reason: { cause } }) =>
    Predicate.hasProperty(cause, part) ? cause[part] : cause,
  );

/** An invoice over 120 of which 45 are paid, on which somebody writes SQL by hand. */
const partlyPaid = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const product = yield* World.addProduct({ prices: { monthly: 12_000 } });
  const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
  yield* World.pay(invoice, invoice.id, 4500);
  return { invoice, sql: yield* SqlClient.SqlClient };
});

layer(Layer.merge(World.layer, NodeServices.layer))("What is refused", (it) => {
  it.effect("is an invoice that SQL marks as paid, and what the rule is made of", () =>
    Effect.gen(function* () {
      const { invoice, sql } = yield* partlyPaid;
      const answers = yield* Effect.forEach(
        [
          sql`update invoices set status = 'paid', paid_on = current_date where id = ${invoice.id}`,
          sql`update invoices set status = 'paid', paid_on = current_date, paid = total where id = ${invoice.id}`,
          sql`update invoices set status = 'paid', paid_on = current_date, credit = 7500 where id = ${invoice.id}`,
          sql`update invoices set status = 'paid', paid_on = current_date, adjusted = -7500 where id = ${invoice.id}`,
          sql`update invoices set status = 'paid', paid_on = current_date, total = 4500 where id = ${invoice.id}`,
          sql`update invoices set status = 'paid', paid_on = current_date, past = 'settled' where id = ${invoice.id}`,
        ],
        (statement) => answerTo(statement, "constraint"),
      );
      assert.deepStrictEqual(answers, [
        "invoices_held",
        "invoices_held_is_derived",
        "invoices_held_is_derived",
        "invoices_adjusted_is_derived",
        "invoices_final",
        "invoices_final",
      ]);
    }),
  );

  it.effect("is what PostgreSQL answers in the guide to security", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const shown = shownIn(yield* files.readFileString("docs/security.md"));
      assert.isNotEmpty(shown);

      const sql = yield* SqlClient.SqlClient;
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      yield* World.pay(invoice, "first");

      const answers = yield* Effect.forEach(shown, ({ statement }) =>
        Effect.map(answerTo(sql.unsafe(statement), "message"), (answer) => ({ statement, answer })),
      );
      assert.deepStrictEqual(answers, shown);
    }),
  );
});
