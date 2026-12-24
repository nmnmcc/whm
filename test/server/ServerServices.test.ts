import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ServiceId } from "#domain/Ids";
import { Database, Writer } from "#server/database/Database";
import { usageDays } from "#server/database/schema/index";
import { inquiry, known, operation } from "#server/Operation";
import * as ServerServices from "#server/ServerServices";

import * as World from "../support/world.ts";

const onlyServer = Effect.flatMap(Database, ({ read }) => known(read.query.servers.findFirst()));

layer(World.layer, { buildPerTest: true })("The services on a server", (test) => {
  test.effect("are counted by their product, with what they bring in within a month", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* onlyServer;
      assert.deepStrictEqual((yield* inquiry(ServerServices.byProduct(serverId))).products, []);
      const { id: customerId } = yield* World.addCustomer();
      const web = yield* World.addProduct({ prices: { monthly: 1000, annually: 9600 } });
      yield* World.running(customerId, web);
      yield* World.running(customerId, web, {}, "annually");
      yield* World.order(customerId, { products: [World.cartProduct(web)] });

      const { income, products } = yield* inquiry(ServerServices.byProduct(serverId));
      assert.lengthOf(products, 1);
      // What is ordered has no server before it is set up. A year counts by its twelfth.
      World.isWith(products[0], { id: web, running: 2, suspended: 0, pending: 0, income });
      assert.strictEqual(income.amount, 1800);
    }),
  );

  test.effect("tell which of them are nearest to the limit of their storage", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      const web = yield* World.addProduct({ prices: { monthly: 1000 } });
      const [small, large, free] = yield* Effect.all([
        World.running(customerId, web),
        World.running(customerId, web),
        World.running(customerId, web),
      ]);
      const readAt = yield* DateTime.now;
      const took = (serviceId: ServiceId, amount: number, quota: number | null, day = World.begin) => ({
        serviceId,
        metric: "disk" as const,
        day,
        amount,
        quota,
        readAt,
      });
      yield* operation(
        Writer.use((writer) =>
          writer
            .insert(usageDays)
            .values([
              took(small.id, 10, 100, CalendarDate.addDays(World.begin, -1)),
              took(small.id, 90, 100),
              took(large.id, 500, 1000),
              took(free.id, 5000, null),
            ]),
        ),
      );
      const found = yield* inquiry(ServerServices.fullest(serverId));
      assert.deepStrictEqual(
        Array.map(found, ({ id, limit, used }) => [id, used, limit]),
        [
          [small.id, 90, 100],
          [large.id, 500, 1000],
          [free.id, 5000, null],
        ],
      );
    }),
  );
});
