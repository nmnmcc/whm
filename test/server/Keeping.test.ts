import { assert, layer } from "@effect/vitest";
import { Array, Context, Deferred, Effect, Fiber, Layer, Number, Option, Ref, String, Struct } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { RateLimiter } from "effect/persistence";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { proofHeader } from "#domain/Captcha";
import { Changes, remembering } from "#server/database/Changes";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Keeping from "#server/http/Keeping";
import { allow } from "#server/Limits";
import { office } from "#server/Operation";

import * as World from "../support/world.ts";

/** Counts the answers that are made. */
class Made extends Context.Service<Made, Ref.Ref<number>>()("wsctl/test/Made") {
  static readonly layer = Layer.effect(this, Ref.make(0));
}

const answered = (text: string) =>
  Made.use((made) => Effect.map(Ref.updateAndGet(made, Number.increment), (count) => `${count}: ${text}`)).pipe(
    Effect.map((body) => HttpServerResponse.jsonUnsafe(body)),
  );

const groups = Database.use(({ read }) =>
  read.select({ name: tables.customerGroups.name }).from(tables.customerGroups).orderBy(tables.customerGroups.name),
).pipe(Effect.map(Array.map(Struct.get("name"))), Effect.map(Array.join(" ")));

const headersSeen = Effect.map(HttpServerRequest.HttpServerRequest, ({ headers }) =>
  Array.join(
    Array.map(["cookie", "authorization", proofHeader, "x-other"], (name) => headers[name] ?? ""),
    " ",
  ),
);

const routes = HttpRouter.addAll([
  HttpRouter.route("GET", "/groups", Effect.flatMap(groups, answered)),
  HttpRouter.route(
    "GET",
    "/company",
    Effect.flatMap(office, ({ settings }) => answered(settings.companyName)),
  ),
  HttpRouter.route("GET", "/headers", Effect.flatMap(headersSeen, answered)),
  HttpRouter.route("GET", "/limited", Effect.andThen(allow(["test"], { limit: 100, window: "1 hour" }), answered(""))),
  HttpRouter.route("GET", "/cookie", Effect.map(answered(""), HttpServerResponse.setCookieUnsafe("a", "b"))),
  HttpRouter.route(
    "GET",
    "/unnoted",
    Effect.andThen(
      SqlClient.SqlClient.use((client) => client`SELECT count(*) FROM made_later`),
      answered(""),
    ),
  ),
]);

/** Asks one server, which keeps what it answers. */
class Server extends Context.Service<
  Server,
  { readonly ask: (path: string, headers?: Readonly<Record<string, string>>, ip?: string) => Effect.Effect<string> }
>()("wsctl/test/Server") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database | Made | RateLimiter.RateLimiter | SqlClient.SqlClient>();
      const answer = yield* HttpRouter.toHttpEffect(routes.pipe(Layer.provide(Keeping.layer)));
      return Server.of({
        ask: (path, headers = {}, ip = "192.0.2.1") => {
          const request = HttpServerRequest.fromWeb(new Request(new URL(path, "http://localhost"), { headers })).modify(
            {
              remoteAddress: Option.some(ip),
            },
          );
          return answer.pipe(
            Effect.provideService(HttpServerRequest.HttpServerRequest, request),
            Effect.provideContext(services),
            Effect.scoped,
            Effect.flatMap((response) => Effect.promise(() => HttpServerResponse.toWeb(response).text())),
            Effect.orDie,
          );
        },
      });
    }),
  );
}

const services = Server.layer.pipe(
  Layer.provide(Made.layer),
  Layer.provideMerge(Changes.layer),
  Layer.provideMerge(World.layer),
);

const ask = (...given: Parameters<Server["Service"]["ask"]>) => Server.use((server) => server.ask(...given));

const addGroup = (name: string) =>
  SqlClient.SqlClient.use((client) => client`INSERT INTO customer_groups (name, discount) VALUES (${name}, 0)`);

