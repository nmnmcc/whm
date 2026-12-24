import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Option, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { TaskCondition } from "#domain/DailyRules";
import type { DailyTask } from "#domain/DailyWork";
import * as Daily from "#server/Daily";
import * as DailyHistory from "#server/DailyHistory";
import * as DailyRules from "#server/DailyRules";
import * as Health from "#server/Health";
import { inquiry, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const planOf = (task: DailyTask) =>
  Effect.map(inquiry(DailyRules.plan), ({ tasks }) =>
    Option.getOrThrow(Array.findFirst(tasks, (one) => one.task === task)),
  );
const conditionOf = (task: DailyTask) => Effect.map(planOf(task), Struct.get("condition"));
const turn = (task: Parameters<typeof DailyRules.turn>[0], isOn: boolean) => operation(DailyRules.turn(task, isOn));
const save = (rules: Parameters<typeof Settings.save>[0]) => operation(Settings.save(rules));

const after = (days: number): TaskCondition => ({ _tag: "Around", mark: "due", days: [days] });

const lastOf = (task: DailyTask) =>
  Effect.map(planOf(task), ({ last }) =>
    last === null ? undefined : Struct.pick(last, ["done", "failed", "heldBack"]),
  );

/** Two customers who have not paid what was due on the 15th of February, on the day on which their services are suspended. */
const twoLate = Effect.gen(function* () {
  const services = yield* Effect.forEach(["Kim Lee", "Ana Sousa"], (name) =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer(name);
      return (yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }))).id;
    }),
  );
  yield* World.liveThrough("2025-02-01");
  return {
    statuses: Effect.map(
      Effect.forEach(services, World.serviceNow),
      Array.map((service) => service?.status),
    ),
  };
});

const held = Effect.map(inquiry(Health.state), ({ findings }) =>
  Array.filter(findings, ({ _tag }) => _tag === "TaskHeldBack"),
);

