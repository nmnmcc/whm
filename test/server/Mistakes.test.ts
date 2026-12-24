/** What staff find of the mistakes of wsctl by the codes that people were told. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";

import type { Permission } from "#domain/Permission";
import * as Logs from "#server/Logs";
import * as Mistakes from "#server/Mistakes";
import { inquiry, operation } from "#server/Operation";
import * as Search from "#server/Search";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const trace = "4f2a1b3c5d6e7f8091a2b3c4d5e6f708";

const pathsOf = Effect.fnUntraced(function* (search: string) {
  const { entries } = yield* inquiry(Logs.mistakes({ search }));
  return Array.map(entries, ({ method, path }) => `${method} ${path}`);
});

layer(World.layer, { buildPerTest: true })("A mistake", (test) => {
  test.effect("is noted once for each trace, without what is secret in its address", () =>
    Effect.gen(function* () {
      yield* Mistakes.note(
        trace,
        "GET",
        "http://localhost/api/staff/customers/0193b2c4-5d6e-7f80-91a2-b3c4d5e6f708/late-fees?q=Ada",
      );
      yield* Mistakes.note(trace, "GET", "/admin");
      yield* Mistakes.note(String.repeat(32)("0"), "POST", "/unsubscribe/kX93-aBq_7#there");
      assert.deepStrictEqual(yield* pathsOf(""), ["POST /unsubscribe/…", "GET /api/staff/customers/…/late-fees"]);
      assert.deepStrictEqual(yield* pathsOf("4f2a1b3c"), ["GET /api/staff/customers/…/late-fees"]);
    }),
  );

  test.effect("is found by its code or its trace, by those who may see the logs", () =>
    Effect.gen(function* () {
      yield* Mistakes.note(trace, "GET", "/news");
      const as = Effect.fnUntraced(function* (name: string, permission: Permission) {
        const roleId = yield* operation(Staff.addRole({ name: permission, permissions: [permission], leavesOut: [] }));
        const id = yield* Desk.addAdmin(name, [], { roleId });
        return (q: string) =>
          Effect.map(inquiry(Search.find({ q })).pipe(Desk.asAdmin(id)), (groups) =>
            Array.flatMap(groups, ({ entries }) =>
              Array.flatMap(entries, (hit) => (hit._tag === "Mistake" ? [hit.trace] : [])),
            ),
          );
      });
      yield* Desk.addAdmin("Root");
      const ada = yield* as("Ada", "logs");
      assert.deepStrictEqual(yield* ada("4F2A1B3C"), [trace]);
      assert.deepStrictEqual(yield* ada(trace), [trace]);
      // Not everything with a few digits in it is a code.
      assert.isEmpty(yield* ada("4f2a"));
      const ben = yield* as("Ben", "customers");
      assert.isEmpty(yield* ben("4f2a1b3c"));
    }),
  );

  test.effect("does not fill the database, however many there are", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(1, 70), (number) =>
        Mistakes.note(String.padStart(32, "0")(`${number}`), "GET", "/news"),
      );
      const { entries, isLast } = yield* inquiry(Logs.mistakes({}));
      const before = entries.at(-1)?.id;
      assert.isDefined(before);
      const { entries: others } = yield* inquiry(Logs.mistakes({ before }));
      assert.isFalse(isLast);
      assert.strictEqual(entries.length + others.length, 60);
    }),
  );
});
