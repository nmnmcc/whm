import { assert, layer } from "@effect/vitest";
import { Array, Context, DateTime, Effect, Layer, Option, Redacted, Schema, Struct } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import { BlockInput } from "#domain/Blocks";
import { Refused } from "#domain/Errors";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Blocks from "#server/Blocks";
import { Changes } from "#server/database/Changes";
import type { Database } from "#server/database/Database";
import * as Entrance from "#server/Entrance";
import * as Blocking from "#server/http/Blocking";
import * as Keeping from "#server/http/Keeping";
import { inquiry, operation } from "#server/Operation";

import * as World from "../support/world.ts";

const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const install = World.installed({ name: "Root", email: root, password });

const from = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

/** Why someone did not get in, or else that they did. */
const tried = (ip: string, guess: string, realm: Realm = "staff", email = root) =>
  Entrance.signIn(realm, { email, password: Redacted.make(guess) }).pipe(
    from(ip),
    Effect.match({
      onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
      onSuccess: () => "in",
    }),
  );
const failing = (ip: string, times: number, email = root) =>
  Effect.forEach(Array.range(1, times), () => tried(ip, "a wrong password", "staff", email));

const isRight = Redacted.value(password);

const list = Effect.map(inquiry(Blocks.list), Array.map(Struct.pick(["isAutomatic", "reason"])));

const blocked = (values: Partial<typeof BlockInput.Encoded>) =>
  Effect.flatMap(
    Schema.decodeEffect(BlockInput)({ network: "203.0.113.0/24", reason: "", until: null, ...values }),
    (input) => operation(Blocks.add(input)),
  );

layer(World.layer)("Signing in as staff", (test) => {
  test.effect("is not possible for a while from where it has failed too often", () =>
    Effect.gen(function* () {
      yield* install;
      const there = "198.51.100.7";
      assert.deepStrictEqual(yield* failing(there, 3), ["credentials_wrong", "credentials_wrong", "TooMany"]);
      assert.strictEqual(yield* tried(there, isRight), "TooMany");
      assert.deepStrictEqual(yield* list, [{ isAutomatic: true, reason: "" }]);

      assert.strictEqual(yield* tried("198.51.100.8", isRight), "in", "elsewhere nothing has changed");
      assert.strictEqual(yield* tried(there, isRight, "customer"), "credentials_wrong", "customers are not concerned");

      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffVisitorBlocked"), 1);
      yield* TestClock.adjust("15 minutes");
      assert.deepStrictEqual(yield* list, []);
      assert.strictEqual(yield* tried(there, isRight), "in");
    }),
  );

  test.effect("tells nobody whose address is one of staff, as every address counts", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      const nobody = Email.make("nobody@example.com");
      assert.deepStrictEqual(yield* failing("198.51.100.20", 4, nobody), yield* failing("198.51.100.21", 4));
      assert.lengthOf(yield* list, 2);
    }),
  );

  test.effect("is possible again at once when staff take the network off the list", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      yield* failing("198.51.100.30", 3);
      const [entry] = yield* inquiry(Blocks.list);
      yield* Effect.forEach(Array.fromNullishOr(entry), ({ id }) => operation(Blocks.remove(id)));
      assert.strictEqual(yield* tried("198.51.100.30", isRight), "in");
    }),
  );

  test.effect("is counted for a whole network of IPv6, and anew after it has succeeded", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      yield* failing("2001:db8:1:2::1", 2);
      assert.strictEqual(yield* tried("2001:db8:1:2::2", isRight), "in");
      yield* failing("2001:db8:1:2::3", 2);
      assert.deepStrictEqual(yield* list, []);
      yield* failing("2001:db8:1:2::4", 1);
      assert.strictEqual(yield* tried("2001:db8:1:2::5", isRight), "TooMany");
      assert.strictEqual(yield* tried("2001:db8:1:3::1", isRight), "in");
    }),
  );

  test.effect("stays possible from networks that are trusted, and everywhere if the operator wants that", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      yield* World.setRules({ trustedNetworks: ["192.0.2.0/28"] });
      yield* failing("192.0.2.1", 5);
      assert.strictEqual(yield* tried("192.0.2.1", isRight), "in");
      yield* World.setRules({ trustedNetworks: [], blockStaffAfter: null });
      yield* TestClock.adjust("1 hour");
      yield* failing("192.0.2.1", 5);
      assert.strictEqual(yield* tried("192.0.2.1", isRight), "in");
    }),
  );
});

