import { assert, layer } from "@effect/vitest";
import { Array, Deferred, Effect, Exit, Fiber, Layer, Redacted, type Schema, Scope, String } from "effect";
import { HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { catalogs } from "#localization/Catalogs";
import * as Daily from "#server/Daily";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import { cookieOf, jsonOf, send } from "../support/calls.ts";
import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));

const lee = {
  name: "Kim Lee",
  company: "",
  email: "kim@example.com",
  address: null,
  phone: null,
  taxId: "",
  language: "en",
  timeZone: null,
  currency: "USD",
  marketing: false,
};

/** Calls as a program of an administrator does, which has a key of the API. */
const program = Effect.gen(function* () {
  const { key } = yield* operation(
    Staff.addKey(yield* addAdmin("Ada"), { description: "Script", permissions: ["all"], networks: [] }),
  );
  return (path: string, idempotencyKey: string, body: Schema.Json, signal: Partial<{ signal: AbortSignal }> = {}) =>
    send(path, {
      ...signal,
      method: "POST",
      isProgram: true,
      headers: { authorization: `Bearer ${Redacted.value(key)}`, "idempotency-key": idempotencyKey },
      body,
    });
});

const told = (answer: Response) =>
  Effect.map(
    Effect.promise(() => answer.text()),
    (text) => ({ status: answer.status, text }),
  );

/** Has time pass for whoever waits for something that takes time in truth, such as an answer of the database. */
const patiently = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.raceFirst(
    effect,
    Effect.forever(Effect.andThen(TestClock.withLive(Effect.sleep("5 millis")), TestClock.adjust("200 millis"))),
  );

const customers = Database.use(({ read }) => read.$count(tables.customers));

layer(services, { buildPerTest: true })("A call with a key of its own", (test) => {
  test.effect("is done once, however often a program asks", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      const add = ask("/api/staff/customers", '"kim-1"', lee);
      const answers = yield* patiently(Effect.all(Array.replicate(add, 4), { concurrency: "unbounded" }));
      const [first, ...others] = yield* Effect.forEach(answers, told);
      assert.strictEqual(first?.status, 200);
      for (const other of others) assert.deepStrictEqual(other, first);
      const replayed = Array.filter(answers, ({ headers }) => headers.get("idempotent-replayed") === "true");
      assert.lengthOf(replayed, 3);
      assert.strictEqual(yield* customers, 1);

      // Later as well, and with another key it is another call.
      assert.deepStrictEqual(yield* Effect.flatMap(add, told), first);
      assert.strictEqual((yield* ask("/api/staff/customers", '"kim-2"', lee)).status, 200);
      assert.strictEqual(yield* customers, 2);
    }),
  );

  test.effect("belongs to what it asked for, and to whoever asked", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      assert.strictEqual((yield* ask("/api/staff/customers", "one", lee)).status, 200);
      for (const [path, body] of [
        ["/api/staff/customers", { ...lee, name: "Sam Lee" }],
        ["/api/staff/customer-groups", lee],
      ] as const) {
        const answer = yield* ask(path, "one", body);
        assert.strictEqual(answer.status, 422);
        assert.deepStrictEqual(yield* jsonOf(answer), { _tag: "Reused", message: catalogs.en.denial.reused });
      }
      const token = yield* operation(Sessions.begin({ _tag: "Admin", id: yield* addAdmin("Grace") }));
      const other = yield* send("/api/staff/customers", {
        method: "POST",
        headers: { cookie: cookieOf("staff", token), "idempotency-key": "one" },
        body: { ...lee, name: "Sam Lee" },
      });
      assert.strictEqual(other.status, 200);
      assert.strictEqual(yield* customers, 2);
    }),
  );

  test.effect("can be made again if it changed nothing", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      const role = { name: "Clerk", permissions: ["customers"] };
      const id = yield* operation(Staff.addRole({ name: "Clerk", permissions: [] }));
      const add = ask("/api/staff/roles", "clerk", role);
      assert.strictEqual((yield* add).status, 409);
      yield* operation(Staff.removeRole(id));
      assert.strictEqual((yield* add).status, 200);
    }),
  );

  test.effect("is done even if whoever asked goes away meanwhile", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      const client = yield* SqlClient.SqlClient;
      const [isTaken, isFree] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      const other = yield* client`LOCK TABLE customers IN EXCLUSIVE MODE`.pipe(
        Effect.andThen(Deferred.succeed(isTaken, undefined)),
        Effect.andThen(Deferred.await(isFree)),
        client.withTransaction,
        Effect.forkChild,
      );
      yield* Deferred.await(isTaken);
      const visit = yield* Scope.make();
      const signal = yield* Scope.provide(Effect.abortSignal, visit);
      const lost = yield* Effect.forkChild(ask("/api/staff/customers", "kim", lee, { signal }));
      yield* client`SELECT FROM pg_locks WHERE NOT granted`.pipe(Effect.repeat({ while: Array.isReadonlyArrayEmpty }));
      yield* Scope.close(visit, Exit.void);
      yield* Deferred.succeed(isFree, undefined);
      yield* Fiber.join(other);
      yield* Fiber.await(lost);

      const answer = yield* patiently(ask("/api/staff/customers", "kim", lee));
      assert.strictEqual(answer.headers.get("idempotent-replayed"), "true");
      assert.strictEqual(answer.status, 200);
      assert.strictEqual(yield* customers, 1);
    }),
  );

  test.effect("says so while there is no answer, and is forgotten after a day", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      const add = ask("/api/staff/customers", "kim", lee);
      yield* add;
      const client = yield* SqlClient.SqlClient;
      yield* client`UPDATE kept_calls SET answer = NULL`;
      const answer = yield* patiently(add);
      assert.strictEqual(answer.status, 409);
      assert.deepStrictEqual(yield* jsonOf(answer), {
        _tag: "Refused",
        rule: "in_progress",
        message: catalogs.en.rule.in_progress,
      });
      yield* client`UPDATE kept_calls SET begun_at = begun_at - interval '25 hours'`;
      yield* Daily.run;
      assert.strictEqual((yield* add).status, 200);
      assert.strictEqual(yield* customers, 2);
    }),
  );

  test.effect("needs somebody whose it is, and a key that can be told", () =>
    Effect.gen(function* () {
      const ask = yield* program;
      for (const key of ["with space", "é", String.repeat(256)("x")]) {
        assert.strictEqual((yield* ask("/api/staff/customers", key, lee)).status, 400, key);
      }
      const stranger = yield* send("/api/registration", {
        method: "POST",
        headers: { "idempotency-key": "one" },
        body: { email: "nobody" },
      });
      assert.strictEqual(stranger.status, 400);
      const { errors } = yield* jsonOf(stranger);
      assert.deepNestedInclude({ errors }, { "errors[0].path": ["headers", "idempotency-key"] });
      assert.strictEqual(yield* customers, 0);
    }),
  );
});
