import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Redacted, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { Person } from "#domain/Person";
import * as FirstPage from "#server/FirstPage";
import { inquiry, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

/** How many steps there are, the outer ones, and those in which something happened. */
const trend = (step: "day" | "month" | "year") =>
  Effect.map(inquiry(FirstPage.trend(step)), ({ points }) => ({
    length: points.length,
    first: Array.map(Array.take(points, 1), Struct.get("from")),
    last: Array.map(Array.takeRight(points, 1), Struct.get("from")),
    found: Array.flatMap(points, ({ from, income, orders }) =>
      orders === 0 && income.amount === 0 ? [] : [[from, orders, income.amount]],
    ),
  }));

const sign = (person: Person) => operation(Sessions.begin(person));

layer(World.layer, { buildPerTest: true })("The first page of the staff", (test) => {
  test.effect("is arranged by each of them, and has only what they may see", () =>
    Effect.gen(function* () {
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      const roleId = yield* operation(Staff.addRole({ name: "Helpers", permissions: ["support"] }));
      const ben = Desk.asAdmin(yield* Desk.addAdmin("Ben", [], { roleId }));
      const partsOf = Effect.map(inquiry(FirstPage.arrangement), ({ parts }) =>
        Array.map(parts, ({ look, part }) => (look === "open" ? part : `${part} ${look}`)),
      );
      assert.deepStrictEqual(yield* ben(partsOf), ["waiting", "todos", "running", "staffOnline"]);

      yield* ada(
        operation(
          FirstPage.arrange([
            { part: "servers", look: "open" },
            { part: "waiting", look: "folded" },
            { part: "income", look: "hidden" },
          ]),
        ),
      );
      // What they did not name follows, so that nobody misses what is new.
      assert.deepStrictEqual(yield* ada(partsOf), [
        "servers",
        "waiting folded",
        "income hidden",
        "todos",
        "trend",
        "balances",
        "running",
        "automation",
        "health",
        "activity",
        "customersOnline",
        "staffOnline",
      ]);
      assert.deepStrictEqual(yield* ben(partsOf), ["waiting", "todos", "running", "staffOnline"]);
    }),
  );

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

  test.effect("knows who is here, and who has gone", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const grace = yield* World.addCustomer("Grace Hopper");
      const alan = yield* World.addCustomer("Alan Turing");
      const adaId = yield* Desk.addAdmin("Ada");
      yield* sign(yield* World.ownerOf(grace.id));
      const token = yield* sign(yield* World.ownerOf(alan.id));
      yield* sign({ _tag: "Admin", id: adaId });
      // A colleague who acts for a customer is not that customer.
      yield* World.onAccount(grace.id, Sessions.act({ id: adaId }));

      const names = Effect.map(inquiry(FirstPage.onlineCustomers), ({ count, latest }) => [
        count,
        ...Array.map(latest, ({ customer }) => customer.name),
      ]);
      const colleagues = Effect.map(inquiry(FirstPage.onlineStaff), Array.map(Struct.get("name")));
      assert.strictEqual((yield* names)[0], 2);
      assert.deepStrictEqual(yield* colleagues, ["Ada"]);

      const now = yield* DateTime.now;
      const before = DateTime.formatIso(DateTime.subtractDuration(now, Duration.minutes(20)));
      yield* sql`update sessions set seen_at = ${before}`;
      assert.deepStrictEqual(yield* names, [0]);
      assert.deepStrictEqual(yield* colleagues, []);

      // Using the session again tells that its customer is back.
      yield* Sessions.customerOf(Redacted.make(Redacted.value(token)));
      assert.deepStrictEqual(yield* names, [1, "Alan Turing"]);
    }),
  );
});