layer(World.layer, { buildPerTest: true })("The tasks of the daily work", (test) => {
  test.effect("say when they do something, by the rules of the operator", () =>
    Effect.gen(function* () {
      yield* save({
        overdueNoticeDays: [5, 1],
        remindDaysBefore: 7,
        chargeAgain: { every: 3, times: 2 },
        suspendAfter: 10,
        lateFee: null,
      });
      const { nextAt, tasks } = yield* inquiry(DailyRules.plan);
      const plan = HashMap.fromIterable(Array.map(tasks, (one) => [one.task, one] as const));
      const of = (task: DailyTask) => Option.getOrThrow(HashMap.get(plan, task));

      assert.deepStrictEqual(of("remind").condition, { _tag: "Around", mark: "due", days: [-7, 5, 1] });
      assert.deepStrictEqual(of("charge").condition, { _tag: "Around", mark: "due", days: [0, 3, 6] });
      assert.deepStrictEqual(of("suspend").condition, after(10));
      assert.isNull(of("late_fee").condition);
      // What is off has nothing to do the next time, and files are only counted by looking at all of them.
      assert.isNull(of("late_fee").next);
      assert.isNull(of("sweep").next);
      assert.strictEqual(of("suspend").next, 0);
      assert.isTrue(nextAt.epochMilliseconds > 0);
      // Where backups go is not set up yet.
      assert.isNull(of("backup").condition);
    }),
  );

  test.effect("are switched off, and on again as they were", () =>
    Effect.gen(function* () {
      yield* save({ suspendAfter: 4 });
      yield* turn("suspend", false);
      assert.isNull(yield* conditionOf("suspend"));
      yield* turn("suspend", true);
      assert.deepStrictEqual(yield* conditionOf("suspend"), after(4));

      // One that depends on several rules has all of them again.
      yield* save({ remindDaysBefore: null, overdueNoticeDays: [2, 9] });
      yield* turn("remind", false);
      yield* turn("remind", true);
      assert.deepStrictEqual(yield* conditionOf("remind"), { _tag: "Around", mark: "due", days: [2, 9] });
    }),
  );

  test.effect("cannot be switched on if nobody has ever said when they do something", () =>
    Effect.gen(function* () {
      const problem = yield* Effect.flip(turn("terminate", true));
      World.isWith(problem, { _tag: "Refused", rule: "task_without_rule" });
      assert.isNull(yield* conditionOf("terminate"));
    }),
  );

  test.effect(
    "do nothing by themselves if there is more to do than the limit, and all of it once staff want that",
    () =>
      Effect.gen(function* () {
        yield* save({
          suspendAfter: 3,
          taskLimits: { give_up: null, suspend: 1, terminate: null, withdraw: null, erase: null },
        });
        const { statuses } = yield* twoLate;
        yield* World.liveThrough("2025-02-18");
        assert.deepStrictEqual(yield* statuses, ["active", "active"]);
        assert.deepStrictEqual(yield* held, [{ _tag: "TaskHeldBack", task: "suspend", count: 2, limit: 1 }]);
        assert.deepStrictEqual(yield* lastOf("suspend"), { done: 0, failed: 0, heldBack: 2 });
        const [day] = Array.reverse(yield* inquiry(DailyHistory.days));
        assert.deepStrictEqual([day?.run?.heldBack, day?.run?.failed], [1, 0]);

        // To have all of the work done is not to have looked at this task.
        const ada = yield* Desk.addAdmin("Ada");
        yield* operation(Daily.order({ tasks: null })).pipe(Desk.asAdmin(ada));
        yield* World.work;
        assert.deepStrictEqual(yield* statuses, ["active", "active"]);

        yield* operation(Daily.order({ tasks: ["suspend"] })).pipe(Desk.asAdmin(ada));
        yield* World.work;
        assert.deepStrictEqual(yield* statuses, ["suspended", "suspended"]);
        assert.deepStrictEqual(yield* held, []);
      }),
  );

  test.effect("are done as ever within the limit", () =>
    Effect.gen(function* () {
      yield* save({
        suspendAfter: 3,
        taskLimits: { give_up: null, suspend: 2, terminate: null, withdraw: null, erase: null },
      });
      const { statuses } = yield* twoLate;
      yield* World.liveThrough("2025-02-18");
      assert.deepStrictEqual(yield* statuses, ["suspended", "suspended"]);
      assert.deepStrictEqual(yield* held, []);
    }),
  );

  test.effect("have a history by weeks and by records", () =>
    Effect.gen(function* () {
      yield* save({ suspendAfter: 3 });
      yield* twoLate;
      yield* World.liveThrough("2025-02-18");
      yield* World.setDay("2025-02-26");
      const { entries, weeks } = yield* inquiry(DailyHistory.taskHistory("suspend"));
      assert.lengthOf(weeks, 12);
      assert.deepStrictEqual(Array.takeRight(weeks, 2), [
        { from: "2025-02-13", done: 2 },
        { from: "2025-02-20", done: 0 },
      ]);
      assert.deepStrictEqual(
        Array.map(entries, ({ day, subject }) => [day, subject?.customer.name]),
        [
          ["2025-02-18", "Ana Sousa"],
          ["2025-02-18", "Kim Lee"],
        ],
      );
    }),
  );

  test.effect("say what became of something that failed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const sql = yield* SqlClient.SqlClient;
      yield* sql`alter table invoices add constraint full_up check (issued_on < '2025-02-01')`;
      yield* World.setDay("2025-02-10");
      const first = yield* Daily.work({ tasks: ["invoice"] });
      const failed = Effect.map(inquiry(DailyHistory.report(first, { only: "failed" })), ({ entries }) =>
        Array.map(entries.entries, Struct.get("later")),
      );
      assert.deepStrictEqual(yield* failed, [null]);

      yield* Daily.work({ tasks: ["invoice"] });
      const became = Effect.map(failed, ([one]) => [one?.tries, one?.isDone, one?.cause._tag]);
      assert.deepStrictEqual(yield* became, [1, false, "Command"]);

      yield* sql`alter table invoices drop constraint full_up`;
      yield* operation(Daily.order({ tasks: ["invoice"] })).pipe(Desk.asAdmin(yield* Desk.addAdmin("Ada")));
      yield* World.work;
      assert.deepStrictEqual(yield* became, [2, true, "Staff"]);
    }),
  );
});
