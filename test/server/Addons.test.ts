import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, HashMap, Option, pipe, Ref, Struct } from "effect";

import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import { PromotionCode } from "#domain/Promotions";
import * as Rate from "#domain/Rate";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { known, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

const onSale = (productId: ProductId, values: Partial<typeof tables.products.$inferInsert>, price = 300) =>
  World.addAddon(productId, price, 0, "monthly", values);

/** Sets something at the account of the service. */
const feature = { feature: { key: "feature.backup", value: "1" } } as const;

/** Has an account of its own. */
const account = {
  module: "cpanel",
  moduleSettings: {
    package: "mail",
    dedicatedIp: false,
    reseller: false,
    resellerAccounts: null,
    resellerDiskGigabytes: null,
    resellerTrafficGigabytes: null,
    oversell: false,
    keepDns: false,
  },
} as const;

const addonsOf = (parentId: ServiceId) =>
  Database.use(({ read }) => read.query.services.findMany({ where: { parentId }, orderBy: { id: "asc" } }));

/** A service that was set up together with one of each of some add-ons. */
const serving = Effect.fnUntraced(function* (
  customerId: CustomerId,
  product: ProductId,
  addons: ReadonlyArray<ProductId>,
) {
  const item = {
    ...World.cartProduct(product),
    addons: Array.map(addons, (productId) => ({ productId, quantity: 1 })),
  };
  const service = yield* World.running(customerId, product, { products: [item] });
  return { service, addons: yield* addonsOf(service.id) };
});

const later = (customerId: CustomerId, parentId: ServiceId, productId: ProductId, quantity = 1) =>
  World.order(customerId, {
    products: [{ ...World.cartProduct(productId), parentId, quantity, domain: null }],
  });

/** The account of a service, as the panel has it. */
const accountOf = Effect.fnUntraced(function* (id: ServiceId) {
  const { username } = yield* World.serviceNow(id);
  const { accounts } = yield* World.Outside;
  return yield* known(Effect.map(Ref.get(accounts), (all) => Option.getOrUndefined(HashMap.get(all, username))));
});

const move = (id: ServiceId, parentId: ServiceId) =>
  operation(Services.withOwnerOf(id)(Services.update(id, { parentId })));

const statusesOf = (ids: ReadonlyArray<ServiceId>) =>
  Effect.map(Effect.forEach(ids, World.serviceNow), Array.map(Struct.get("status")));

layer(World.layer, { buildPerTest: true })("An add-on", (test) => {
  test.effect("of a module has an account of its own, which lives as long as the service", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const mail = yield* onSale(plan, account);
      const { service, addons } = yield* serving(id, plan, [mail]);
      const [addon, ...more] = addons;
      assert(addon !== undefined);
      assert.lengthOf(more, 0);
      World.isWith(addon, { status: "active", parentId: service.id, serverId: service.serverId, recurringAmount: 300 });
      assert.notStrictEqual(addon.username, service.username);
      World.isWith(yield* accountOf(addon.id), { package: "mail", isSuspended: false });

      const both = [service.id, addon.id];
      const subject = { customerId: id, id: service.id };
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "Spam" });
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf(both), ["suspended", "suspended"]);
      World.isWith(yield* accountOf(addon.id), { isSuspended: true });
      yield* Provisioning.unsuspend(subject, "any");
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf(both), ["active", "active"]);
      World.isWith(yield* accountOf(addon.id), { isSuspended: false });

      yield* Provisioning.terminate(subject, "asked");
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf(both), ["terminated", "terminated"]);
      const { accounts } = yield* World.Outside;
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 0);
    }),
  );

  test.effect("that staff have suspended stays so when its service runs again", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { service, addons } = yield* serving(id, plan, [yield* onSale(plan, account)]);
      const [addon] = addons;
      assert(addon !== undefined);
      yield* Provisioning.suspend({ customerId: id, id: addon.id }, { _tag: "Staff", note: "Spam" });
      const subject = { customerId: id, id: service.id };
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "Attack" });
      yield* World.work;
      yield* Provisioning.unsuspend(subject, "any");
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf([service.id, addon.id]), ["active", "suspended"]);
    }),
  );

  test.effect("without an account changes that of its service, and changes it back", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backup = yield* onSale(plan, feature);
      const service = yield* World.running(id, plan);
      World.isWith((yield* accountOf(service.id)).options, { "feature.backup": "" });

      const { invoice } = yield* later(id, service.id, backup);
      World.isWith((yield* accountOf(service.id)).options, { "feature.backup": "" });
      yield* World.pay(invoice, "backup");
      yield* World.work;
      World.isWith((yield* accountOf(service.id)).options, { "feature.backup": "1" });
      const [addon] = yield* addonsOf(service.id);
      assert(addon !== undefined);
      World.isWith(addon, { status: "active", username: "", serverId: null });

      yield* Provisioning.terminate({ customerId: id, id: addon.id }, "asked");
      World.isWith((yield* accountOf(service.id)).options, { "feature.backup": "" });
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com", "change example.com", "change example.com"]);
      assert.deepStrictEqual(yield* statusesOf([service.id, addon.id]), ["active", "terminated"]);
    }),
  );

  test.effect("adds up with others for the same setting, if its value is the quantity", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addresses = yield* onSale(plan, { quantities: "scaling", feature: { key: "ips", value: "" } });
      const service = yield* World.running(id, plan);
      for (const quantity of [2, 3]) {
        const { invoice } = yield* later(id, service.id, addresses, quantity);
        assert.strictEqual(invoice.total, quantity * 300);
        yield* World.pay(invoice, `addresses-${quantity}`);
      }
      yield* World.work;
      World.isWith((yield* accountOf(service.id)).options, { ips: "5" });
    }),
  );

  test.effect("that is not paid is suspended alone, or with its service if that does not run without", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.setRules({
        invoiceDaysBefore: { months: 5, years: 5, domains: 5 },
        suspendAfter: 3,
        terminateAfter: null,
      });
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const license = yield* onSale(plan, { suspendsParent: true });
      const mail = yield* onSale(plan, account);
      const { service, addons } = yield* serving(id, plan, [mail]);
      const [first] = addons;
      assert(first !== undefined);

      // The service itself is paid for a year, and only what is below it is due.
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.services).set({ overdueExempt: true }).where(eq(tables.services.id, service.id)),
        ),
      );
      yield* World.liveThrough("2025-02-20");
      assert.deepStrictEqual(yield* statusesOf([service.id, first.id]), ["active", "suspended"]);
      const [owed] = yield* World.unpaid(id);
      assert(owed !== undefined);
      yield* World.pay(owed, "february");
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf([service.id, first.id]), ["active", "active"]);

      const { invoice } = yield* later(id, service.id, license);
      yield* World.pay(invoice, "license");
      yield* World.work;
      const second = pipe(
        yield* addonsOf(service.id),
        Array.filter(({ productId }) => productId === license),
      )[0];
      assert(second !== undefined);
      yield* World.liveThrough("2025-03-20");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended", suspension: { _tag: "Overdue" } });
      const [debt] = yield* World.unpaid(id);
      assert(debt !== undefined);
      yield* World.pay(debt, "march");
      yield* World.work;
      assert.deepStrictEqual(yield* statusesOf([service.id, first.id, second.id]), ["active", "active", "active"]);
    }),
  );

  test.effect("is offered for services of its products alone, to who has them", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada");
      const eve = yield* World.addCustomer("Eve");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const other = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backup = yield* onSale(plan, feature);
      const secret = yield* onSale(plan, { status: "unlisted" });
      const gone = yield* onSale(plan, { status: "retired" });
      const service = yield* World.running(ada.id, plan);
      const wrong = yield* World.running(ada.id, other);

      yield* refusal(later(eve.id, service.id, backup), "addon_not_offered");
      yield* refusal(later(ada.id, wrong.id, backup), "addon_not_offered");
      yield* refusal(later(ada.id, service.id, secret), "addon_not_offered");
      yield* refusal(later(ada.id, service.id, gone), "product_not_available");
      yield* refusal(later(ada.id, service.id, other), "addon_not_offered");
      yield* refusal(World.order(ada.id, { products: [World.cartProduct(backup)] }), "product_not_available");
      const offered = yield* World.onAccount(ada.id, Upgrades.addonOffers(service.id));
      assert.deepStrictEqual(Array.map(offered, Struct.get("id")), [backup]);

      const { invoice } = yield* later(ada.id, service.id, backup);
      yield* refusal(later(ada.id, service.id, backup), "addon_not_offered");
      yield* World.pay(invoice, "backup");
      yield* World.work;
      const [addon] = yield* addonsOf(service.id);
      assert(addon !== undefined);
      yield* refusal(later(ada.id, addon.id, backup), "addon_not_offered");
      // What is to end can get nothing more, which is no mistake of whoever asks.
      yield* World.onAccount(
        ada.id,
        Endings.request(wrong.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      assert.deepStrictEqual(yield* World.onAccount(ada.id, Upgrades.addonOffers(wrong.id)), []);
    }),
  );

  test.effect("has nothing below it, whatever the program does", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { service, addons } = yield* serving(id, plan, [yield* onSale(plan, {})]);
      const single = yield* World.running(id, plan);
      const [addon] = addons;
      assert(addon !== undefined);
      yield* refusal(move(single.id, addon.id), "services_depth");
      yield* refusal(move(service.id, single.id), "services_depth");
      yield* move(addon.id, single.id);
    }),
  );
});

