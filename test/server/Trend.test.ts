import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { inquiry } from "#server/Operation";
import * as Trend from "#server/Trend";

import * as World from "../support/world.ts";

/** How many steps there are, the outer ones, and those in which something happened. */
const trend = (step: "day" | "month" | "year") =>
  Effect.map(inquiry(Trend.of(step)), ({ points }) => ({
    length: points.length,
    first: Array.map(Array.take(points, 1), Struct.get("from")),
    last: Array.map(Array.takeRight(points, 1), Struct.get("from")),
    found: Array.flatMap(points, ({ from, income, orders }) =>
      orders === 0 && income.amount === 0 ? [] : [[from, orders, income.amount]],
    ),
  }));

layer(World.layer, { buildPerTest: true })("The picture of the business", (test) => {
  test.effect("draws orders and income, in the time of the operator and in one currency", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      yield* World.setDay("2026-03-02");
      const { id } = yield* World.addCustomer("Grace Hopper");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.pay(invoice, "ch_1");
      // In Tokyo it is the first of March already.
      yield* sql`update orders set created_at = '2026-02-28T15:30:00Z'`;
      yield* sql`alter table transactions disable trigger user`;
      yield* sql`update transactions set created_at = '2026-01-31T14:59:59Z'`;

      assert.deepStrictEqual(yield* trend("day"), {
        length: 30,
        first: ["2026-02-01"],
        last: ["2026-03-02"],
        found: [["2026-03-01", 1, 0]],
      });
      assert.deepStrictEqual(yield* trend("month"), {
        length: 12,
        first: ["2025-04-01"],
        last: ["2026-03-01"],
        found: [
          ["2026-01-01", 0, 1000],
          ["2026-03-01", 1, 0],
        ],
      });
      assert.deepStrictEqual(yield* trend("year"), {
        length: 5,
        first: ["2022-01-01"],
        last: ["2026-01-01"],
        found: [["2026-01-01", 1, 1000]],
      });
    }),
  );
});
