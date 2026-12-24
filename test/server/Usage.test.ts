import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Stream, String } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { Usage as UseOfServer } from "#domain/Services";
import { Database, Writer } from "#server/database/Database";
import { services } from "#server/database/schema/index";
import * as Logs from "#server/Logs";
import * as Metering from "#server/Metering";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Reports from "#server/Reports";
import * as Usage from "#server/Usage";

import * as World from "../support/world.ts";

const first = CalendarDate.make("2025-03-01");
const second = CalendarDate.make("2025-03-02");
const third = CalendarDate.make("2025-03-03");

layer(World.layer, { buildPerTest: true })("What a service uses", (test) => {
  test.effect("is in the log of calls when somebody looks, and not when every service is asked", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const subject = yield* World.runningMachine;
      const looks = Effect.map(inquiry(Logs.calls({})), ({ entries }) =>
        Array.filter(entries, ({ action }) => action === "usage"),
      );
      const { read } = yield* Database;
      const { serverId } = yield* known(read.query.services.findFirst({ where: { id: subject.id } }));
      yield* Usage.readServer(yield* Effect.fromNullishOr(serverId));
      const days = yield* inquiry(Usage.during(subject.id, { from: first, until: first }));
      assert.deepStrictEqual(
        Array.map(days, ({ diskMegabytes }) => diskMegabytes),
        [1536],
      );
      assert.deepStrictEqual(yield* looks, []);
      yield* Provisioning.usage(subject);
      assert.lengthOf(yield* looks, 1);
    }),
  );

  test.effect("is kept day by day, the latest answer of a day counting", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* World.runningMachine;
      const tell = (day: string, usage: Partial<UseOfServer>) =>
        Effect.andThen(
          World.setDay(day),
          World.onAccount(
            customerId,
            Metering.record(id, {
              diskMegabytes: null,
              diskLimit: null,
              trafficMegabytes: null,
              trafficLimit: null,
              ...usage,
            }),
          ),
        );
      yield* tell("2025-03-01", { diskMegabytes: 400.4, diskLimit: 1000, trafficLimit: 5000 });
      yield* tell("2025-03-02", { diskMegabytes: 300, diskLimit: 1000, trafficMegabytes: 50, trafficLimit: 5000 });
      yield* tell("2025-03-02", { diskMegabytes: 200, diskLimit: 2000, trafficMegabytes: 60 });
      // A panel may tell the traffic alone.
      yield* tell("2025-03-03", { trafficMegabytes: 70 });
      assert.deepStrictEqual(yield* Usage.during(id, { from: first, until: third }), [
        { day: first, diskMegabytes: 400, diskLimit: 1000, trafficMegabytes: null, trafficLimit: null },
        { day: second, diskMegabytes: 200, diskLimit: 2000, trafficMegabytes: 60, trafficLimit: null },
        { day: third, diskMegabytes: null, diskLimit: null, trafficMegabytes: 70, trafficLimit: null },
      ]);
    }),
  );

  test.effect("is told to its customer by month, and day by day in a file", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* World.runningMachine;
      const tell = (day: string, diskMegabytes: number, trafficMegabytes: number | null) =>
        Effect.andThen(
          World.setDay(day),
          World.onAccount(
            customerId,
            Metering.record(id, { diskMegabytes, diskLimit: 1000, trafficMegabytes, trafficLimit: 5000 }),
          ),
        );
      const own = ofAccount(customerId);
      assert.deepStrictEqual(yield* inquiry(own(Usage.history(id))), { last: null, months: [] });
      // What the counter says the first time went through before anybody counted.
      yield* tell("2025-02-27", 100, 10);
      yield* tell("2025-02-28", 200, 30);
      // The panel counts anew in each month, and does not always tell the traffic.
      yield* tell("2025-03-01", 300, 5);
      yield* tell("2025-03-02", 400, null);
      const { last, months } = yield* inquiry(own(Usage.history(id)));
      World.isWith(last ?? undefined, {
        diskMegabytes: 400,
        diskLimit: 1000,
        trafficMegabytes: 5,
        trafficLimit: 5000,
      });
      assert.deepStrictEqual(months, [
        { from: CalendarDate.make("2025-02-27"), diskMegabytes: 200, trafficMegabytes: 20 },
        { from: first, diskMegabytes: 400, trafficMegabytes: 5 },
      ]);

      const file = yield* inquiry(own(Usage.file(World.contactOf(customerId, ["services"]), id)));
      const text = yield* Stream.mkString(Stream.decodeText(file.content));
      assert.deepStrictEqual(Array.drop(String.split(String.trim(text), "\r\n"), 1), [
        "2025-02-27,100,10",
        "2025-02-28,200,30",
        "2025-03-01,300,5",
        "2025-03-02,400,",
      ]);
      const { id: other } = yield* World.addCustomer("Mallory");
      World.isWith(yield* Effect.flip(inquiry(ofAccount(other)(Usage.history(id)))), { _tag: "NotFound" });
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
        assert.strictEqual(yield* World.dailyWork, 0);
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
      assert.strictEqual(yield* World.dailyWork, 0);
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
