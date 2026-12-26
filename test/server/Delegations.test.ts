import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Schema, String } from "effect";
import { Dns, Host } from "effect/net";

import { Amount } from "#domain/Amount";
import { Delegation } from "#domain/Domains";
import { valueOf, ZoneInput, ZoneRecord } from "#domain/Zone";
import * as Delegations from "#server/Delegations";
import * as Management from "#server/Management";
import { NameServers } from "#server/modules/NameServers";

import * as World from "../support/world.ts";

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);
const all = { ttl: 3600 };
const records = [
  record({ _tag: "A", host: "@", ...all, address: "203.0.113.7" }),
  record({ _tag: "A", host: "www", ...all, address: "203.0.113.7" }),
  record({ _tag: "A", host: "shop", ...all, address: "203.0.113.7" }),
  record({ _tag: "MX", host: "@", ...all, target: "mail.example.net", priority: 10 }),
];

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here are names.
const servers = Schema.decodeSync(Delegation)(["ns1.other.example", "ns2.other.example"]);

/** A domain whose records the registrar keeps, while other name servers say something else. */
const held = Effect.gen(function* () {
  yield* World.charge({ records: Amount.make(100) });
  const { domain } = yield* World.holding({ extras: ["records"] });
  yield* Management.setRecords(domain, ZoneInput.make({ records }));
  return domain;
});

const saying = (nameServer: string) =>
  World.Outside.use(({ websites }) =>
    Ref.set(websites, {
      "ns1.other.example": { addresses: Array.filter([nameServer], (address) => address !== ""), shows: null },
      "ns2.other.example": { addresses: [], shows: null },
      "example.com": { addresses: ["203.0.113.7"], shows: null },
      "www.example.com": { addresses: ["203.0.113.8", "203.0.113.9"], shows: null },
      "shop.example.com": { addresses: [], shows: null },
    }),
  );

const foundBy = (lines: Effect.Success<ReturnType<typeof Delegations.compare>>) =>
  Array.map(lines, ({ found }) => (found === null ? null : Array.map(found, valueOf)));

layer(World.layer, { buildPerTest: true })("A domain that shall be led to other name servers", (test) => {
  test.effect("is told what they answer for each of its records", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      yield* saying("198.51.100.53");
      const lines = yield* Delegations.compare(domain, servers);
      assert.deepStrictEqual(
        Array.map(lines, ({ record: asked }) => asked),
        records,
      );
      assert.deepStrictEqual(foundBy(lines), [["203.0.113.7"], ["203.0.113.8", "203.0.113.9"], [], []]);
      yield* saying("");
      assert.deepStrictEqual(foundBy(yield* Delegations.compare(domain, servers)), [null, null, null, null]);
    }),
  );

  test.effect("has the same names, however name servers write them", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      const exchange = Host.domainNameFromStringUnsafe("mail.example.net.");
      const zone = yield* Effect.fromResult(
        Dns.makeStatic({ records: { "example.com": [Dns.makeRecordUnsafe("MX", { exchange, priority: 10 })] } }),
      );
      const lines = yield* Delegations.compare(domain, servers).pipe(
        Effect.updateService(NameServers, (known) => ({ ...known, among: () => Effect.succeedSome(zone) })),
      );
      const [last] = Array.takeRight(lines, 1);
      assert.deepStrictEqual<unknown>(last?.found, [last?.record]);
    }),
  );

  test.effect("is compared only so often, and only for whoever has it", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      const other = yield* World.addCustomer("Grace Hopper");
      const foreign = { customerId: other.id, id: domain.id };
      assert.strictEqual((yield* Effect.flip(Delegations.zoneFile(foreign)))._tag, "NotFound");
      yield* Effect.replicateEffect(Delegations.compare(domain, servers), 20, { discard: true });
      assert.strictEqual((yield* Effect.flip(Delegations.compare(domain, servers)))._tag, "TooMany");
    }),
  );

  test.effect("takes its records along in a file", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      assert.deepStrictEqual(String.split(yield* Delegations.zoneFile(domain), "\n"), [
        "$ORIGIN example.com.",
        "@\t3600\tIN\tA\t203.0.113.7",
        "www\t3600\tIN\tA\t203.0.113.7",
        "shop\t3600\tIN\tA\t203.0.113.7",
        "@\t3600\tIN\tMX\t10 mail.example.net.",
        "",
      ]);
    }),
  );
});
