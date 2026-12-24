import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Exit, Fiber, Number, Result, Struct } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { type DailyCount, type DailyOrder, DailyTask } from "#domain/DailyWork";
import * as Daily from "#server/Daily";
import * as DailyHistory from "#server/DailyHistory";
import * as DailyRules from "#server/DailyRules";
import * as Lease from "#server/Lease";
import { inquiry, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

/** A customer with two websites, and an invoice for one of them that was not paid. */
const customer = Effect.gen(function* () {
  const { id } = yield* World.addCustomer("Kim Lee");
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  yield* World.running(id, product);
  yield* World.liveThrough("2025-02-01");
  yield* World.running(id, product);
  yield* World.setDay("2025-02-10");
  return id;
});

const runs = Effect.map(inquiry(DailyHistory.runs({})), Struct.get("entries"));

/** Has some of the work done for an administrator. */
const ordered = Effect.fnUntraced(function* (tasks: DailyOrder["tasks"]) {
  const id = yield* operation(Daily.order({ tasks })).pipe(Desk.asAdmin(yield* Desk.addAdmin("Grete")));
  yield* World.work;
  return id;
});

/** Sets the clock. */
const at = (instant: string) => TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(instant)));

/** How much was done for each task for which there was anything to do. */
const doneIn = (counts: ReadonlyArray<Pick<DailyCount, "task" | "done">>) =>
  Array.filterMap(counts, ({ done, task }) => (done > 0 ? Result.succeed([task, done]) : Result.failVoid));

/** All that the database holds, as far as somebody could have changed it. */
const everything = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ name: string }>`
    select relname as name from pg_class where relkind = 'r' and relnamespace = current_schema()::regnamespace order by 1`;
  return yield* Effect.forEach(tables, ({ name }) =>
    Effect.map(
      sql<{
        rows: string;
      }>`select coalesce(string_agg(t::text, chr(10) order by t::text), '') as rows from ${sql(name)} t`,
      ([content]) => [name, content?.rows] as const,
    ),
  );
});

