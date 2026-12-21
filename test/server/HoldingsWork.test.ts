import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { Rule } from "#domain/Errors";
import type { HoldingsWork } from "#domain/Holdings";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { Database } from "#server/database/Database";
import * as Holdings from "#server/http/Holdings";
import { operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

interface Chosen {
  readonly services?: ReadonlyArray<ServiceId>;
  readonly domains?: ReadonlyArray<DomainId>;
}

const none = { services: [], domains: [] };

/** What staff do with what is chosen, and the rules by which some of it was refused. */
const work = (id: CustomerId, chosen: Chosen, wanted: HoldingsWork) =>
  Effect.map(Holdings.work(id, { ...none, ...chosen, work: wanted }), ({ domains, services }) => ({
    services: Array.map(services, Struct.pick(["id", "rule"])),
    domains: Array.map(domains, Struct.pick(["id", "rule"])),
  }));

/** What is expected to be refused for a rule. */
const refusals = (rule: Rule, services: ReadonlyArray<ServiceId>, domains: ReadonlyArray<DomainId> = []) => ({
  services: Array.map(services, (id) => ({ id, rule })),
  domains: Array.map(domains, (id) => ({ id, rule })),
});

/** Prices of the catalogue before any discount. */
const prices = { monthly: 1000, annually: 10_000 } as const;

/** A customer with two services, of which one is paid once, and a domain. */
const furnished = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices });
  const once = yield* World.addProduct({ prices: { onetime: 5000 }, values: { payType: "onetime" } });
  const service = yield* World.running(id, plan, { domains: [World.cartDomain("ada.com")] });
  const single = yield* World.running(id, once, {});
  return { id, plan, service, single, domain: yield* World.onlyDomain };
});

layer(World.layer, { buildPerTest: true })("What a customer has", (test) => {
  test.effect("gets another day and price together, where there is one to change", () =>
    Effect.gen(function* () {
      const { domain, id, service, single } = yield* furnished;
      const all = { services: [service.id, single.id], domains: [domain.id] };
      const on = CalendarDate.make("2025-03-31");
      const unfit = refusals("work_not_fitting", [single.id]);
      assert.deepStrictEqual(yield* work(id, all, { _tag: "NextDue", on }), unfit);
      World.isWith(yield* World.serviceNow(service.id), { nextDue: on, nextInvoice: on, anchorDay: 31 });
      World.isWith(yield* World.serviceNow(single.id), { nextDue: null });
      World.isWith(yield* World.domainNow(domain.id), { nextDue: on, nextInvoice: on });

      assert.deepStrictEqual(yield* work(id, all, { _tag: "Price", amount: World.dollars(7).amount }), unfit);
      yield* World.liveThrough("2025-03-31");
      const unpaid = yield* World.unpaid(id);
      assert.deepStrictEqual(
        Array.map(unpaid, ({ total }) => total),
        [14],
        "one of each is invoiced for that day",
      );
    }),
  );

  test.effect("changes to another cycle at the price of the catalogue, or at one of its own", () =>
    Effect.gen(function* () {
      const { id, service } = yield* furnished;
      const monthly = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 300 } }));
      const services = [service.id, monthly.id];
      assert.deepStrictEqual(
        yield* work(id, { services }, { _tag: "Cycle", cycle: "annually", amount: null }),
        refusals("cycle_not_offered", [monthly.id]),
      );
      World.isWith(yield* World.serviceNow(service.id), { cycle: "annually", recurringAmount: 10_000 });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: service.nextDue });
      World.isWith(yield* World.serviceNow(monthly.id), { cycle: "monthly", recurringAmount: 300 });
      const { amount } = World.dollars(2500);
      assert.deepStrictEqual(yield* work(id, { services }, { _tag: "Cycle", cycle: "annually", amount }), none);
      World.isWith(yield* World.serviceNow(monthly.id), { cycle: "annually", recurringAmount: 2500 });
    }),
  );

  test.effect("is only what the customer has", () =>
    Effect.gen(function* () {
      const { id, plan, service } = yield* furnished;
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const theirs = yield* World.running(other, plan);
      const services = [theirs.id, service.id];
      const until = CalendarDate.make("2025-06-01");
      assert.deepStrictEqual(yield* work(id, { services }, { _tag: "Spare", until }), none);
      World.isWith(yield* World.serviceNow(service.id), { spareUntil: until });
      World.isWith(yield* World.serviceNow(theirs.id), { spareUntil: null });
      yield* work(id, { services }, { _tag: "Panel", work: { _tag: "Terminate" } });
      World.isWith(yield* World.serviceNow(theirs.id), { status: "active" });
    }),
  );

  test.effect("is changed at the panels and registrars, and what they say comes back", () =>
    Effect.gen(function* () {
      const { accounts, trouble } = yield* World.Outside;
      const { domain, id, plan, service } = yield* furnished;
      const second = yield* World.running(id, plan);
      const all = { services: [service.id, second.id], domains: [domain.id] };
      const suspend: HoldingsWork = { _tag: "Panel", work: { _tag: "Suspend", note: "Holidays" } };
      assert.deepStrictEqual(yield* work(id, all, suspend), refusals("work_not_fitting", [], [domain.id]));
      assert.deepStrictEqual(
        yield* Effect.map(Effect.forEach(all.services, World.serviceNow), Array.map(Struct.get("status"))),
        ["suspended", "suspended"],
      );

      yield* Ref.set(trouble, World.unreachable);
      const { services: refused } = yield* Holdings.work(id, {
        ...none,
        services: [service.id],
        work: { _tag: "Panel", work: { _tag: "Unsuspend" } },
      });
      assert.deepStrictEqual(refused, [{ id: service.id, rule: "module_unreachable", detail: "No answer." }]);
      yield* Ref.set(trouble, undefined);

      yield* work(id, all, { _tag: "Panel", work: { _tag: "Terminate" } });
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 1, "only the one that is paid once is left");
      assert.deepStrictEqual(
        yield* work(id, all, { _tag: "Registrar", work: "sync" }),
        refusals("work_not_fitting", all.services),
      );
    }),
  );

  test.effect("is deleted only where it has ended and no invoice names it", () =>
    Effect.gen(function* () {
      const { domain, id, plan, service } = yield* furnished;
      const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* operation(
        Orders.withOwnerOf(order.id)(Withdrawals.withdraw(order.id, { as: "cancelled", endsRunning: false })),
      );
      const { read } = yield* Database;
      const withdrawn = Array.map(
        yield* read.query.services.findMany({ where: { orderId: order.id } }),
        Struct.get("id"),
      );
      const all = { services: [service.id], domains: [domain.id] };
      yield* work(id, all, { _tag: "ServiceStatus", status: "terminated" });
      yield* work(id, all, { _tag: "DomainStatus", status: "cancelled" });
      yield* work(id, all, { _tag: "Gateway", gateway: "stripe" });
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated", gateway: "stripe" });
      World.isWith(yield* World.domainNow(domain.id), { status: "cancelled", gateway: "stripe" });
      assert.deepStrictEqual(
        yield* work(id, { ...all, services: [...all.services, ...withdrawn] }, { _tag: "Remove" }),
        refusals("record_needed", all.services, all.domains),
        "their first invoices were paid",
      );
      assert.lengthOf(yield* read.query.services.findMany({ where: { id: { in: withdrawn } } }), 0);
    }),
  );
});
