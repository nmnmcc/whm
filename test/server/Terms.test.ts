import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Ref, Struct } from "effect";

import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import { ServiceEdit } from "#domain/Services";
import { Database } from "#server/database/Database";
import type * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { inquiry } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Payments from "#server/Payments";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** Changes the record of a service as staff do in its form, where everything else stays as it is. */
const edit = (customerId: CustomerId, id: ServiceId, values: (now: ServiceEdit) => Partial<Record<string, unknown>>) =>
  Effect.gen(function* () {
    const { billing, first, ...view } = yield* inquiry(Services.staffView(id));
    const fields = Struct.omit(ServiceEdit.fields, ["password", "billing", "firstAmount"]);
    const now: ServiceEdit = { ...Struct.pick(view, Struct.keys(fields)), firstAmount: first.amount };
    return yield* World.onAccount(customerId, Services.edit(id, { ...now, ...values({ ...now, billing }) }));
  });

/** What is billed and not paid, each with its period. */
const linesOf = (customerId: CustomerId) =>
  Effect.map(World.unpaid(customerId), (invoices) =>
    Array.map(
      Array.flatMap(invoices, ({ items }) => items),
      ({ amount, periodEnd, periodStart }) => `${amount} from ${periodStart} to ${periodEnd}`,
    ),
  );

const payAll = (customerId: CustomerId) =>
  Effect.flatMap(World.unpaid(customerId), (invoices) =>
    Effect.forEach(invoices, (invoice) => World.pay(invoice, invoice.id), { discard: true }),
  );

const monthly = (values: Partial<typeof tables.products.$inferInsert>) =>
  World.addProduct({ prices: { monthly: 1000 }, values });

