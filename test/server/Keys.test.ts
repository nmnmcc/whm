/** The keys with which programs act for administrators. */
import * as zlib from "node:zlib";

import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Function, Iterable, Layer, pipe, Redacted, Schema, String } from "effect";
import { HttpServer } from "effect/http";
import { HttpApi } from "effect/http-api";
import { TestClock } from "effect/testing";

import { customerCookie, StaffAccess } from "#domain/api/Access";
import { StaffSide } from "#domain/api/StaffSide";
import { Forbidden, Unauthorized } from "#domain/Errors";
import { looking } from "#domain/Permission";
import { type ApiKeyInput, ApiKeySecret } from "#domain/Staff";
import { Backend } from "#server/http/Backend";
import { exampleOf } from "#server/http/Examples";
import { inquiry, operation } from "#server/Operation";
import * as Tokens from "#server/security/Tokens";
import * as Staff from "#server/Staff";

import { send, type Sent } from "../support/calls.ts";
import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));

const make = Effect.fnUntraced(function* (input: Partial<ApiKeyInput> = {}) {
  const adminId = yield* addAdmin("Ada");
  return yield* operation(
    Staff.addKey(adminId, { description: "Shop", permissions: ["all"], networks: [], days: null, ...input }),
  );
});

const listed = inquiry(Staff.keyList());

const show = (key: string, path = "/api/staff/self", sent: Sent = {}) =>
  send(path, { ...sent, isProgram: true, headers: { ...sent.headers, authorization: `Bearer ${key}` } });

const bodyOf = <A, I>(answer: Response, schema: Schema.Codec<A, I>) =>
  Effect.flatMap(
    Effect.promise(() => answer.json()),
    Schema.decodeUnknownEffect(schema),
  );

/** What a program is told whose key does not work. */
const refusal = Effect.fnUntraced(function* (key: string) {
  const answer = yield* show(key);
  assert.strictEqual(answer.status, 401);
  return (yield* bodyOf(answer, Unauthorized)).why;
});

const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** The checksum of a key, as somebody else reads it who has nothing but the key and its description. */
const checksumOf = (key: string): number =>
  Array.reduce(String.takeRight(6)(key), 0, (sum, digit) => sum * 62 + Array.fromIterable(digits).indexOf(digit));

