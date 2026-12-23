import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";

import type { CustomerId } from "#domain/Ids";
import { OwnServiceEntry } from "#domain/Services";
import { HostName } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnServices from "#server/OwnServices";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const only = (id: CustomerId) =>
  Effect.gen(function* () {
    const { entries } = yield* inquiry(ofAccount(id)(OwnServices.list({})));
    yield* Schema.decodeEffect(Schema.toType(Schema.Array(OwnServiceEntry)), exact)(entries);
    assert.strictEqual(entries.length, 1);
    return yield* Effect.fromNullishOr(entries[0]);
  });

const validUntil = DateTime.makeUnsafe("2025-04-15T00:00:00Z");

const look = (name: HostName) => ({
  name,
  checkedAt: DateTime.makeUnsafe("2025-01-15T00:00:00Z"),
  addresses: ["192.0.2.10"],
  nameservers: null,
  certificate: { _tag: "Shown", issuer: "An authority", validUntil, problem: null } as const,
  certificateState: "valid" as const,
});

layer(World.layer, { buildPerTest: true })("The services that a customer has", (test) => {
  test.effect("are told with their add-ons, and with what both cost together in each cycle", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const monthly = yield* World.addAddon(product, 300, 0);
      yield* World.running(id, product, {
        products: [{ ...World.cartProduct(product), addons: [{ productId: monthly, quantity: 1 }] }],
      });
      const entry = yield* only(id);
      assert.deepStrictEqual(entry.addons, [{ en: "Backups" }]);
      assert.deepStrictEqual(entry.prices, [{ cycle: "monthly", price: World.dollars(1300) }]);
      World.isWith(entry, { isWebsite: true, cancellation: null });

      yield* World.onAccount(
        id,
        Services.requestCancellation(entry.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      World.isWith(yield* only(id), { cancellation: "end_of_period" });
    }),
  );

  test.effect("say how much space they use, and until when the certificate of their website is valid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      World.isWith(yield* only(id), { space: null, certificate: null });

      const tell = (diskMegabytes: number) =>
        World.onAccount(
          id,
          Services.reportUsage(service.id, {
            diskMegabytes,
            diskLimit: 1000,
            trafficMegabytes: null,
            trafficLimit: null,
          }),
        );
      yield* tell(300);
      yield* World.setDay("2025-01-16");
      yield* tell(400);
      World.isWith((yield* only(id)).space ?? undefined, {
        day: "2025-01-16",
        usedMegabytes: 400,
        limitMegabytes: 1000,
      });

      const lookAt = (name: string) =>
        operation(
          Effect.gen(function* () {
            const writer = yield* Writer;
            const domain = HostName.make(name);
            yield* writer.insert(tables.looks).values(look(domain));
            yield* writer.delete(tables.hostedLooks);
            yield* writer.insert(tables.hostedLooks).values({ serviceId: service.id, domain, leading: "here" });
          }),
        );
      yield* lookAt("example.net");
      World.isWith(yield* only(id), { certificate: null });
      yield* lookAt("example.com");
      assert.deepStrictEqual((yield* only(id)).certificate, { state: "valid", validUntil });
    }),
  );

  test.effect("are websites only where they are hosting", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server" } }));
      World.isWith(yield* only(id), { isWebsite: false });
    }),
  );
});
