import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import type { ProductId, ServiceId } from "#domain/Ids";
import type { ProductInput } from "#domain/Products";
import { ServiceEdit } from "#domain/Services";
import { inquiry, operation } from "#server/Operation";
import * as Products from "#server/Products";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

/** Saves a product as staff do in its form, where everything else stays as it is. */
const save = (id: ProductId, values: Partial<ProductInput>) =>
  Effect.gen(function* () {
    const { id: _id, ...now } = yield* inquiry(Products.view(id));
    yield* operation(Products.edit(id, { ...now, ...values }));
  });

/** Changes the record of a service as staff do in its form, where everything else stays as it is. */
const edit = (id: ServiceId, values: Partial<ServiceEdit>) =>
  Effect.gen(function* () {
    const { first, ...view } = yield* inquiry(Services.staffView(id));
    const now = Struct.pick(view, Struct.keys(Struct.omit(ServiceEdit.fields, ["password", "billing", "firstAmount"])));
    const { customerId } = yield* World.serviceNow(id);
    yield* World.onAccount(customerId, Services.edit(id, { ...now, firstAmount: first.amount, ...values }));
  });

/** A server with another panel, and a product that is set up there. */
const elsewhere = Effect.gen(function* () {
  const { id } = yield* World.runningMachine;
  const { productId, serverId } = yield* World.serviceNow(id);
  assert(productId !== null && serverId !== null);
  const { delivery } = yield* inquiry(Products.view(productId));
  return { delivery, productId, serverId };
});

const targetsOf = (id: ProductId) =>
  Effect.map(inquiry(Products.view(id)), ({ upgrades }) => Array.map(upgrades, Struct.get("id")));

/** Products that customers can change to. */
const to = (...ids: ReadonlyArray<ProductId>) => Array.map(ids, (id) => ({ id, by: "customer" }) as const);

layer(World.layer, { buildPerTest: true })("A product that customers can switch to", (test) => {
  test.effect("is set up in the same way, by the same panel", () =>
    Effect.gen(function* () {
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const big = yield* World.addProduct({ prices: { monthly: 4000 } });
      const { productId: other } = yield* elsewhere;
      const manual = yield* World.addProduct({ prices: { monthly: 4000 }, values: { module: null } });
      yield* save(small, { upgrades: to(big) });
      assert.deepStrictEqual(yield* targetsOf(small), [big]);
      yield* refusal(save(small, { upgrades: to(big, other) }), "product_upgrades_panel");
      yield* refusal(save(small, { upgrades: to(manual) }), "product_upgrades_panel");
      yield* refusal(save(manual, { upgrades: to(big) }), "product_upgrades_panel");
      assert.deepStrictEqual(yield* targetsOf(small), [big]);
    }),
  );

  test.effect("does not give up what sets something at an account for what sets nothing", () =>
    Effect.gen(function* () {
      const hosting = yield* World.addProduct({ prices: { monthly: 1000 } });
      const feature = { key: "backups", value: "yes" };
      const some = yield* World.addAddon(hosting, 100, 0, "monthly", { feature });
      const more = yield* World.addAddon(hosting, 200, 0, "monthly", { feature: { ...feature, value: "more" } });
      const nothing = yield* World.addAddon(hosting, 300, 0);
      yield* save(some, { upgrades: to(more) });
      yield* refusal(save(some, { upgrades: to(nothing) }), "product_upgrades_panel");
    }),
  );

  test.effect("is none any more once it is set up in another way", () =>
    Effect.gen(function* () {
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const big = yield* World.addProduct({ prices: { monthly: 4000 } });
      yield* World.makeExchangeable(small, big);
      yield* save(big, { taxable: false });
      assert.deepStrictEqual(yield* targetsOf(small), [big]);
      yield* save(big, { delivery: { _tag: "Staff" }, upgrades: [] });
      assert.deepStrictEqual([yield* targetsOf(small), yield* targetsOf(big)], [[], []]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A service at a server", (test) => {
  test.effect("has a product of the panel of that server, so that its account can always be deleted", () =>
    Effect.gen(function* () {
      const { delivery, productId, serverId } = yield* elsewhere;
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.running(customerId, plan);
      yield* refusal(edit(id, { item: { _tag: "Product", productId } }), "services_panel");
      yield* refusal(edit(id, { serverId }), "services_panel");
      yield* refusal(save(plan, { delivery }), "services_panel");
      // Both at once is what staff enter who have moved it.
      yield* edit(id, { item: { _tag: "Product", productId }, serverId });
      yield* save(plan, { delivery });
      yield* Provisioning.terminate({ customerId, id }, "asked");
      World.isWith(yield* World.serviceNow(id), { status: "terminated" });
    }),
  );

  test.effect("can get what its customer has begun to pay, whatever staff change meanwhile", () =>
    Effect.gen(function* () {
      const { delivery, serverId } = yield* elsewhere;
      const { id: customerId } = yield* World.addCustomer();
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const big = yield* World.addProduct({ prices: { monthly: 4000 } });
      yield* World.makeExchangeable(small, big);
      const { id } = yield* World.running(customerId, small);
      const change = { productId: big, cycle: "monthly", quantity: 1, choices: [] } as const;
      const invoice = yield* World.onAccount(customerId, Upgrades.order(id, change));
      assert(invoice !== undefined);
      yield* refusal(save(big, { delivery }), "services_panel");
      const custom = { name: { en: "Moved" }, taxable: true };
      yield* refusal(edit(id, { item: { _tag: "Custom", custom }, serverId }), "services_panel");
      yield* World.pay(invoice, "change");
      World.isWith(yield* World.serviceNow(id), { productId: big });
      assert.strictEqual(
        yield* World.work.pipe(
          Effect.andThen(World.failures),
          Effect.map((all) => all.length),
        ),
        0,
      );
    }),
  );
});