layer(World.layer, { buildPerTest: true })("A price with a number of payments", (test) => {
  test.effect("is paid in full after the last one, and the service goes on", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* monthly({ periods: 3 }));
      World.isWith(service, { completesOn: "2025-04-15" });
      yield* World.liveThrough("2025-02-10");
      yield* payAll(id);
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      yield* World.liveThrough("2025-03-10");
      assert.lengthOf(yield* linesOf(id), 1);
      yield* payAll(id);
      World.isWith(yield* World.serviceNow(service.id), { status: "completed", nextDue: "2025-04-15" });

      yield* World.liveThrough("2025-07-01");
      assert.deepStrictEqual(yield* linesOf(id), []);
      World.isWith(yield* World.serviceNow(service.id), { status: "completed" });
      World.isWith(yield* inquiry(Services.staffView(service.id)), { nextDue: null, completesOn: "2025-04-15" });

      const subject = { customerId: id, id: service.id };
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "Spam" });
      yield* Provisioning.unsuspend(subject, "any");
      World.isWith(yield* World.serviceNow(service.id), { status: "completed", suspension: null });
    }),
  );

  test.effect("counts a first period that is charged in part, and never bills more at once than is left", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* monthly({ periods: 2, billingDay: 1 }));
      World.isWith(service, { nextDue: "2025-02-01", completesOn: "2025-03-01" });
      yield* World.setDay("2025-06-20");
      yield* World.liveThrough("2025-06-20");
      assert.deepStrictEqual(yield* linesOf(id), ["1000 from 2025-02-01 to 2025-03-01"]);
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* payAll(id);
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "completed" });
    }),
  );

  test.effect("can be declared paid by staff, who can also let it go on", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* monthly({}));
      yield* World.liveThrough("2025-02-10");
      assert.lengthOf(yield* linesOf(id), 1);
      yield* edit(id, service.id, () => ({ status: "completed" }));
      assert.deepStrictEqual(yield* linesOf(id), []);
      World.isWith(yield* World.serviceNow(service.id), { status: "completed", completesOn: "2025-02-15" });
      yield* World.liveThrough("2025-03-10");
      assert.deepStrictEqual(yield* linesOf(id), []);

      yield* edit(id, service.id, ({ billing }) => ({
        billing: { ...billing, nextDue: "2025-03-15", completesOn: null },
      }));
      World.isWith(yield* World.serviceNow(service.id), { status: "active", completesOn: null });
      yield* World.liveThrough("2025-03-11");
      assert.deepStrictEqual(yield* linesOf(id), ["1000 from 2025-03-15 to 2025-04-15"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A service with a last day", (test) => {
  test.effect("pays for the days up to it, and ends then whatever was paid", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* monthly({ termDays: 45 }));
      World.isWith(service, { endsOn: "2025-03-01" });
      yield* World.liveThrough("2025-02-10");
      assert.deepStrictEqual(yield* linesOf(id), ["500 from 2025-02-15 to 2025-03-01"]);
      yield* payAll(id);
      yield* World.liveThrough("2025-02-28");
      World.isWith(yield* World.serviceNow(service.id), { status: "active", nextDue: "2025-03-01" });
      assert.strictEqual(yield* World.mailsOf("ServiceEnded"), 0);
      yield* World.liveThrough("2025-03-01");
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated", terminatedOn: "2025-03-01" });
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com", "terminate example.com"]);
      assert.strictEqual(yield* World.mailsOf("ServiceEnded"), 1);
      yield* World.liveThrough("2025-04-01");
      assert.deepStrictEqual(yield* linesOf(id), []);
    }),
  );

  test.effect("is billed again as it should be when staff move that day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* monthly({});
      const service = yield* World.running(id, plan);
      yield* World.liveThrough("2025-02-10");
      yield* edit(id, service.id, () => ({ endsOn: "2025-03-01" }));
      assert.deepStrictEqual(yield* linesOf(id), []);
      yield* World.liveThrough("2025-02-11");
      assert.deepStrictEqual(yield* linesOf(id), ["500 from 2025-02-15 to 2025-03-01"]);
      yield* payAll(id);
      yield* edit(id, service.id, () => ({ endsOn: null }));
      yield* World.liveThrough("2025-02-20");
      // The new periods begin where the last one was cut short.
      assert.deepStrictEqual(yield* linesOf(id), ["1000 from 2025-03-01 to 2025-04-01"]);
    }),
  );

  test.effect("takes its add-ons with it, which are not billed beyond it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* monthly({ termDays: 45 });
      const addon = yield* World.addAddon(plan, 300, 0);
      yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), addons: [{ productId: addon, quantity: 1 }] }],
      });
      yield* World.liveThrough("2025-02-10");
      assert.deepStrictEqual(yield* linesOf(id), [
        "500 from 2025-02-15 to 2025-03-01",
        "150 from 2025-02-15 to 2025-03-01",
      ]);
      yield* World.liveThrough("2025-03-01");
      const ended = yield* Database.use(({ read }) => read.query.services.findMany({ where: { customerId: id } }));
      assert.deepStrictEqual(Array.map(ended, Struct.get("status")), ["terminated", "terminated"]);
      // It says nothing of its own.
      assert.strictEqual(yield* World.mailsOf("ServiceEnded"), 1);
      assert.deepStrictEqual(yield* linesOf(id), []);
    }),
  );

  test.effect("reminds of itself once before that, and again if staff move the day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const trial = yield* World.addProduct({ prices: { monthly: 0 }, values: { termDays: 14 } });
      const service = yield* World.running(id, trial);
      const cancelled = yield* World.running(id, trial);
      yield* World.onAccount(
        id,
        Endings.request(cancelled.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      // Whoever gets something for two days has just read when it ends.
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 0 }, values: { termDays: 2 } }));
      yield* World.liveThrough("2025-01-25");
      assert.strictEqual(yield* World.mailsOf("LastDayAhead"), 0);
      yield* World.liveThrough("2025-01-26");
      assert.strictEqual(yield* World.mailsOf("LastDayAhead"), 1);
      yield* World.liveThrough("2025-01-27");
      yield* edit(id, service.id, () => ({ endsOn: "2025-02-10" }));
      yield* World.liveThrough("2025-02-06");
      assert.strictEqual(yield* World.mailsOf("LastDayAhead"), 1);
      yield* World.liveThrough("2025-02-07");
      assert.strictEqual(yield* World.mailsOf("LastDayAhead"), 2);
    }),
  );

  test.effect("loses it when a trial is changed to a product without one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const trial = yield* World.addProduct({ prices: { monthly: 0 }, values: { termDays: 14 } });
      const real = yield* monthly({ periods: 12 });
      yield* World.makeExchangeable(trial, real);
      const service = yield* World.running(id, trial);
      World.isWith(service, { endsOn: "2025-01-29" });
      const invoice = yield* World.onAccount(
        id,
        Upgrades.order(service.id, { productId: real, cycle: "monthly", choices: [], quantity: 1 }),
      );
      assert(invoice !== undefined);
      World.isWith(yield* World.serviceNow(service.id), { endsOn: "2025-01-29" });
      yield* World.pay(invoice, "upgrade");
      World.isWith(yield* World.serviceNow(service.id), { endsOn: null, completesOn: "2026-01-15" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A service of which staff know better", (test) => {
  test.effect("is spared up to a day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* monthly({}));
      yield* edit(id, service.id, () => ({ spareUntil: "2025-02-25", subscription: "I-42" }));
      yield* World.liveThrough("2025-02-25");
      World.isWith(yield* World.serviceNow(service.id), { status: "active", subscription: "I-42" });
      yield* World.liveThrough("2025-02-26");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
    }),
  );

  test.effect("keeps how its customer likes to pay, as long as everything on an invoice agrees", () =>
    Effect.gen(function* () {
      yield* Payments.saveGateway({
        name: "banktransfer",
        enabled: true,
        settings: World.bankAccount,
      });
      const { id } = yield* World.addCustomer();
      const plan = yield* monthly({});
      const orderBy = (gateway: "banktransfer" | "stripe") =>
        World.onAccount(
          id,
          Orders.place({
            cart: {
              products: [World.cartProduct(plan)],
              domains: [],
              renewals: [],
              renewedServices: [],
              promotion: null,
            },
            registrant: null,
            gateway,
            notes: "",
            referrer: null,
          }),
        );
      const { invoice } = yield* orderBy("stripe");
      yield* World.pay(invoice, "one");
      yield* World.work;
      yield* World.liveThrough("2025-02-10");
      const [renewal] = yield* World.unpaid(id);
      World.isWith(renewal, { gateway: "stripe" });
      yield* payAll(id);
      yield* World.pay((yield* orderBy("banktransfer")).invoice, "two");
      yield* World.work;
      yield* World.liveThrough("2025-03-05");
      const [together] = yield* World.unpaid(id);
      World.isWith(together, { gateway: null });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Billing by the day of registration", (test) => {
  test.effect("goes before the billing day of a product", () =>
    Effect.gen(function* () {
      yield* World.setRules({ billOnRegistrationDay: true });
      const { id } = yield* World.addCustomer("Ada", { createdAt: DateTime.makeUnsafe("2024-06-25T12:00:00Z") });
      const order = (product: ProductId) => World.running(id, product);
      World.isWith(yield* order(yield* monthly({ billingDay: 1 })), { nextDue: "2025-01-25", anchorDay: 25 });
      World.isWith(yield* order(yield* monthly({})), { nextDue: "2025-01-25", firstAmount: 323 });
    }),
  );
});
