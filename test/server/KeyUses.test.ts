/** What is known of the calls that programs make with a key. */
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Layer, Option, Redacted } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { Changes } from "#server/database/Changes";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Counting from "#server/http/Counting";
import * as Keeping from "#server/http/Keeping";
import { KeyUses } from "#server/KeyUses";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";

import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const api = HttpRouter.use((router) => Effect.flatMap(Backend, ({ answer }) => router.add("*", "/api/*", answer)));

/** Answers from what it has kept, as the server does. */
class Server extends Context.Service<
  Server,
  { readonly ask: (path: string, key: Redacted.Redacted, method?: string) => Effect.Effect<number> }
>()("wsctl/test/KeyUses/Server") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database>();
      const answer = yield* HttpRouter.toHttpEffect(
        api.pipe(Layer.provide(Keeping.layer), Layer.provide(Counting.layer)),
      );
      return Server.of({
        ask: (path, key, method = "GET") => {
          const headers = { authorization: `Bearer ${Redacted.value(key)}` };
          const request = HttpServerRequest.fromWeb(
            new Request(new URL(path, "http://localhost"), { headers, method }),
          );
          return answer.pipe(
            Effect.provideService(
              HttpServerRequest.HttpServerRequest,
              request.modify({ remoteAddress: Option.some("192.0.2.10") }),
            ),
            Effect.provideContext(services),
            Effect.scoped,
            Effect.map((response) => HttpServerResponse.toWeb(response).status),
            Effect.orDie,
          );
        },
      });
    }),
  );
}

const services = Server.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(Backend.layer, Changes.layer, KeyUses.layer)),
  Layer.provide(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

const ask = (...given: Parameters<Server["Service"]["ask"]>) => Server.use((server) => server.ask(...given));
const listed = KeyUses.use(({ write }) => Effect.andThen(write, inquiry(Staff.keyList())));

layer(services, { buildPerTest: true })("The calls of a program", (test) => {
  test.effect("are counted, whether their answers are made or kept, and the last of them is known", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const input = { description: "Shop", permissions: ["catalog"], networks: [], days: null } as const;
      const { key } = yield* operation(Staff.addKey(ada, input));
      const [before] = yield* listed;
      assert.isNull(before?.lastUse);

      for (const _ of Array.range(1, 3)) assert.strictEqual(yield* ask("/api/staff/products", key), 200);
      assert.strictEqual(yield* ask("/api/staff/customers", key), 403);
      const [first] = yield* listed;
      World.isWith(first?.lastUse ?? undefined, { from: "192.0.2.10", status: 403 });
      World.isWith(first?.days.at(-1), { calls: 4, refused: 1 });

      // They add up over the day, and stand apart by days.
      assert.strictEqual(yield* ask("/api/staff/products", key), 200);
      const [second] = yield* listed;
      World.isWith(second?.days.at(-1), { calls: 5, refused: 1 });
      yield* TestClock.adjust("1 day");
      assert.strictEqual(yield* ask("/api/staff/products", key), 200);
      const [third] = yield* listed;
      assert.deepStrictEqual(
        Array.map(Array.takeRight(third?.days ?? [], 3), ({ calls }) => calls),
        [0, 5, 1],
      );
      World.isWith(third?.lastUse ?? undefined, { status: 200 });

      // Nothing is kept of the days before those that are shown.
      yield* TestClock.adjust("20 days");
      assert.strictEqual(yield* ask("/api/staff/products", key), 200);
      yield* listed;
      const { read } = yield* Database;
      assert.strictEqual(yield* read.$count(tables.keyDays), 1);
    }),
  );

  test.effect("are not counted for a key that was removed meanwhile", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const input = { permissions: ["catalog"], networks: [], days: null } as const;
      const gone = yield* operation(Staff.addKey(ada, { ...input, description: "Gone" }));
      const { key } = yield* operation(Staff.addKey(ada, { ...input, description: "Shop" }));
      yield* ask("/api/staff/products", gone.key);
      yield* ask("/api/staff/products", key);
      yield* operation(Staff.removeKey(gone.id));
      const keys = yield* listed;
      assert.deepStrictEqual(
        Array.map(keys, ({ days, description }) => [description, days.at(-1)?.calls]),
        [["Shop", 1]],
      );
    }),
  );
});