/** Asks a server that keeps what it answers, and answers nothing to who is kept out. */
class Server extends Context.Service<
  Server,
  {
    readonly ask: (
      path: string,
      ip: string,
      language?: string,
    ) => Effect.Effect<{ readonly status: number; readonly text: string }>;
  }
>()("wsctl/test/Server") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database>();
      const routes = HttpRouter.add("GET", "/*", Effect.succeed(HttpServerResponse.jsonUnsafe("Welcome")));
      const answer = yield* HttpRouter.toHttpEffect(
        routes.pipe(Layer.provide(Keeping.layer), Layer.provide(Blocking.layer)),
      );
      return Server.of({
        ask: (path, ip, language = "en") => {
          const asked = new Request(new URL(path, "http://localhost"), { headers: { "accept-language": language } });
          return answer.pipe(
            Effect.provideService(
              HttpServerRequest.HttpServerRequest,
              HttpServerRequest.fromWeb(asked).modify({ remoteAddress: Option.some(ip) }),
            ),
            Effect.provideContext(services),
            Effect.scoped,
            Effect.flatMap((response) =>
              Effect.map(
                Effect.promise(() => HttpServerResponse.toWeb(response).text()),
                (text) => ({ status: response.status, text }),
              ),
            ),
            Effect.orDie,
          );
        },
      });
    }),
  );
}

const ask = (...given: Parameters<Server["Service"]["ask"]>) => Server.use((server) => server.ask(...given));
const statusFor = (ip: string, path = "/") => Effect.map(ask(path, ip), Struct.get("status"));

layer(Server.layer.pipe(Layer.provideMerge(Changes.layer), Layer.provideMerge(World.layer)))(
  "A network that is blocked",
  (test) => {
    test.effect("gets no answer, not even one that is kept for others", () =>
      Effect.gen(function* () {
        assert.strictEqual(yield* statusFor("203.0.113.9"), 200);
        yield* blocked({});
        const page = yield* ask("/", "203.0.113.9", "de-AT");
        assert.strictEqual(page.status, 403);
        assert.include(page.text, "diesem Netz");
        const answer = yield* ask("/api/store", "203.0.113.9", "de-AT");
        assert.strictEqual(answer.status, 403);
        assert.include(answer.text, `"blocked"`);
        assert.include(answer.text, "diesem Netz");
        assert.strictEqual(yield* statusFor("203.0.114.9"), 200);
      }),
    );

    test.effect("is let in when the time is over, when it is taken off the list, and when it is trusted", () =>
      Effect.gen(function* () {
        const until = DateTime.add(yield* DateTime.now, { hours: 1 });
        yield* blocked({ network: "198.51.100.1", until });
        assert.strictEqual(yield* statusFor("198.51.100.1"), 403);
        yield* TestClock.adjust("1 hour");
        assert.strictEqual(yield* statusFor("198.51.100.1"), 200);

        const id = yield* blocked({ network: "198.51.100.2" });
        assert.strictEqual(yield* statusFor("198.51.100.2"), 403);
        yield* operation(Blocks.remove(id));
        assert.strictEqual(yield* statusFor("198.51.100.2"), 200);

        yield* blocked({ network: "2001:db8::/32" });
        assert.strictEqual(yield* statusFor("2001:db8::1"), 403);
        yield* World.setRules({ trustedNetworks: ["2001:db8::/64"] });
        assert.strictEqual(yield* statusFor("2001:db8::1"), 200);
        assert.strictEqual(yield* statusFor("2001:db8:0:1::1"), 403);
      }),
    );

    test.effect("is never the one of whoever blocks it, and is on the list once", () =>
      Effect.gen(function* () {
        const own = yield* Effect.flip(blocked({ network: "192.0.2.0/24" }).pipe(from("192.0.2.77")));
        World.isWith(own, { rule: "block_own_address" });
        yield* blocked({ network: "192.0.2.0/24" });
        const again = yield* Effect.flip(blocked({ network: "192.0.2.0/24" }));
        World.isWith(again, { rule: "blocks_network_taken" });
      }),
    );
  },
);
