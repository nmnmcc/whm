import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { NewDomain } from "#domain/Domains";
import type { CustomerId } from "#domain/Ids";
import { NewService } from "#domain/Services";
import * as Entering from "#server/Entering";
import { inquiry } from "#server/Operation";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, values: Readonly<Record<string, unknown>>) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, values));

const custom = { _tag: "Custom" as const, custom: { name: { en: "Rack unit" }, taxable: false } };

const service = {
  item: custom,
  quantity: 1,
  serverId: null,
  status: "active",
  domain: null,
  username: "",
  ip: "",
  billing: { _tag: "Recurring", cycle: "monthly", amount: 500, nextDue: "2025-01-31", completesOn: null },
  firstAmount: 400,
  endsOn: null,
  overdueExempt: false,
  spareUntil: null,
  subscription: "",
  gateway: null,
  notes: "",
  parentId: null,
  choices: [],
  registeredOn: "2024-12-31",
  isInvoiced: false,
} satisfies Partial<typeof NewService.Encoded>;

const enter = (id: CustomerId, values: Partial<typeof NewService.Encoded> = {}) =>
  Effect.gen(function* () {
    const decoded = yield* Schema.decodeEffect(NewService)({ ...service, ...values });
    return yield* World.onAccount(id, Entering.enterService(decoded));
  });

const domain = {
  name: "ada.com",
  registrar: "namesilo",
  status: "active",
  years: 1,
  agreed: 1500,
  expiresOn: "2025-03-01",
  nextDue: "2025-03-01",
  registrant: World.registrant,
  language: null,
  agreedExtras: [],
  gateway: null,
  notes: "",
  nameservers: [],
  registeredOn: "2024-03-01",
  firstAmount: 1200,
  isInvoiced: false,
} satisfies typeof NewDomain.Encoded;

const enterDomain = (id: CustomerId, values: Partial<typeof NewDomain.Encoded> = {}) =>
  Effect.gen(function* () {
    const decoded = yield* Schema.decodeEffect(NewDomain)({ ...domain, ...values });
    return yield* World.onAccount(id, Entering.enterDomain(decoded));
  });

layer(World.layer, { buildPerTest: true })("What staff enter without an order", (test) => {
  test.effect("is billed on from the day up to which it is paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const product = { _tag: "Product" as const, productId: plan };
      const entered = yield* enter(id, { item: product, domain: "ada.com", username: "ada" });
      yield* World.work;
      assert.lengthOf(yield* World.unpaid(id), 0);
      // Nothing was created: the account is at the panel already.
      World.isWith(yield* World.serviceNow(entered), { status: "active", username: "ada", nextDue: "2025-01-31" });
      yield* World.liveThrough("2025-01-25");
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 500);
      World.isWith(invoice?.items[0], { periodStart: "2025-01-31", periodEnd: "2025-02-28" });
    }),
  );

  test.effect("is invoiced at once for the time until it is due, if that is wanted", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const entered = yield* enter(id, { isInvoiced: true });
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 400);
      World.isWith(invoice?.items[0], { periodStart: "2024-12-31", periodEnd: "2025-01-31", taxable: false });
      assert.strictEqual((yield* World.serviceNow(entered)).nextDue, "2024-12-31");
      if (invoice !== undefined) yield* World.pay(invoice, "1");
      assert.strictEqual((yield* World.serviceNow(entered)).nextDue, "2025-01-31");

      const once = { _tag: "Once" as const, cycle: "onetime" as const };
      yield* enter(id, { billing: once, isInvoiced: true });
      const [second, ...others] = yield* World.unpaid(id);
      assert.lengthOf(others, 0);
      World.isWith(second?.items[0], { amount: 400, periodStart: null });
      const backwards = Effect.exit(enter(id, { isInvoiced: true, registeredOn: "2025-01-31" }));
      assert.strictEqual((yield* backwards)._tag, "Failure");
    }),
  );

  test.effect("stands for no account at a server that another customer has", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const bob = yield* World.addCustomer("Bob");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { serverId, username } = yield* World.running(id, plan);
      yield* refusal(enter(bob.id, { serverId, username }), { rule: "services_account_taken" });
      // What has ended has no account any more, and nothing is wrong with two records about one account of a customer.
      yield* enter(bob.id, { serverId, username, status: "terminated" });
      yield* enter(id, { serverId, username });
      yield* enter(bob.id, { serverId, username: `${username}2` });
      yield* enter(bob.id, { serverId: null, username });
    }),
  );

  test.effect("can be something of its own below a service", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const bob = yield* World.addCustomer("Bob");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const main = yield* World.running(id, plan);
      const addon = yield* enter(id, { parentId: main.id, domain: "other.com" });
      const { addons } = yield* inquiry(Services.staffView(main.id));
      World.isWith(addons[0], { id: addon, product: { en: "Rack unit" } });
      // It has the domain of its service.
      assert.strictEqual((yield* World.serviceNow(addon)).domain, main.domain);
      yield* refusal(enter(id, { parentId: addon }), { rule: "services_depth" });
      yield* refusal(enter(bob.id, { parentId: main.id }), { _tag: "NotFound" });
      const ended = yield* enter(id, { status: "terminated" });
      yield* refusal(enter(id, { parentId: ended }), { rule: "service_not_active" });
    }),
  );

  test.effect("is complete if it is paid in full", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const billing = {
        ...service.billing,
        _tag: "Recurring" as const,
        cycle: "monthly" as const,
        completesOn: "2025-01-31",
      };
      const entered = yield* enter(id, { billing });
      assert.strictEqual((yield* World.serviceNow(entered)).status, "completed");
    }),
  );

  test.effect("is a domain too, once, with an extension that is on sale and a registrant whose area is known", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const entered = yield* enterDomain(id);
      yield* World.work;
      World.isWith(yield* World.domainNow(entered), { status: "active", nextDue: "2025-03-01", orderId: null });
      yield* refusal(enterDomain(id), { rule: "domains_name_taken" });
      yield* refusal(enterDomain(id, { name: "ada.unknown" }), { rule: "domain_not_offered" });
      const tokyo = { ...World.registrant.address, country: "JP", area: "JP-13" };
      yield* refusal(enterDomain(id, { name: "grace.com", registrant: { ...World.registrant, address: tokyo } }), {
        rule: "address_area_unknown",
      });
      yield* enterDomain(id, { name: "grace.com", isInvoiced: true });
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 1200);
    }),
  );
});
