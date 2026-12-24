/** What the first page of the settings says of what is set up. */
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect } from "effect";

import { Destination, unconditional } from "#domain/Hooks";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Hooks from "#server/hooks/Hooks";
import { inquiry, operation } from "#server/Operation";
import * as Plugins from "#server/Plugins";
import * as SetupState from "#server/SetupState";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const seenBy = (id: Parameters<typeof Desk.asAdmin>[0]) => inquiry(SetupState.view).pipe(Desk.asAdmin(id));

const addHook = (name: string, enabled: boolean) =>
  operation(
    Hooks.add({
      name,
      enabled,
      events: ["RecordSaved"],
      conditions: unconditional,
      withContact: false,
      language: "en",
      destination: Destination.make({ _tag: "Program", url: "https://program.example/events" }),
    }),
  );

layer(World.layer, { buildPerTest: true })("What is set up", (test) => {
  test.effect("is counted as it is now", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const before = yield* seenBy(ada);
      World.isWith(before, { broken: 0, departments: 0, sendsMails: true });
      assert.deepStrictEqual<ReadonlyArray<string>>(before.currencies, ["USD", "JPY"]);
      assert.strictEqual(before.plugins.on, before.plugins.all);

      yield* Desk.addDepartment("Help");
      yield* Plugins.switchTo("vies", false);
      const after = yield* seenBy(ada);
      World.isWith(after, { departments: 1, plugins: { on: before.plugins.all - 1, all: before.plugins.all } });
    }),
  );

  test.effect("counts what does not work any more", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* addHook("Chat", true);
      // Nobody waits for one that is switched off.
      yield* addHook("Old", false);
      const failingSince = yield* DateTime.now;
      yield* operation(Writer.use((writer) => writer.update(tables.hooks).set({ failingSince })));
      World.isWith(yield* seenBy(ada), { broken: 1, hooks: 1 });
    }),
  );

  test.effect("tells of the staff only whoever may see them", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const roleId = yield* operation(Staff.addRole({ name: "Setup", permissions: ["settings"], leavesOut: [] }));
      const ben = yield* Desk.addAdmin("Ben", [], { roleId });
      assert.isNull((yield* seenBy(ben)).staff);
      World.isWith((yield* seenBy(ada)).staff ?? undefined, { admins: 2, keys: 0 });
    }),
  );
});
