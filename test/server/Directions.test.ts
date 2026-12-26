import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref } from "effect";
import { TestClock } from "effect/testing";

import type { Websites } from "#demo/Internet";
import { HostName } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { directions } from "#server/Directions";
import { operation } from "#server/Operation";
import { Vault } from "#server/security/Vault";

import * as World from "../support/world.ts";

const name = HostName.make("kim.example");
const ours = ["ns1.aoi.example", "ns2.aoi.example"] as const;

const said = (websites: Websites) => World.Outside.use(({ websites: all }) => Ref.set(all, websites));

/** The domain at somebody else, as it is before it moves here. */
const elsewhere = said({
  [name]: { addresses: ["198.51.100.24"], nameservers: ["ns2.other.example", "ns1.other.example"], shows: null },
});

const addServer = (ip: string, nameservers: ReadonlyArray<string>) =>
  operation(
    Effect.gen(function* () {
      const vault = yield* Vault;
      const writer = yield* Writer;
      yield* writer.insert(tables.servers).values({
        name: ip,
        module: "cpanel",
        hostname: HostName.make("web.example.net"),
        groupName: "web",
        username: "root",
        secret: yield* vault.seal("server", Redacted.make("token")),
        ip,
        nameservers: Array.map(nameservers, (one) => HostName.make(one)),
      });
    }),
  );

const addPlan = (values: Partial<typeof tables.products.$inferInsert> = {}) =>
  World.addProduct({ prices: { monthly: 1000 }, values: { serverGroup: "web", ...values } });

layer(World.layer, { buildPerTest: true })("Directions of a domain", (test) => {
  test.effect("says what its records are now, and what they have to be", () =>
    Effect.gen(function* () {
      yield* elsewhere;
      yield* addServer("203.0.113.20", ours);
      const plan = yield* addPlan();
      assert.deepStrictEqual(yield* directions(plan, name), [
        { type: "NS", now: ["ns1.other.example", "ns2.other.example"], target: ours },
        { type: "A", now: ["198.51.100.24"], target: ["203.0.113.20"] },
      ]);
      // A name below a domain has no name servers of its own.
      yield* said({ [name]: { addresses: [], shows: null } });
      assert.deepStrictEqual(yield* directions(plan, name), [{ type: "A", now: [], target: ["203.0.113.20"] }]);
    }),
  );

  test.effect("tells no stranger an address of the network in which wsctl runs", () =>
    Effect.gen(function* () {
      // The resolver of the operator may know names that the internet does not.
      yield* said({ [name]: { addresses: ["10.0.0.5", "127.0.0.1", "198.51.100.24"], shows: null } });
      yield* addServer("203.0.113.20", ours);
      const plan = yield* addPlan();
      assert.deepStrictEqual(yield* directions(plan, name), [
        { type: "A", now: ["198.51.100.24"], target: ["203.0.113.20"] },
      ]);
    }),
  );

  test.effect("says nothing that depends on the server on which the product will be", () =>
    Effect.gen(function* () {
      yield* elsewhere;
      yield* addServer("203.0.113.20", []);
      yield* addServer("203.0.113.21", []);
      const plan = yield* addPlan();
      assert.deepStrictEqual(yield* directions(plan, name), []);
      yield* World.setRules({ nameservers: ours });
      const kinds = Effect.map(
        directions(plan, name),
        Array.map(({ target, type }) => [type, ...target]),
      );
      assert.deepStrictEqual(yield* kinds, [["NS", ...ours]]);
      // Staff see to this one, so nobody knows where it will be.
      const byHand = yield* addPlan({ module: null });
      assert.deepStrictEqual(
        Array.map(yield* directions(byHand, name), ({ type }) => type),
        ["NS"],
      );
    }),
  );

  test.effect("knows no address of an account that gets one of its own", () =>
    Effect.gen(function* () {
      yield* elsewhere;
      yield* addServer("203.0.113.20", ours);
      const plan = yield* addPlan({
        moduleSettings: {
          package: "starter",
          dedicatedIp: true,
          reseller: false,
          resellerAccounts: null,
          resellerDiskGigabytes: null,
          resellerTrafficGigabytes: null,
          oversell: false,
          keepDns: false,
        },
      });
      assert.deepStrictEqual(
        Array.map(yield* directions(plan, name), ({ type }) => type),
        ["NS"],
      );
    }),
  );

  test.effect("is told of what is on sale only, and so often", () =>
    Effect.gen(function* () {
      yield* addServer("203.0.113.20", ours);
      const draft = yield* addPlan({ status: "draft" });
      World.isWith(yield* Effect.flip(directions(draft, name)), { _tag: "NotFound" });
      const plan = yield* addPlan();
      yield* Effect.forEach(Array.range(1, 59), () => directions(plan, name), { discard: true });
      World.isWith(yield* Effect.flip(directions(plan, name)), { _tag: "TooMany", limit: 60, seconds: 60 });
      yield* TestClock.adjust("1 minute");
      assert.isNotEmpty(yield* directions(plan, name));
    }),
  );
});
