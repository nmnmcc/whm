import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerProductFilter, CustomerProductSelection } from "#domain/CustomerProducts";
import { CustomerId } from "#domain/Ids";
import * as CustomerProducts from "#server/CustomerProducts";
import * as Domains from "#server/Domains";
import { inquiry, operation } from "#server/Operation";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

/** A customer with a website and its backups, a domain, and a website that has ended. */
const furnished = Effect.gen(function* () {
  const { customer, domain } = yield* World.holding();
  const former = yield* World.running(customer.id, yield* World.addProduct({ prices: { monthly: 500 } }));
  yield* operation(
    Services.withOwnerOf(former.id)(
      Services.update(former.id, { status: "terminated", terminatedOn: CalendarDate.make("2025-01-15") }),
    ),
  );
  const plan = yield* World.addProduct({ prices: { monthly: 800 } });
  const backups = yield* World.addAddon(plan, 300, 0);
  const site = yield* World.running(customer.id, plan, {
    products: [{ ...World.cartProduct(plan), addons: [{ productId: backups, quantity: 1 }] }],
  });
  return { id: customer.id, domain, former, site };
});

const namesIn = (id: CustomerId, filter: CustomerProductFilter = {}) =>
  Effect.map(inquiry(CustomerProducts.list(id, filter)), ({ entries }) =>
    Array.map(entries, (entry) => (entry._tag === "Domain" ? entry.name : (entry.product["en"] ?? ""))),
  );

const summary = (id: CustomerId, selection: CustomerProductSelection = {}) =>
  inquiry(CustomerProducts.summary(id, selection));

layer(World.layer, { buildPerTest: true })("The products of a customer", (test) => {
  test.effect("are services, add-ons and domains in one list, which ends with what is over", () =>
    Effect.gen(function* () {
      const { id, former, site } = yield* furnished;
      yield* World.running((yield* World.addCustomer("Grace")).id, yield* World.addProduct({ prices: { monthly: 1 } }));
      assert.deepStrictEqual(yield* namesIn(id), ["Backups", "Plan 2", "example.com", "Plan 1"]);
      assert.deepStrictEqual(yield* namesIn(id, { part: "used" }), ["Backups", "Plan 2", "example.com"]);
      assert.deepStrictEqual(yield* namesIn(id, { part: "ended" }), ["Plan 1"]);

      const { entries, isLast } = yield* inquiry(CustomerProducts.list(id, { before: site.id }));
      assert.isTrue(isLast);
      const [domain, over] = entries;
      World.isWith(domain, { _tag: "Domain", startedOn: "2025-01-15", autoRenew: true, registrar: "namesilo" });
      World.isWith(over, {
        id: former.id,
        status: "terminated",
        endedOn: "2025-01-15",
        autoRenew: null,
        nextDue: null,
      });
    }),
  );

  test.effect("are found by what they are, where they are, and how often they are paid", () =>
    Effect.gen(function* () {
      const { id, site } = yield* furnished;
      const { cycles, registrars, servers } = yield* summary(id);
      assert.deepStrictEqual(cycles, ["monthly", "annually"]);
      assert.deepStrictEqual(registrars, ["namesilo"]);
      assert.deepStrictEqual(Array.map(servers, Struct.get("id")), [site.serverId]);

      assert.deepStrictEqual(yield* namesIn(id, { kind: "addon" }), ["Backups"]);
      assert.deepStrictEqual(yield* namesIn(id, { kind: "service" }), ["Plan 2", "Plan 1"]);
      assert.deepStrictEqual(yield* namesIn(id, { at: "namesilo" }), ["example.com"]);
      // A domain that is renewed for a year is paid annually.
      assert.deepStrictEqual(yield* namesIn(id, { cycle: "annually" }), ["example.com"]);
      assert.deepStrictEqual(yield* namesIn(id, { search: "backup" }), ["Backups"]);
      const { counts, recurring } = yield* summary(id, { kind: "service" });
      assert.deepStrictEqual(counts, { all: 2, used: 1, ended: 1 });
      // What they cost together does not follow what somebody looks for.
      assert.lengthOf(recurring, 2);
    }),
  );

  test.effect("cost together what renews by itself", () =>
    Effect.gen(function* () {
      const { domain, id } = yield* furnished;
      const costs = Effect.map(summary(id), ({ recurring, yearly }) => ({
        each: Array.map(recurring, ({ amount, term }) => `${term} ${amount.amount}`),
        yearly: yearly.amount as number,
      }));
      assert.deepStrictEqual(yield* costs, { each: ["monthly 1100", "annually 1200"], yearly: 14_400 });

      yield* World.onAccount(id, Domains.setAutoRenew(domain.id, false));
      assert.deepStrictEqual(yield* costs, { each: ["monthly 1100"], yearly: 13_200 });
    }),
  );

  test.effect("are not there if their customer is not", () =>
    Effect.gen(function* () {
      const nobody = CustomerId.make("01946a3c-0000-7000-8000-000000000000");
      const refused = yield* Effect.flip(inquiry(CustomerProducts.list(nobody, {})));
      assert.strictEqual(refused._tag, "NotFound");
      assert.strictEqual((yield* Effect.flip(summary(nobody)))._tag, "NotFound");
    }),
  );
});
