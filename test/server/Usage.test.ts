import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import * as Daily from "#server/Daily";
import { Writer } from "#server/database/Database";
import { services } from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Usage from "#server/Usage";

import * as World from "../support/world.ts";

const first = CalendarDate.make("2025-03-01");
const second = CalendarDate.make("2025-03-02");
const third = CalendarDate.make("2025-03-03");

layer(World.layer, { buildPerTest: true })("What a service uses", (test) => {
  test.effect("is kept day by day, the latest answer of a day counting", () =>
    Effect.gen(function* () {
      const { id } = yield* World.runningMachine;
      const usage = { diskLimit: 1000, trafficLimit: 5000 };
      yield* operation(Usage.record(id, first, { ...usage, diskMegabytes: 400.4, trafficMegabytes: null }));
      yield* operation(Usage.record(id, second, { ...usage, diskMegabytes: 300, trafficMegabytes: 50 }));
      yield* operation(
        Usage.record(id, second, { diskMegabytes: 200, diskLimit: 2000, trafficMegabytes: 60, trafficLimit: null }),
      );
      const span = { from: first, until: second };
      assert.deepStrictEqual(yield* Usage.during(id, span), [
        { day: first, diskMegabytes: 400, diskLimit: 1000, trafficMegabytes: null, trafficLimit: 5000 },
        { day: second, diskMegabytes: 200, diskLimit: 2000, trafficMegabytes: 60, trafficLimit: null },
      ]);
      assert.deepStrictEqual(
        yield* Usage.highest(id, span),
        Option.some({ diskMegabytes: 400, diskLimit: 2000, trafficMegabytes: 60, trafficLimit: null }),
      );
      assert.deepStrictEqual(
        yield* Usage.highest(id, { from: second, until: second }),
        Option.some({
          diskMegabytes: 200,
          diskLimit: 2000,
          trafficMegabytes: 60,
          trafficLimit: null,
        }),
      );
      // A panel may tell the traffic alone.
      yield* operation(
        Usage.record(id, third, { diskMegabytes: null, diskLimit: null, trafficMegabytes: 70, trafficLimit: null }),
      );
      assert.deepStrictEqual(
        yield* Usage.highest(id, { from: first, until: third }),
        Option.some({ diskMegabytes: 400, diskLimit: null, trafficMegabytes: 70, trafficLimit: null }),
      );
      assert.deepStrictEqual(
        yield* Usage.highest(id, { from: third, until: third }),
        Option.some({ diskMegabytes: null, diskLimit: null, trafficMegabytes: 70, trafficLimit: null }),
      );
      assert.isTrue(
        Option.isNone(
          yield* Usage.highest(id, { from: CalendarDate.make("2025-04-01"), until: CalendarDate.make("2025-04-30") }),
        ),
      );
    }),
  );

  test.effect(
    "is learned without the password of the account, which nobody can open once the secret key is another",
    () =>
      Effect.gen(function* () {
        yield* World.setDay("2025-03-03");
        const { id } = yield* World.runningMachine;
        const password = new Uint8Array(40);
        yield* operation(Writer.use((writer) => writer.update(services).set({ password }).where(eq(services.id, id))));
        assert.strictEqual(yield* Daily.run, 0);
        yield* World.work;
        const today = CalendarDate.make("2025-03-03");
        const days = yield* Usage.during(id, { from: today, until: today });
        assert.deepStrictEqual(
          Array.map(days, ({ diskMegabytes }) => diskMegabytes),
          [1536],
        );
      }),
  );

  test.effect("is asked of every server once a day, and the fullest come first", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-03");
      const { id } = yield* World.runningMachine;
      // A hosting account on another server, whose panel does not tell what it uses.
      const { id: customerId } = yield* World.addCustomer("Bo");
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 500 } }));
      assert.strictEqual(yield* Daily.run, 0);
      yield* World.work;
      const today = CalendarDate.make("2025-03-03");
      const days = yield* Usage.during(id, { from: today, until: today });
      assert.deepStrictEqual(
        Array.map(days, ({ diskMegabytes, diskLimit }) => [diskMegabytes, diskLimit]),
        [[1536, 20_480]],
      );
      const { rows } = yield* inquiry(Reports.view("usage", {}));
      assert.deepStrictEqual(
        Array.map(rows, (cells) => Array.map(cells.slice(5), (cell) => ("value" in cell ? cell.value : null))),
        [[1536, 7500, null, null]],
      );
    }),
  );
});
