import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { Rule } from "#domain/Errors";
import type { HoldingsWork } from "#domain/Holdings";
import type { DomainId, ServiceId } from "#domain/Ids";
import { CurrencyCode } from "#domain/Text";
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

const nothing = { services: [], domains: [] };

/** What staff do with what is chosen, and the rules by which some of it was refused. */
const work = (chosen: Chosen, wanted: HoldingsWork) =>
  Effect.map(Holdings.work({ ...nothing, ...chosen, work: wanted }), Array.map(Struct.pick(["id", "rule"])));

/** What is expected to be refused for a rule. */
const refusals = (rule: Rule, ...ids: ReadonlyArray<DomainId | ServiceId>) => Array.map(ids, (id) => ({ id, rule }));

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
      const unfit = refusals("work_not_fitting", single.id);
      assert.deepStrictEqual(yield* work(all, { _tag: "NextDue", on }), unfit);
      World.isWith(yield* World.serviceNow(service.id), { nextDue: on, nextInvoice: on, anchorDay: 31 });
      World.isWith(yield* World.serviceNow(single.id), { nextDue: null });
      World.isWith(yield* World.domainNow(domain.id), { nextDue: on, nextInvoice: on });

      assert.deepStrictEqual(yield* work(all, { _tag: "Price", amount: World.dollars(7).amount }), unfit);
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
        yield* work({ services }, { _tag: "Cycle", cycle: "annually", amount: null }),
        refusals("cycle_not_offered", monthly.id),
      );
      World.isWith(yield* World.serviceNow(service.id), { cycle: "annually", recurringAmount: 10_000 });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: service.nextDue });
      World.isWith(yield* World.serviceNow(monthly.id), { cycle: "monthly", recurringAmount: 300 });
      const { amount } = World.dollars(2500);
      assert.deepStrictEqual(yield* work({ services }, { _tag: "Cycle", cycle: "annually", amount }), []);
      World.isWith(yield* World.serviceNow(monthly.id), { cycle: "annually", recurringAmount: 2500 });
    }),
  );

  test.effect("is worked on together with what others have, but at no price that would be in several currencies", () =>
    Effect.gen(function* () {
      const { plan, service } = yield* furnished;
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const theirs = yield* World.running(other, plan);
      const { id: abroad } = yield* World.addCustomer("Hanako Yamada", { currency: CurrencyCode.make("JPY") });
      const free = yield* World.running(abroad, yield* World.addProduct({ prices: {}, values: { payType: "free" } }));
      const all = { services: [theirs.id, service.id, free.id] };
      const until = CalendarDate.make("2025-06-01");
      assert.deepStrictEqual(yield* work(all, { _tag: "Spare", until }), []);
      for (const id of all.services) World.isWith(yield* World.serviceNow(id), { spareUntil: until });

      const { amount } = World.dollars(700);
      const refused = yield* Effect.flip(work(all, { _tag: "Price", amount }));
      assert.deepInclude(refused, { rule: "accounts_currency_differs" });
      assert.deepStrictEqual(yield* work({ services: [theirs.id, service.id] }, { _tag: "Price", amount }), []);
      World.isWith(yield* World.serviceNow(theirs.id), { recurringAmount: 700 });
    }),
  );

  test.effect("is changed at the panels and registrars, and what they say comes back", () =>
    Effect.gen(function* () {
      const { accounts, trouble } = yield* World.Outside;
      const { domain, id, plan, service } = yield* furnished;
      const second = yield* World.running(id, plan);
      const all = { services: [service.id, second.id], domains: [domain.id] };
      const suspend: HoldingsWork = { _tag: "Panel", work: { _tag: "Suspend", note: "Holidays" } };
      assert.deepStrictEqual(yield* work(all, suspend), refusals("work_not_fitting", domain.id));
      assert.deepStrictEqual(
        yield* Effect.map(Effect.forEach(all.services, World.serviceNow), Array.map(Struct.get("status"))),
        ["suspended", "suspended"],
      );

      yield* Ref.set(trouble, World.unreachable);
      const refused = yield* Holdings.work({
        ...nothing,
        services: [service.id],
        work: { _tag: "Panel", work: { _tag: "Unsuspend" } },
      });
      assert.deepStrictEqual(refused, [{ id: service.id, rule: "module_unreachable", detail: "No answer." }]);
      yield* Ref.set(trouble, undefined);

      yield* work(all, { _tag: "Panel", work: { _tag: "Terminate" } });
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 1, "only the one that is paid once is left");
      assert.deepStrictEqual(
        yield* work(all, { _tag: "Registrar", work: "sync" }),
        refusals("work_not_fitting", ...all.services),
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
      yield* work(all, { _tag: "ServiceStatus", status: "terminated" });
      yield* work(all, { _tag: "DomainStatus", status: "cancelled" });
      yield* work(all, { _tag: "Gateway", gateway: "stripe" });
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated", gateway: "stripe" });
      World.isWith(yield* World.domainNow(domain.id), { status: "cancelled", gateway: "stripe" });
      assert.deepStrictEqual(
        yield* work({ ...all, services: [...all.services, ...withdrawn] }, { _tag: "Remove" }),
        refusals("record_needed", ...all.services, ...all.domains),
        "their first invoices were paid",
      );
      assert.lengthOf(yield* read.query.services.findMany({ where: { id: { in: withdrawn } } }), 0);
    }),
  );
});
