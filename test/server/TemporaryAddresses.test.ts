import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { operation } from "#server/Operation";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

const zone = HostName.make("tokyo1.example.net");
const under = (name: string) => HostName.make(`${name}.${zone}`);

/** A trial that is had with a temporary address only. */
const trial = World.addProduct({ prices: { monthly: 0 }, values: { temporaryUnder: zone } });

const orderFor = (id: CustomerId, product: ProductId, domain: string | null) =>
  World.order(id, {
    products: [{ ...World.cartProduct(product), domain: domain === null ? null : HostName.make(domain) }],
  });

/** Why each of some names cannot be ordered. */
const refusals = (id: CustomerId, product: ProductId, names: ReadonlyArray<string | null>) =>
  Effect.forEach(names, (name) =>
    Effect.match(orderFor(id, product, name), {
      onFailure: (error) => (error._tag === "Refused" ? error.rule : error._tag),
      onSuccess: () => null,
    }),
  );

const change = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id))));

layer(World.layer, { buildPerTest: true })("A temporary address", (test) => {
  test.effect("is had by one customer, and by somebody else once their service has ended", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada");
      const grace = yield* World.addCustomer("Grace");
      const product = yield* trial;
      const service = yield* World.running(ada.id, product, {
        products: [{ ...World.cartProduct(product), domain: under("camille") }],
      });
      World.isWith(service, { domain: under("camille"), isTemporaryDomain: true });
      assert.deepStrictEqual(yield* refusals(grace.id, product, [under("camille")]), ["services_address_taken"]);
      yield* change(service.id, { status: "terminated" });
      assert.deepStrictEqual(yield* refusals(grace.id, product, [under("camille")]), [null]);
    }),
  );

  test.effect("is one name below that of the operator, which nobody takes for theirs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* trial;
      const wrong = Array.map(["ab", "www", "login", "xn--mnchen-3ya", "one.two"], under);
      assert.deepStrictEqual(
        yield* refusals(id, product, [...wrong, zone, "example.com"]),
        Array.replicate("services_address_taken", 7),
      );
      assert.deepStrictEqual(yield* refusals(id, product, [null]), ["domain_required"]);
    }),
  );

  test.effect("belongs to the product that gives it, whatever else is on sale", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* trial;
      const plain = yield* World.addProduct({ prices: { monthly: 1000 }, values: { requireDomain: true } });
      const both = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { requireDomain: true, temporaryUnder: zone },
      });
      const server = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { requireDomain: true, kind: "server", temporaryUnder: zone },
      });
      const names = [under("camille"), "example.com"];
      assert.deepStrictEqual(yield* refusals(id, plain, names), ["services_address_taken", null]);
      assert.deepStrictEqual(yield* refusals(id, server, names), ["services_address_taken", null]);
      assert.deepStrictEqual(yield* refusals(id, both, names), [null, null]);
    }),
  );

  test.effect("stays with one service whatever staff write", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* trial;
      const [one, other] = yield* Effect.forEach(["camille", "moreau"], (name) =>
        World.running(id, product, { products: [{ ...World.cartProduct(product), domain: under(name) }] }),
      );
      assert.isDefined(one);
      assert.isDefined(other);
      const renamed = (domain: string) =>
        World.onAccount(
          id,
          Effect.flatMap(Services.serviceOf(other.id), (service) =>
            Services.revise(service, { domain: HostName.make(domain) }),
          ),
        );
      World.isWith(yield* Effect.flip(renamed(under("camille"))), { rule: "services_address_taken" });
      yield* renamed("moreau.example");
      World.isWith(yield* World.serviceNow(other.id), { domain: "moreau.example", isTemporaryDomain: false });
    }),
  );
});
