/** How long a session lasts whose pages stay open. They go on asking, whether or not anybody is there. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Redacted, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest } from "effect/http";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import { customerCookie, idleHeader, staffCookie } from "#domain/api/Access";
import { Changes } from "#server/database/Changes";
import * as Answers from "#server/http/Answers";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.mergeAll(
  Backend.layer,
  Changes.layer,
  Layer.succeed(Assets, { vite: null, build: null, tags: () => "" }),
).pipe(Layer.provideMerge(HttpServer.layerServices), Layer.provideMerge(World.layer));

const sides = {
  customer: { cookie: customerCookie, path: "/api/sign-in/requests" },
  staff: { cookie: staffCookie, path: "/api/staff/notices" },
} as const;

type Sent = Readonly<Record<string, string>>;
const idle = (seconds: number | string): Sent => ({ [idleHeader]: `${seconds}` });

/** Signs somebody in, and answers with what their browser gets for what it sends. */
const begin = Effect.fnUntraced(function* (realm: Realm, name = "Grace") {
  const person =
    realm === "staff"
      ? ({ _tag: "Admin", id: yield* addAdmin(name) } as const)
      : yield* World.ownerOf((yield* World.addCustomer()).id);
  const token = yield* operation(Sessions.begin(person, ["password"]));
  const answer = yield* HttpRouter.toHttpEffect(Answers.layer);
  const { cookie, path } = sides[realm];
  return (headers: Sent) => {
    const request = new Request(`https://my.example.com${path}`, {
      headers: { ...headers, cookie: `${cookie.key}=${Redacted.value(token)}` },
    });
    return Effect.map(
      Effect.provideService(answer, HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
      ({ status }) => status === 200,
    );
  };
});

const pass = (minutes: number) => TestClock.adjust(`${minutes} minutes`);

layer(services, { buildPerTest: true })("A session whose page stays open", (test) => {
  /** Sessions of both sides end after an hour without being used. */
  const rules = World.setRules({ staffIdleMinutes: 60, customerIdleHours: 1 });

  test.effect("ends while nobody is there, though the page goes on asking", () =>
    Effect.gen(function* () {
      yield* rules;
      yield* Effect.forEach(["customer", "staff"] as const, (realm) =>
        Effect.gen(function* () {
          const ask = yield* begin(realm);
          const lasted = yield* Effect.forEach(Array.range(1, 7), (times) =>
            Effect.andThen(pass(10), ask(idle(times * 600))),
          );
          assert.deepStrictEqual(lasted, [true, true, true, true, true, false, false], realm);
        }),
      );
    }).pipe(Effect.scoped),
  );

  test.effect("goes on as long as somebody does something there, though they send nothing", () =>
    Effect.gen(function* () {
      yield* rules;
      const ask = yield* begin("staff");
      yield* Effect.forEach(Array.range(1, 12), () => Effect.andThen(pass(10), ask(idle(20))));
      assert.isTrue(yield* ask(idle(20)));
      // Somebody was there half an hour ago, so half an hour is left.
      yield* pass(50);
      assert.isTrue(yield* ask(idle(1800)));
      yield* pass(25);
      assert.isTrue(yield* ask(idle(3300)));
      yield* pass(10);
      assert.isFalse(yield* ask(idle(3900)));
    }).pipe(Effect.scoped),
  );

  test.effect("is used by whoever opens a page or calls by a program, and not by what a page loads", () =>
    Effect.gen(function* () {
      yield* rules;
      yield* Effect.forEach(
        [
          { whose: "Program", headers: {}, isUse: true },
          { whose: "Page", headers: { "sec-fetch-dest": "document" }, isUse: true },
          { whose: "Picture", headers: { "sec-fetch-dest": "image" }, isUse: false },
        ],
        ({ headers, isUse, whose }) =>
          Effect.gen(function* () {
            const ask = yield* begin("staff", whose);
            yield* pass(40);
            assert.isTrue(yield* ask(headers));
            yield* pass(40);
            assert.strictEqual(yield* ask(idle(4800)), isUse, whose);
          }),
      );
    }).pipe(Effect.scoped),
  );

  test.effect("is never moved by what no page says", () =>
    Effect.gen(function* () {
      yield* rules;
      const nonsense = [
        "-3600",
        "",
        " ",
        "soon",
        "0x0",
        "1e3",
        "NaN",
        "Infinity",
        "-0",
        "0.0",
        "0, 0",
        String.repeat(400)("9"),
      ];
      yield* Effect.forEach(nonsense, (value, index) =>
        Effect.gen(function* () {
          const ask = yield* begin("staff", `Grace${index}`);
          yield* pass(40);
          assert.isTrue(yield* ask(idle(value)), value);
          yield* pass(25);
          assert.isFalse(yield* ask(idle(value)), value);
        }),
      );
    }).pipe(Effect.scoped),
  );

  test.effect("goes on for whoever comes back in its last moments", () =>
    Effect.gen(function* () {
      yield* rules;
      yield* Effect.forEach(["customer", "staff"] as const, (realm) =>
        Effect.gen(function* () {
          const ask = yield* begin(realm);
          yield* pass(59);
          assert.isTrue(yield* ask(idle(3540)));
          yield* TestClock.adjust("10 seconds");
          assert.isTrue(yield* ask({ ...idle(0), accept: "application/json" }));
          yield* pass(30);
          assert.isTrue(yield* ask(idle(1800)), realm);
        }),
      );
    }).pipe(Effect.scoped),
  );

  test.effect("lasts no shorter because another window was left long ago", () =>
    Effect.gen(function* () {
      yield* rules;
      const ask = yield* begin("staff");
      yield* pass(40);
      assert.isTrue(yield* ask(idle(0)));
      yield* pass(5);
      assert.isTrue(yield* ask(idle(2700)));
      yield* pass(50);
      assert.isTrue(yield* ask(idle(5700)));
      yield* pass(10);
      assert.isFalse(yield* ask(idle(6300)));
    }).pipe(Effect.scoped),
  );

  test.effect("does not come back once it is over, whoever is there then", () =>
    Effect.gen(function* () {
      yield* rules;
      const ask = yield* begin("staff");
      yield* pass(61);
      assert.isFalse(yield* ask(idle(0)));
      assert.isFalse(yield* ask({}));
      assert.isFalse(yield* ask(idle(3600)));
    }).pipe(Effect.scoped),
  );
});