layer(services)("An answer", (test) => {
  test.effect("is given again until something changes that it was made from, whoever changes it", () =>
    Effect.gen(function* () {
      const company = yield* ask("/company");
      const before = yield* ask("/groups");
      assert.strictEqual(yield* ask("/groups"), before);
      yield* addGroup("Friends");
      const after = yield* ask("/groups");
      assert.include(after, "Friends");
      assert.strictEqual(yield* ask("/groups"), after);
      assert.strictEqual(yield* ask("/company"), company);
      yield* World.setRules({ companyName: "Elsewhere" });
      assert.include(yield* ask("/company"), "Elsewhere");
    }),
  );

  test.effect("shows what was begun before it and finished after", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const isWritten = yield* Deferred.make<void>();
      const mayEnd = yield* Deferred.make<void>();
      const early = yield* addGroup("Early").pipe(
        Effect.andThen(Deferred.succeed(isWritten, undefined)),
        Effect.andThen(Deferred.await(mayEnd)),
        client.withTransaction,
        Effect.forkChild,
      );
      yield* Deferred.await(isWritten);
      yield* addGroup("Late");
      const between = yield* ask("/groups");
      assert.include(between, "Late");
      assert.notInclude(between, "Early");
      assert.strictEqual(yield* ask("/groups"), between);
      yield* Deferred.succeed(mayEnd, undefined);
      yield* Fiber.join(early);
      assert.include(yield* ask("/groups"), "Early");
    }),
  );

  test.effect("is not given again after a minute, as time passes", () =>
    Effect.gen(function* () {
      const before = yield* ask("/company");
      yield* TestClock.adjust("59 seconds");
      assert.strictEqual(yield* ask("/company"), before);
      yield* TestClock.adjust("1 second");
      assert.notStrictEqual(yield* ask("/company"), before);
    }),
  );

  test.effect("goes when there is no room, for which what it is kept under counts as well", () =>
    Effect.gen(function* () {
      const before = yield* ask("/company");
      const long = String.repeat(15_000)("x");
      yield* Effect.forEach(Array.range(1, 2000), (index) => ask("/company", { cookie: `${index}=${long}` }), {
        discard: true,
      });
      assert.strictEqual(yield* ask("/company"), before);
      yield* Effect.forEach(Array.range(2001, 2400), (index) => ask("/company", { cookie: `${index}=${long}` }), {
        discard: true,
      });
      assert.notStrictEqual(yield* ask("/company"), before);
    }),
  );

  test.effect("depends on nothing of the request but what it is kept under", () =>
    Effect.gen(function* () {
      assert.include(yield* ask("/headers", { [proofHeader]: "solved" }), "solved");
      const own = yield* ask("/headers", { cookie: "a=1", "x-other": "secret" });
      assert.include(own, "a=1");
      assert.notInclude(own, "secret");
      assert.strictEqual(yield* ask("/headers", { cookie: "a=1", "x-other": "another" }, "192.0.2.2"), own);
      assert.include(yield* ask("/headers", { cookie: "a=2" }), "a=2");
    }),
  );

  test.effect("to a key is for one address, as keys may be tied to networks", () =>
    Effect.gen(function* () {
      const headers = { authorization: "Bearer key" };
      const here = yield* ask("/headers", headers);
      assert.strictEqual(yield* ask("/headers", headers), here);
      assert.notStrictEqual(yield* ask("/headers", headers, "192.0.2.2"), here);
    }),
  );

  test.effect("is made each time if it does more, sets a cookie, or reads what nobody watches", () =>
    Effect.gen(function* () {
      yield* SqlClient.SqlClient.use((client) => client`CREATE TABLE made_later (id int)`);
      yield* Effect.forEach(["/limited", "/cookie", "/unnoted"], (path) =>
        Effect.gen(function* () {
          assert.notStrictEqual(yield* ask(path), yield* ask(path), path);
        }),
      );
    }),
  );
});

layer(services)("What an answer remembers", (test) => {
  test.effect("is read once for all who want it at the same time, and again after it has changed", () =>
    Effect.gen(function* () {
      const changes = yield* Changes;
      const reads = yield* Ref.make(0);
      const remembered = remembering<string>();
      const read = remembered("groups", Effect.tap(Effect.orDie(groups), Ref.update(reads, Number.increment)));
      const answer = Effect.flatMap(changes.now, (since) =>
        changes.witnessed(since, Effect.all([read, read, read], { concurrency: "unbounded" })),
      );
      yield* answer;
      const [, evidence] = yield* answer;
      assert.strictEqual(yield* Ref.get(reads), 1);
      assert.deepStrictEqual(Option.map(evidence, Struct.get("relations")), Option.some(["customer_groups"]));
      yield* addGroup("Partners");
      const [[found]] = yield* answer;
      assert.include(found, "Partners");
      assert.strictEqual(yield* Ref.get(reads), 2);
    }),
  );

  test.effect("ends when a table of a plugin changes, as when one of wsctl does", () =>
    Effect.gen(function* () {
      const changes = yield* Changes;
      const client = yield* SqlClient.SqlClient;
      const read = remembering<ReadonlyArray<unknown>>()(
        "trades",
        Effect.orDie(client`SELECT number FROM alipay.trades`),
      );
      const answer = Effect.flatMap(changes.now, (since) => changes.witnessed(since, read));
      const [before, evidence] = yield* answer;
      assert.deepStrictEqual(before, []);
      assert.deepStrictEqual(Option.map(evidence, Struct.get("relations")), Option.some(["alipay.trades"]));
      yield* client`INSERT INTO alipay.trades VALUES ('20261221000001', uuidv7(), '9.90', now())`;
      yield* changes.now;
      assert.isFalse(Option.exists(evidence, changes.holds));
      const [after] = yield* answer;
      assert.deepStrictEqual(after, [{ number: "20261221000001" }]);
    }),
  );
});

layer(World.layer)("The database", (test) => {
  test.effect("notes changes of every table, those of plugins too", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const unnoted = yield* client`
        SELECT c.oid::regclass::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'drizzle')
          AND NOT EXISTS (SELECT FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgfoid = 'note_change'::regproc)
        ORDER BY name`;
      // No answer that shows what these say is kept.
      assert.deepStrictEqual(unnoted, [
        { name: "application_days" },
        { name: "attempts" },
        { name: "block_days" },
        { name: "captcha_days" },
        { name: "changes" },
        { name: "digest_entries" },
        { name: "identity_provider_days" },
        { name: "jobs" },
        { name: "jobs_migrations" },
        { name: "kept_calls" },
        { name: "key_days" },
        { name: "mail_account_days" },
        { name: "server_soundings" },
        { name: "tries" },
        { name: "website_days" },
      ]);
    }),
  );
});