const many = (productId: ProductId, quantity: number) => ({ ...World.cartProduct(productId), quantity });

layer(World.layer, { buildPerTest: true })("A quantity", (test) => {
  test.effect("makes one larger service of a product that grows with it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const seats = yield* World.addProduct({ prices: { monthly: 333 }, values: { quantities: "scaling", stock: 10 } });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.promotions).values({
            code: PromotionCode.make("TENTH"),
            discount: { _tag: "Percent", rate: Rate.Rate.make(10_000) },
            cycles: [],
          }),
        ),
      );
      const service = yield* World.running(id, seats, {
        products: [many(seats, 7)],
        promotion: PromotionCode.make("TENTH"),
      });
      // A tenth of 3.33 is 33 cents, and that seven times.
      World.isWith(service, { quantity: 7, firstAmount: 7 * 300, recurringAmount: 7 * 333 });
      World.isWith(yield* accountOf(service.id), { quantity: 7 });
      const { read } = yield* Database;
      const line = yield* read.query.invoiceItems.findFirst({ where: { serviceId: service.id, kind: "service" } });
      assert.include(line?.description, "7 × Plan 1");
      assert.strictEqual((yield* read.query.products.findFirst())?.stock, 3);

      const change = { productId: seats, cycle: "monthly", choices: [] } as const;
      const order = (quantity: number) => World.onAccount(id, Upgrades.order(service.id, { ...change, quantity }));
      yield* refusal(order(11), "products_in_stock");
      const invoice = yield* order(9);
      assert(invoice !== undefined);
      assert.strictEqual(invoice.total, 2 * 333);
      yield* World.pay(invoice, "more");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { quantity: 9, recurringAmount: 9 * 333 });
      World.isWith(yield* accountOf(service.id), { quantity: 9 });
      assert.strictEqual((yield* read.query.products.findFirst())?.stock, 1);
    }),
  );

  test.effect("makes as many services of a product that is had several times", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const machine = yield* World.addProduct({
        prices: { monthly: 500 },
        values: { quantities: "several", stock: 4 },
      });
      const addon = yield* onSale(machine, { quantities: "several" }, 100);
      const { invoice } = yield* World.order(id, {
        products: [{ ...many(machine, 3), addons: [{ productId: addon, quantity: 2 }] }],
      });
      assert.strictEqual(invoice.total, 3 * (500 + 2 * 100));
      yield* World.pay(invoice, "three");
      yield* World.work;
      const { read } = yield* Database;
      const services = yield* read.query.services.findMany();
      assert.lengthOf(services, 9);
      assert.isTrue(Array.every(services, ({ quantity, status }) => quantity === 1 && status === "active"));
      const machines = Array.filter(services, ({ parentId }) => parentId === null);
      for (const { id: parent } of machines) assert.lengthOf(yield* addonsOf(parent), 2);
      assert.lengthOf(yield* Ref.get(calls), 3);

      yield* refusal(World.order(id, { products: [many(machine, 2)] }), "products_in_stock");
      yield* refusal(World.order(id, { products: [many(machine, 51)] }), "products_in_stock");
      yield* operation(Writer.use((writer) => writer.update(tables.products).set({ stock: null })));
      yield* refusal(World.order(id, { products: [many(machine, 51)] }), "quantity_not_offered");
    }),
  );

  test.effect("is one for everything else", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 500 } });
      const addon = yield* onSale(plan, {});
      yield* refusal(World.order(id, { products: [many(plan, 2)] }), "quantity_not_offered");
      const item = { ...World.cartProduct(plan), addons: [{ productId: addon, quantity: 2 }] };
      yield* refusal(World.order(id, { products: [item] }), "quantity_not_offered");
      const service = yield* World.running(id, plan);
      const change = { productId: plan, cycle: "monthly", choices: [], quantity: 2 } as const;
      yield* refusal(World.onAccount(id, Upgrades.order(service.id, change)), "quantity_not_offered");
    }),
  );

  test.effect("never takes more than there is, however many order at once", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 500 } });
      const addon = yield* onSale(plan, { stock: 3 });
      const customers = yield* Effect.forEach(Array.range(1, 5), () => World.addCustomer());
      const item = { ...World.cartProduct(plan), addons: [{ productId: addon, quantity: 1 }] };
      const orders = yield* Effect.forEach(customers, ({ id }) => Effect.exit(World.order(id, { products: [item] })), {
        concurrency: "unbounded",
      });
      assert.lengthOf(Array.filter(orders, Exit.isSuccess), 3);
      const { read } = yield* Database;
      const left = yield* read.query.products.findFirst({ where: { id: addon } });
      assert.strictEqual(left?.stock, 0);
      assert.strictEqual(yield* read.$count(tables.services), 6);
    }),
  );
});