layer(services, { buildPerTest: true })("The key of a program", (test) => {
  test.effect("is known for one without asking anybody", () =>
    Effect.gen(function* () {
      for (const { token } of yield* Effect.forEach(Array.range(1, 50), () => Tokens.makeKey)) {
        const key = Redacted.value(token);
        assert.match(key, /^wsctl_[A-Za-z0-9_-]{43}[A-Za-z0-9]{6}$/);
        assert.strictEqual(checksumOf(key), zlib.crc32(String.slice(6, 49)(key)));
        assert.isTrue(Tokens.isWholeKey(token));
      }
      // Whoever finds the one of the reference somewhere has found nothing.
      const example = yield* pipe(
        Effect.fromOption(exampleOf(ApiKeySecret)),
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.toCodecJson(ApiKeySecret))),
      );
      assert.isFalse(Tokens.isWholeKey(example.key));
    }),
  );

  test.effect("says what is wrong with it", () =>
    Effect.gen(function* () {
      const key = Redacted.value((yield* make({ days: 90 })).key);
      assert.strictEqual((yield* show(key)).status, 200);

      // One letter is another one, the last one was not copied, or it is the key of something else.
      const other = String.endsWith("A")(key) ? "B" : "A";
      for (const wrong of [`${String.slice(0, -1)(key)}${other}`, String.slice(0, -1)(key), "sk_live_4242424242"]) {
        assert.strictEqual(yield* refusal(wrong), "malformed");
      }
      assert.strictEqual(yield* refusal(Redacted.value((yield* Tokens.makeKey).token)), "unknown");
      assert.strictEqual(yield* refusal(""), "unknown");

      yield* TestClock.adjust("89 days");
      assert.strictEqual((yield* show(key)).status, 200);
      yield* TestClock.adjust("1 day");
      assert.strictEqual(yield* refusal(key), "expired");
    }),
  );

  test.effect("changes nothing if it may only look", () =>
    Effect.gen(function* () {
      const key = Redacted.value((yield* make({ permissions: looking })).key);
      const calls = Array.empty<{ readonly method: string; readonly path: string }>();
      HttpApi.reflect(StaffSide, {
        onGroup: Function.constVoid,
        onEndpoint: ({ endpoint: { method, middlewares, path } }) => {
          if (Iterable.some(middlewares, ({ key: name }) => name === StaffAccess.key)) calls.push({ method, path });
        },
      });
      const id = "01948a3e-0000-7000-8000-000000000000";
      const getsThrough = yield* Effect.filter(
        Array.filter(calls, ({ method }) => method !== "GET"),
        ({ method, path }) =>
          Effect.map(show(key, String.replaceAll(/:[a-zA-Z]+/g, id)(path), { method }), ({ status }) => status !== 403),
      );
      assert.isNotEmpty(calls);
      assert.deepStrictEqual(getsThrough, []);

      for (const path of ["/api/staff/self", "/api/staff/customers", "/api/staff/balances", "/api/staff/health"]) {
        assert.strictEqual((yield* show(key, path)).status, 200, path);
      }
      const why = Effect.fnUntraced(function* (path: string, method: string) {
        const { needs, why: obstacle } = yield* bodyOf(yield* show(key, path, { method }), Forbidden);
        return [obstacle, ...needs];
      });
      // Where a permission would help, it is named. What everybody may do for themselves needs none.
      assert.deepStrictEqual(yield* why("/api/staff/products", "POST"), ["permission", "catalog.change"]);
      assert.deepStrictEqual(yield* why("/api/staff/todos", "POST"), ["read_only"]);
    }),
  );

  test.effect("learns nothing of customers by trying the words of a mail, unless it may see them", () =>
    Effect.gen(function* () {
      const key = Redacted.value((yield* make({ permissions: ["billing"] })).key);
      const path = "/api/staff/mail-attempts/known?purpose=InvoiceCreated&language=en";
      assert.strictEqual((yield* show(key, path)).status, 200);
      const specimen = "01948a3e-0000-7000-8000-000000000000";
      const { needs } = yield* bodyOf(yield* show(key, `${path}&specimen=${specimen}`), Forbidden);
      assert.deepStrictEqual([...needs], ["customers"]);
      const body = { purpose: "InvoiceCreated", language: "en", draft: { subject: "Hi", body: "Hi" }, specimen };
      for (const attempt of ["preview", "test"]) {
        const answer = yield* show(key, `/api/staff/mail-attempts/${attempt}`, { method: "POST", body });
        assert.strictEqual(answer.status, 403, attempt);
      }
    }),
  );

  test.effect("takes along what was begun with it when it ends", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const key = Redacted.value((yield* make({ permissions: ["customers.act"], days: 30 })).key);
      yield* TestClock.adjust("719 hours");
      const body = { as: null, mayChange: false, minutes: 480, reason: "" };
      const begun = yield* show(key, `/api/staff/customers/${id}/session`, { method: "POST", body });
      const cookie = pipe(
        begun.headers.getSetCookie(),
        Array.filter(String.startsWith(customerCookie.key)),
        Array.join("; "),
      );
      const status = Effect.map(send("/api/account", { headers: { cookie } }), (answer) => answer.status);
      assert.strictEqual(yield* status, 200);
      yield* TestClock.adjust("2 hours");
      assert.strictEqual(yield* status, 401);
    }),
  );

  test.effect("is listed with its end, and never with what is secret", () =>
    Effect.gen(function* () {
      const { id, key } = yield* make({ days: 365 });
      const [view] = yield* listed;
      World.isWith(view, {
        id,
        ending: String.takeRight(4)(Redacted.value(key)),
        expiresAt: DateTime.add(yield* DateTime.now, { days: 365 }),
        isReplaced: false,
        lastUse: null,
      });
      assert.notProperty(view, "digest");
      assert.strictEqual(view?.days.length, 14);
    }),
  );

  test.effect("gives way to another with the same rights, and works on for some days", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const input = { description: "Shop", networks: [] } as const;
      const before = yield* operation(Staff.addKey(ada, { ...input, permissions: ["catalog"], days: 90 }));
      yield* TestClock.adjust("10 days");
      const after = yield* operation(Staff.replaceKey(ada, before.id, { days: 7 }));
      const now = yield* DateTime.now;

      const [old, fresh] = yield* listed;
      World.isWith(old, { id: before.id, isReplaced: true, expiresAt: DateTime.add(now, { days: 7 }) });
      World.isWith(fresh, { id: after.id, isReplaced: false, expiresAt: DateTime.add(now, { days: 90 }) });
      assert.deepStrictEqual(fresh?.permissions, ["catalog"]);
      for (const { key } of [before, after]) assert.strictEqual((yield* show(Redacted.value(key))).status, 200);

      // It has a successor already, and nobody replaces the key of somebody else.
      const other = yield* addAdmin("Edith");
      const again = operation(Staff.replaceKey(ada, before.id, { days: 7 }));
      const stolen = operation(Staff.replaceKey(other, after.id, { days: 7 }));
      for (const refused of [again, stolen]) {
        assert.strictEqual((yield* Effect.flip(refused))._tag, "NotFound");
      }

      yield* TestClock.adjust("7 days");
      assert.strictEqual(yield* refusal(Redacted.value(before.key)), "expired");
      assert.strictEqual((yield* show(Redacted.value(after.key))).status, 200);

      // One that ends sooner anyway does not last any longer for that.
      yield* TestClock.adjust("80 days");
      yield* operation(Staff.replaceKey(ada, after.id, { days: 30 }));
      const ending = Array.findFirst(yield* listed, ({ id }) => id === after.id);
      World.isWith(yield* Effect.fromOption(ending), { expiresAt: DateTime.add(now, { days: 90 }) });
    }),
  );

  test.effect("ends at once if it is replaced because somebody else has it", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const input = { description: "Shop", permissions: ["all"], networks: [], days: null } as const;
      const { id, key } = yield* operation(Staff.addKey(ada, input));
      const after = yield* operation(Staff.replaceKey(ada, id, { days: 0 }));
      assert.strictEqual(yield* refusal(Redacted.value(key)), "expired");
      const [, fresh] = yield* listed;
      World.isWith(fresh, { id: after.id, expiresAt: null });
    }),
  );

  test.effect("is told of a week before it ends, once, unless it was replaced", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const input = { permissions: ["all"], networks: [], days: 30 } as const;
      yield* operation(Staff.addKey(ada, { ...input, description: "Shop" }));
      const { id } = yield* operation(Staff.addKey(ada, { ...input, description: "Accounting" }));
      const told = Staff.tellOfKeys.pipe(Effect.andThen(World.work), Effect.andThen(World.mailsOf("StaffKeyEnding")));
      yield* TestClock.adjust("22 days");
      assert.strictEqual(yield* told, 0);
      yield* operation(Staff.replaceKey(ada, id, { days: 7 }));
      yield* TestClock.adjust("1 day");
      assert.strictEqual(yield* told, 1);
      assert.strictEqual(yield* told, 1);
    }),
  );
});
