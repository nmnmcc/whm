/** What administrators ask for whose role does not let them do something, and who gets to know. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect } from "effect";
import { TestClock } from "effect/testing";

import { NotFound } from "#domain/Errors";
import type { AdminId } from "#domain/Ids";
import type { Need, Permission } from "#domain/Permission";
import { Waiting } from "#domain/Workbench";
import * as AccessRequests from "#server/AccessRequests";
import * as Departures from "#server/Departures";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const addRole = (name: string, permissions: ReadonlyArray<Permission>) =>
  operation(Staff.addRole({ name, permissions, leavesOut: [] }));

/** Ada, who may do everything, and Ben, who answers tickets. */
const office = Effect.gen(function* () {
  const ada = yield* Desk.addAdmin("Ada");
  const helpers = yield* addRole("Helpers", ["support"]);
  return { ada, helpers, ben: yield* Desk.addAdmin("Ben", [], { roleId: helpers }) };
});

const ask = (id: AdminId, needs: ReadonlyArray<Need>) => operation(AccessRequests.ask(needs)).pipe(Desk.asAdmin(id));
const viewOf = (id: AdminId) => inquiry(Departures.view(id));

/** Who asks for what, in the queue of somebody. */
const waitingFor = (id: AdminId) =>
  Effect.map(inquiry(Workbench.list({})).pipe(Desk.asAdmin(id)), ({ entries }) =>
    Array.flatMap(entries, ({ what }) =>
      Waiting.guards.Permission(what) ? [`${what.asker.name}: ${Array.join(what.needs, ", ")}`] : [],
    ),
  );

layer(World.layer, { buildPerTest: true })("A request for a permission", (test) => {
  test.effect("waits for those who see administrators, until the role of whoever asks has it", () =>
    Effect.gen(function* () {
      const { ada, ben, helpers } = yield* office;
      const leads = yield* addRole("Leads", ["support", "admins.change"]);
      const cleo = yield* Desk.addAdmin("Cleo", [], { roleId: leads });

      // What they may do already is nothing to ask for.
      yield* ask(ben, ["support", "billing.disputes"]);
      assert.deepStrictEqual(yield* waitingFor(ada), ["Ben: billing.disputes"]);
      assert.deepStrictEqual(yield* waitingFor(cleo), ["Ben: billing.disputes"]);
      assert.deepStrictEqual(yield* waitingFor(ben), []);
      yield* ask(ben, ["reports", "billing.disputes"]);
      assert.deepStrictEqual(yield* waitingFor(ada), ["Ben: billing.disputes, reports"]);

      const granting = { id: ada, name: "Ada" };
      const own = (needs: ReadonlyArray<Need>) =>
        inquiry(AccessRequests.own(needs)).pipe(
          Desk.asAdmin(ben),
          Effect.map(({ granters }) => granters),
        );
      // Nobody gives away what they do not have.
      assert.deepStrictEqual(yield* own(["billing.disputes"]), [granting]);
      assert.deepStrictEqual(yield* own(["support"]), [granting, { id: cleo, name: "Cleo" }]);

      yield* operation(
        Staff.editRole(helpers, { name: "Helpers", permissions: ["support", "billing.disputes"], leavesOut: [] }),
      );
      assert.deepStrictEqual(yield* waitingFor(ada), ["Ben: reports"]);
      const { departments, email, language, name, notices, timeZone } = yield* viewOf(ben);
      const { roleId } = yield* viewOf(ada);
      yield* operation(Staff.edit(ben, { departments, email, language, name, notices, roleId, timeZone }));
      assert.deepStrictEqual(yield* waitingFor(ada), []);
      assert.isNull((yield* viewOf(ben)).request);
    }),
  );

  test.effect("is declined as it was seen, and ends with the account", () =>
    Effect.gen(function* () {
      const { ada, ben } = yield* office;
      yield* ask(ben, ["billing"]);
      const seenAt = yield* DateTime.now;
      yield* TestClock.adjust("1 minute");
      yield* ask(ben, ["reports"]);
      const decline = (askedAt: DateTime.Utc) =>
        operation(AccessRequests.decline(ben, { askedAt })).pipe(Desk.asAdmin(ada));
      assert.instanceOf(yield* Effect.flip(decline(seenAt)), NotFound);
      assert.deepStrictEqual(yield* waitingFor(ada), ["Ben: billing, reports"]);
      yield* decline(yield* DateTime.now);
      assert.deepStrictEqual(yield* waitingFor(ada), []);

      yield* ask(ben, ["billing"]);
      assert.deepStrictEqual(yield* waitingFor(ada), ["Ben: billing"]);
      yield* operation(
        Departures.leave(ben, {
          at: null,
          heirs: { tickets: null, todos: null, projects: null, waiting: null },
          removesKeys: false,
        }),
      );
      assert.deepStrictEqual(yield* waitingFor(ada), []);
    }),
  );
});
