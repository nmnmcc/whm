/** How long records are kept, and when a shorter time than before begins to hold. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option } from "effect";
import { TestClock } from "effect/testing";

import type { KeepingRule } from "#domain/Retention";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { holding } from "#server/Keeping";
import { inquiry, operation } from "#server/Operation";
import * as Retention from "#server/Retention";
import * as Settings from "#server/Settings";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const stateOf = (rule: KeepingRule) =>
  Effect.map(inquiry(Retention.view), ({ kept }) =>
    Option.getOrThrow(Array.findFirst(kept, (each) => each.rule === rule)),
  );

/** Calls that were made some days ago. */
const called = (days: ReadonlyArray<number>) =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    yield* operation(
      Writer.use((writer) =>
        writer.insert(tables.moduleLogs).values(
          Array.map(days, (ago) => ({
            module: "stripe",
            action: "charge",
            request: "",
            response: "",
            failed: false,
            matters: [],
            createdAt: DateTime.subtract(now, { days: ago }),
          })),
        ),
      ),
    );
  });

layer(World.layer, { buildPerTest: true })("Old records", (test) => {
  test.effect("are counted with those that go next, by the rules that hold and by the draft", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      const root = yield* Desk.addAdmin("Root");
      yield* called([1, 40, 100]);
      assert.deepStrictEqual(yield* stateOf("keepModuleLogs"), {
        rule: "keepModuleLogs",
        count: 3,
        due: 1,
        drafted: null,
      });
      yield* operation(Settings.draft({ keepModuleLogs: 30 })).pipe(Desk.asAdmin(root));
      World.isWith(yield* stateOf("keepModuleLogs"), { due: 1, drafted: 2 });
    }),
  );

  test.effect("go by a shorter time only a day after it was published, and by a longer one at once", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      const root = yield* Desk.addAdmin("Root");
      const save = (days: number) => operation(Settings.save({ keepModuleLogs: days })).pipe(Desk.asAdmin(root));
      const held = Effect.map(inquiry(holding), ({ keepModuleLogs }) => keepModuleLogs);
      yield* save(90);
      yield* TestClock.adjust("2 days");
      yield* save(30);
      assert.strictEqual(yield* held, 90);
      yield* TestClock.adjust("23 hours");
      assert.strictEqual(yield* held, 90);
      yield* TestClock.adjust("2 hours");
      assert.strictEqual(yield* held, 30);
      yield* save(365);
      assert.strictEqual(yield* held, 365);
      // What held within the last day still counts.
      yield* save(30);
      assert.strictEqual(yield* held, 365);
    }),
  );
});