layer(World.layer, { buildPerTest: true })("The daily work", (test) => {
  test.effect("is done by one at a time, so that nobody is reminded twice", () =>
    Effect.gen(function* () {
      yield* customer;
      const results = yield* Effect.all([Effect.exit(World.dailyWork), Effect.exit(World.dailyWork)], {
        concurrency: 2,
      });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoiceReminder"), 1);
      assert.lengthOf(Array.filter(results, Exit.isSuccess), 1);
      // The other has left nothing behind that would look as if it were still to be done.
      assert.lengthOf(
        Array.filter(yield* runs, ({ day }) => day === "2025-02-10"),
        1,
      );
    }),
  );

  test.effect("tells what there is to do for each task, and changes nothing by that", () =>
    Effect.gen(function* () {
      yield* customer;
      yield* World.setRules({ ratesDaily: true, restAfter: 30, suspendAfter: 5, watchServers: true });
      const before = yield* everything;
      const waiting = yield* World.waiting;

      const due = yield* Effect.forEach(DailyTask.literals, (task) => inquiry(Daily.due(task)));
      const [reminder] = Array.flatMap(due, ({ subjects, task }) => (task === "remind" ? subjects : []));
      assert(reminder?._tag === "Invoice");
      assert.strictEqual(reminder.customer.name, "Kim Lee");
      assert.deepStrictEqual(yield* everything, before);
      assert.deepStrictEqual(yield* World.waiting, waiting);

      // It is what is done then.
      yield* World.dailyWork;
      const { counts } = yield* World.dailyReport();
      assert.deepStrictEqual(
        doneIn(Array.map(counts, ({ done, failed, task }) => ({ task, done: done + failed }))),
        doneIn(Array.map(due, ({ count, task }) => ({ task, done: count }))),
      );
    }),
  );

  test.effect("can be done one task at a time, and says who wanted that", () =>
    Effect.gen(function* () {
      yield* customer;
      const id = yield* ordered(["look"]);
      const { counts, run } = yield* World.dailyReport();
      World.isWith(run, {
        id,
        tasks: ["look"],
        cause: { _tag: "Staff", name: "Grete", program: null },
        progress: "over",
        done: 2,
        failed: 0,
      });
      assert.deepStrictEqual(doneIn(counts), [["look", 2]]);
      assert.strictEqual(yield* World.mailsOf("InvoiceReminder"), 0);
      assert.strictEqual(yield* World.mailsOf("StaffSummary"), 0);

      // Whether the work of the day was done is about all of it.
      const { tasks } = yield* inquiry(DailyRules.plan);
      assert.deepStrictEqual(
        Array.filterMap(tasks, ({ last, task }) => (last?.runId === id ? Result.succeed(task) : Result.failVoid)),
        ["look"],
      );
      World.isWith(yield* inquiry(DailyHistory.state), { isLate: true });
    }),
  );

  test.effect("does several tasks in its own order, whatever order they come in", () =>
    Effect.gen(function* () {
      yield* customer;
      yield* ordered(["remind", "invoice"]);
      const { counts } = yield* World.dailyReport();
      assert.deepStrictEqual(Array.map(counts, Struct.get("task")), ["invoice", "remind"]);
    }),
  );

  test.effect("begins by itself once a day, at the hour of the operator", () =>
    Effect.gen(function* () {
      yield* World.setRules({ dailyHour: 3, timeZone: "Europe/Berlin" });
      const next = Effect.map(inquiry(DailyRules.plan), ({ nextAt }) => DateTime.formatIso(nextAt));
      yield* at("2025-03-29T01:59:00Z");
      yield* Daily.orderOnTime;
      assert.isEmpty(yield* runs);
      assert.strictEqual(yield* next, "2025-03-29T02:00:00.000Z");

      yield* at("2025-03-29T02:00:00Z");
      yield* Effect.all([Daily.orderOnTime, Daily.orderOnTime], { concurrency: 2 });
      yield* Daily.orderOnTime;
      assert.lengthOf(yield* runs, 1);
      World.isWith((yield* runs)[0], { cause: { _tag: "Hour" }, progress: "waiting" });
      // The clocks are set to summer time in that night.
      assert.strictEqual(yield* next, "2025-03-30T01:00:00.000Z");
    }),
  );

  test.effect("says that it was broken off", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* Daily.orderOnTime;
      const progress = Effect.map(runs, Array.map(Struct.get("progress")));
      assert.deepStrictEqual(yield* progress, ["waiting"]);
      yield* sql`update daily_runs set began_at = now()`;
      assert.deepStrictEqual(yield* progress, ["broken_off"]);
      assert.deepStrictEqual(yield* Lease.throughout(DailyHistory.subject)(progress), ["under_way"]);
      yield* World.work;
      assert.deepStrictEqual(yield* progress, ["over"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What takes hours", (test) => {
  test.effect("is kept from others for as long as it takes", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const minutesLeft = Effect.map(
        sql<{
          left: number;
        }>`select extract(epoch from until - now())::int / 60 as left from leases where subject = 'long'`,
        (rows) => Number.sumAll(Array.map(rows, Struct.get("left"))),
      );
      const working = yield* Effect.forkChild(Lease.throughout("long")(Effect.never), { startImmediately: true });
      yield* Effect.repeat(minutesLeft, { until: (left) => left > 0 });
      yield* sql`update leases set until = now() + interval '1 minute' where subject = 'long'`;
      yield* TestClock.adjust("5 minutes");
      yield* Effect.repeat(minutesLeft, { until: (left) => left > 1 });
      const refused = yield* Effect.exit(Lease.throughout("long")(Effect.void));
      assert.isTrue(Exit.isFailure(refused));

      // Whoever has lost it, as after hours without the database, does not go on beside the next.
      yield* sql`update leases set holder = uuidv7() where subject = 'long'`;
      yield* TestClock.adjust("5 minutes");
      const stopped = yield* Fiber.await(working);
      assert.isTrue(Exit.isFailure(stopped));
      assert.lengthOf(yield* sql`select subject from leases where subject = 'long'`, 1);
    }),
  );
});
