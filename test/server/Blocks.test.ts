import { assert, layer } from "@effect/vitest";
import { Array, Context, DateTime, Effect, Layer, Option, Redacted, Schema, Struct } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import type { ActorKind } from "#domain/Actor";
import { type BlockedArea, BlockInput, TriedAddress, TrustedNetworkInput } from "#domain/Blocks";
import { Refused } from "#domain/Errors";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Blocks from "#server/Blocks";
import { Changes } from "#server/database/Changes";
import { Database } from "#server/database/Database";
import * as Entrance from "#server/Entrance";
import * as Blocking from "#server/http/Blocking";
import * as Keeping from "#server/http/Keeping";
import { inquiry, known, operation } from "#server/Operation";
import { Tallies } from "#server/Tallies";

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

/** A network to which something is closed. If nothing is named, that is everything. */
const networkFrom = ({
  areas = ["everything"],
  network = "203.0.113.0/24",
  until = null,
}: {
  readonly areas?: ReadonlyArray<BlockedArea>;
  readonly network?: string;
  readonly until?: DateTime.Utc | null;
}) => Schema.decodeEffect(BlockInput)({ subject: { _tag: "Network", at: network, areas }, reason: "", until });

const blocked = (values: Parameters<typeof networkFrom>[0]) =>
  Effect.flatMap(networkFrom(values), (input) => operation(Blocks.add(input)));

const trusted = (network: string) =>
  Effect.flatMap(Schema.decodeEffect(TrustedNetworkInput)({ network, name: "Office" }), (input) =>
    operation(Blocks.trust(input)),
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
      const office = yield* trusted("192.0.2.0/28");
      yield* failing("192.0.2.1", 5);
      assert.strictEqual(yield* tried("192.0.2.1", isRight), "in");
      yield* operation(Blocks.distrust(office));
      yield* World.setRules({ blockStaffAfter: null });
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
      const services = yield* Effect.context<Database | Tallies>();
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
        yield* trusted("2001:db8::/64");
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

/** What came of something that visitors do: the rule that refused it, or else that it was done. */
const outcome = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : "failed"),
    onSuccess: () => "done",
  });

const ada = Email.make("ada@example.com");

/** Somebody new makes an account. */
const joining = (ip: string, email = Email.make("mia@example.com")) =>
  outcome(World.signUp({ email, password }).pipe(from(ip)));

/** The first customer, who signs in with the password of everybody here. */
const customer = Effect.gen(function* () {
  yield* joining("192.0.2.200", ada);
  const { read } = yield* Database;
  const { id, ownerId } = yield* known(read.query.customers.findFirst({ columns: { id: true, ownerId: true } }));
  return { id, owner: yield* Effect.fromNullishOr(ownerId) };
});

const tryAt = (address: string) =>
  Effect.flatMap(Schema.decodeEffect(TriedAddress)(address), (one) => inquiry(Blocks.trial(one)));

/** What is closed to an address, without what it is that closes it. */
const closedTo = (address: string) =>
  Effect.map(tryAt(address), ({ areas }) =>
    Array.flatMap(areas, ({ area, by }) => (by === null ? [] : [`${area}: ${by._tag}`])),
  );

