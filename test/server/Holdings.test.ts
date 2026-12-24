import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Struct } from "effect";

import { Rate } from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as Domains from "#server/Domains";
import * as Holdings from "#server/Holdings";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(operation(effect)), (error) => World.isWith(error, { _tag: "Refused", rule }));

/** A customer whose plan runs with an add-on, and whose domain is registered. */
const furnished = Effect.gen(function* () {
  const { id } = yield* World.addCustomer("Ada");
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const backup = yield* World.addAddon(plan, 200, 0);
  const service = yield* World.running(id, plan, {
    products: [{ ...World.cartProduct(plan), addons: [{ productId: backup, quantity: 1 }] }],
    domains: [World.cartDomain("ada.com")],
  });
  const addon = yield* known(
    Database.use(({ read }) => read.query.services.findFirst({ where: { parentId: service.id } })),
  );
  return { id, plan, service, addon, domain: yield* World.onlyDomain };
});

layer(World.layer, { buildPerTest: true })("What another customer takes over", (test) => {
  test.effect("takes its add-ons and its paid time along, and leaves the paid invoices", () =>
    Effect.gen(function* () {
      const { addon, id, service } = yield* furnished;
      const agencies = yield* World.addGroup("Agencies", { discount: Rate.make(10_000) });
      const bob = yield* World.addCustomer("Bob", { groupId: agencies.id });
      yield* World.liveThrough("2025-02-10");
      const [renewal, ...others] = yield* World.unpaid(id);
      assert.lengthOf(others, 0);
      assert.strictEqual(renewal?.total, 1200);

      yield* operation(Holdings.giveService(service.id, bob.id));
      assert.lengthOf(yield* World.unpaid(id), 0);
      const lost = yield* Effect.flip(inquiry(ofAccount(id)(Services.view(service.id))));
      World.isWith(lost, { _tag: "NotFound" });
      const seen = yield* inquiry(ofAccount(bob.id)(Services.view(service.id)));
      assert.deepStrictEqual(Array.map(seen.addons, Struct.get("id")), [addon.id]);
      assert.strictEqual(seen.order, null);
      assert.strictEqual(seen.nextDue, "2025-02-15");

      yield* World.liveThrough("2025-02-11");
      assert.lengthOf(yield* World.unpaid(id), 0);
      const [next] = yield* World.unpaid(bob.id);
      // The discount is the one of whoever pays now.
      assert.strictEqual(next?.total, 1080);
      yield* World.pay(yield* known(Effect.succeed(next)), "bob");
      assert.strictEqual((yield* World.serviceNow(service.id)).nextDue, "2025-03-15");
      assert.strictEqual((yield* World.serviceNow(addon.id)).nextDue, "2025-03-15");
    }),
  );

  test.effect("is the domain too, with who holds it", () =>
    Effect.gen(function* () {
      const { domain, id } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      yield* World.liveThrough("2026-01-10");
      assert.isNotEmpty(yield* World.unpaid(id));
      yield* operation(Holdings.giveDomain(domain.id, bob.id));
      const seen = yield* inquiry(ofAccount(bob.id)(Domains.view(domain.id)));
      assert.deepStrictEqual(seen.registrant, domain.registrant);
      assert.strictEqual(seen.order, null);
      yield* World.liveThrough("2026-01-11");
      const billed = Array.flatMap(yield* World.unpaid(bob.id), Struct.get("items"));
      assert.deepStrictEqual(Array.map(billed, Struct.get("domainId")), [domain.id]);
    }),
  );

  test.effect("does not tell the new customer what the old one was billed", () =>
    Effect.gen(function* () {
      const { id, plan, service } = yield* furnished;
      const bigger = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(plan, bigger);
      const change = { productId: bigger, cycle: "monthly" as const, quantity: 1, choices: [] };
      yield* World.onAccount(id, Upgrades.order(service.id, change));
      yield* Effect.forEach(yield* World.unpaid(id), (invoice) => World.pay(invoice, invoice.id));
      yield* World.work;
      const bob = yield* World.addCustomer("Bob");
      yield* operation(Holdings.giveService(service.id, bob.id));
      assert.deepStrictEqual((yield* inquiry(ofAccount(bob.id)(Orders.list({})))).entries, []);
      // Whoever had it still sees what they paid for, and nothing of what it is now.
      const { entries } = yield* inquiry(ofAccount(id)(Orders.list({})));
      const named = Array.flatMap(entries, ({ about, contents }) => [...about.first, ...contents.first]);
      assert.notIncludeMembers(Array.map(named, Struct.get("_tag")), ["Service", "Change"]);
      const forStaff = yield* inquiry(Upgrades.staffList({ serviceId: service.id }));
      assert.isNotNull(forStaff.entries[0]?.invoice);
    }),
  );

  test.effect("is only what runs and is paid for, and goes only to whom it can go", () =>
    Effect.gen(function* () {
      const { addon, domain, id, plan, service } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      const yen = yield* World.addCustomer("Yuki", { currency: CurrencyCode.make("JPY") });
      const gone = yield* World.addCustomer("Gone", { status: "closed" });
      yield* refusal(Holdings.giveService(addon.id, bob.id), "handover_addon");
      yield* refusal(Holdings.giveService(service.id, id), "handover_to_owner");
      yield* refusal(Holdings.giveService(service.id, yen.id), "handover_other_currency");
      yield* refusal(Holdings.giveDomain(domain.id, yen.id), "handover_other_currency");
      yield* refusal(Holdings.giveService(service.id, gone.id), "account_closed");

      const another = yield* World.addAddon(plan, 100, 0);
      yield* World.order(id, { products: [{ ...World.cartProduct(another), parentId: service.id }] });
      yield* refusal(Holdings.giveService(service.id, bob.id), "first_invoice_unpaid");
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, id);
    }),
  );

  test.effect("can be two things that change places at the same time", () =>
    Effect.gen(function* () {
      const { domain, id, plan } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      const own = yield* World.running(bob.id, plan);
      const both = yield* Effect.all(
        [
          Effect.exit(operation(Holdings.giveDomain(domain.id, bob.id))),
          Effect.exit(operation(Holdings.giveService(own.id, id))),
        ],
        { concurrency: "unbounded" },
      );
      assert.isTrue(Array.every(both, Exit.isSuccess));
      assert.strictEqual((yield* World.serviceNow(own.id)).customerId, id);
      assert.strictEqual((yield* World.domainNow(domain.id)).customerId, bob.id);
    }),
  );
});
