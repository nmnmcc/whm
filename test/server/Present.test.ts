import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Redacted, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { Person } from "#domain/Person";
import * as Accounts from "#server/Accounts";
import * as Colleagues from "#server/Colleagues";
import { inquiry, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const sign = (person: Person) => operation(Sessions.begin(person, ["password"]));

layer(World.layer, { buildPerTest: true })("Customers and staff who are there", (test) => {
  test.effect("are known by when they last asked for something", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const grace = yield* World.addCustomer("Grace Hopper");
      const alan = yield* World.addCustomer("Alan Turing");
      const adaId = yield* Desk.addAdmin("Ada");
      yield* sign(yield* World.ownerOf(grace.id));
      const token = yield* sign(yield* World.ownerOf(alan.id));
      const ada = yield* sign({ _tag: "Admin", id: adaId });
      // A colleague who acts for a customer is not that customer.
      yield* World.onAccount(grace.id, Sessions.act({ id: adaId }, ada)).pipe(Desk.asAdmin(adaId));

      const names = Effect.map(inquiry(Accounts.present), ({ count, latest }) => [
        count,
        ...Array.map(latest, ({ customer }) => customer.name),
      ]);
      const colleagues = Effect.map(inquiry(Colleagues.present), Array.map(Struct.get("name")));
      assert.strictEqual((yield* names)[0], 2);
      assert.deepStrictEqual(yield* colleagues, ["Ada"]);

      const now = yield* DateTime.now;
      const before = DateTime.formatIso(DateTime.subtractDuration(now, Duration.minutes(20)));
      yield* sql`update sessions set seen_at = ${before}`;
      assert.deepStrictEqual(yield* names, [0]);
      assert.deepStrictEqual(yield* colleagues, []);

      // Using the session again tells that its customer is back.
      yield* Sessions.customerOf(Redacted.make(Redacted.value(token)), "");
      assert.deepStrictEqual(yield* names, [1, "Alan Turing"]);
    }),
  );
});