layer(World.layer, { buildPerTest: true })("What is closed to a network", (test) => {
  test.effect("is only what the rule names", () =>
    Effect.gen(function* () {
      yield* install;
      yield* customer;
      const all = (ip: string) => Effect.all([joining(ip), tried(ip, isRight, "customer", ada), tried(ip, isRight)]);
      const blockedThere = "network_blocked";
      yield* blocked({ network: "198.51.100.1", areas: ["accounts"] });
      yield* blocked({ network: "198.51.100.2", areas: ["customers"] });
      yield* blocked({ network: "198.51.100.3", areas: ["staff"] });
      assert.deepStrictEqual(yield* all("198.51.100.1"), [blockedThere, "in", "in"]);
      // Whoever guesses there does not learn whether a password is right.
      assert.strictEqual(yield* tried("198.51.100.2", isRight, "customer", ada), blockedThere);
      assert.strictEqual(yield* tried("198.51.100.2", "a wrong password", "customer", ada), blockedThere);
      assert.strictEqual(yield* tried("198.51.100.2", isRight), "in");
      assert.strictEqual(yield* tried("198.51.100.3", isRight), blockedThere);
      assert.strictEqual(yield* tried("198.51.100.3", isRight, "customer", ada), "in");
    }),
  );

  test.effect("is not ordered from there by a customer, but by staff for them", () =>
    Effect.gen(function* () {
      yield* install;
      const { id, owner } = yield* customer;
      const { read } = yield* Database;
      const { id: adminId } = yield* known(read.query.admins.findFirst({ columns: { id: true } }));
      yield* blocked({ network: "198.51.100.1", areas: ["accounts"] });
      const ip = "198.51.100.1";
      const by = (actor: ActorKind) =>
        outcome(operation(Blocks.admitOrder(id)).pipe(Effect.provideService(Actor, actor)));
      assert.strictEqual(yield* by({ _tag: "User", id: owner, contactId: null, ip }), "network_blocked");
      assert.strictEqual(
        yield* by({ _tag: "Admin", id: adminId, ip, program: null, looksAsId: null, errand: null }),
        "done",
      );
    }),
  );

  test.effect("is told for an address, a network and a mail address, with the rule that closes it", () =>
    Effect.gen(function* () {
      yield* blocked({ network: "198.51.100.0/28", areas: ["accounts", "staff"] });
      yield* blocked({ network: "198.51.100.64/28" });
      yield* World.refuseMailsAt("throwaway.example");
      assert.deepStrictEqual(yield* closedTo("198.51.100.1"), ["accounts: Block", "staff: Block"]);
      assert.lengthOf(yield* closedTo("198.51.100.0/24"), 4);
      assert.deepStrictEqual(yield* closedTo("203.0.113.1"), []);
      assert.deepStrictEqual(yield* closedTo("mia@mail.throwaway.example"), ["accounts: Block"]);
      assert.deepStrictEqual(yield* closedTo("not-throwaway.example"), []);
      yield* trusted("198.51.100.64/27");
      World.isWith(yield* tryAt("198.51.100.65"), { isTrusted: true });
      assert.deepStrictEqual(yield* closedTo("198.51.100.65"), []);
      yield* World.setRules({ staffNetworks: ["192.0.2.0/24"] });
      assert.deepStrictEqual(yield* closedTo("203.0.113.1"), ["staff: Elsewhere"]);
    }),
  );

  test.effect("stands beside what wsctl closed by itself, which becomes a rule of staff when they change it", () =>
    Effect.gen(function* () {
      yield* install;
      const there = "198.51.100.7";
      yield* failing(there, 3);
      yield* blocked({ network: there, areas: ["customers"] });
      const [byStaff, byItself] = yield* inquiry(Blocks.list);
      const both = Array.map([byStaff, byItself], (one) => [
        one?.isAutomatic,
        one?.subject._tag === "Network" ? one.subject.areas : [],
      ]);
      assert.deepStrictEqual(both, [
        [false, ["customers"]],
        [true, ["staff"]],
      ]);
      yield* operation(Effect.forEach(Array.fromNullishOr(byStaff), ({ id }) => Blocks.remove(id)));
      const input = yield* networkFrom({ network: there, areas: ["staff"] });
      yield* operation(Effect.forEach(Array.fromNullishOr(byItself), ({ id }) => Blocks.edit(id, input)));
      assert.deepStrictEqual(yield* list, [{ isAutomatic: false, reason: "" }]);
      assert.strictEqual(yield* tried(there, isRight), "network_blocked");
    }),
  );

  test.effect("counts whom it turned away, and nobody after it is gone", () =>
    Effect.gen(function* () {
      const id = yield* blocked({ network: "198.51.100.1", areas: ["accounts"] });
      const { write } = yield* Tallies;
      yield* Effect.all([joining("198.51.100.1"), joining("198.51.100.1")]);
      const now = yield* DateTime.now;
      yield* write;
      World.isWith((yield* inquiry(Blocks.list))[0], { hits: 2, lastHitAt: now });
      yield* joining("198.51.100.1");
      yield* operation(Blocks.remove(id));
      yield* write;
      const again = yield* blocked({ network: "198.51.100.1", areas: ["accounts"] });
      World.isWith((yield* inquiry(Blocks.list))[0], { id: again, hits: 0, lastHitAt: null });
    }),
  );

  test.effect("names the customers who have signed in from there of late, each once", () =>
    Effect.gen(function* () {
      const { id } = yield* customer;
      yield* tried("198.51.100.9", isRight, "customer", ada);
      yield* TestClock.adjust("20 days");
      yield* tried("198.51.100.10", isRight, "customer", ada);
      yield* tried("203.0.113.1", isRight, "customer", ada);
      const network = (yield* networkFrom({ network: "198.51.100.0/24" })).subject;
      const found = yield* network._tag === "Network"
        ? inquiry(Blocks.signedInFrom(network.at))
        : Effect.die("No network");
      assert.deepStrictEqual(
        Array.map(found, (one) => [one.customer.id, one.ip]),
        [[id, "198.51.100.10"]],
      );
    }),
  );
});
