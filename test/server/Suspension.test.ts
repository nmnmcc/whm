import { assert, layer } from "@effect/vitest";
import { Array, Effect, Order } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { StaffSuspension } from "#domain/Services";
import { Database } from "#server/database/Database";
import * as Provisioning from "#server/Provisioning";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

interface Held {
  readonly customerId: CustomerId;
  readonly id: ServiceId;
}

/** Has staff do something with a service, and says what is refused. */
const doing = ({ customerId, id }: Held, work: Parameters<typeof Provisioning.work>[1]) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const there = yield* read.query.admins.findFirst({ columns: { id: true } });
    const admin = there?.id ?? (yield* Desk.addAdmin("Ada"));
    const answer = yield* Desk.answerOf(Provisioning.work({ customerId, id }, work).pipe(Desk.asAdmin(admin)));
    yield* World.work;
    return answer;
  });

const suspend = (held: Held, terms: Partial<StaffSuspension>) => doing(held, World.suspending("Spam", terms));
const paused = { isBilled: false } as const;

/** What was invoiced for a service from which day, whether or not that is still to be paid. */
const billed = (id: ServiceId) =>
  Database.use(({ read }) =>
    read.query.invoiceItems.findMany({
      where: { serviceId: id, kind: "service", invoice: { status: { in: ["paid", "unpaid"] } } },
      columns: { periodStart: true },
      with: { invoice: { columns: { status: true } } },
    }),
  ).pipe(
    Effect.map((lines) =>
      Array.sort(
        Array.map(lines, ({ invoice, periodStart }) => `${periodStart} ${invoice?.status}`),
        Order.String,
      ),
    ),
  );

const monthly = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  return yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
});

/** A service with an add-on, both paid until 15 February. */
const withBackups = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const backups = yield* World.addAddon(plan, 300, 0);
  const service = yield* World.running(customerId, plan, {
    products: [{ ...World.cartProduct(plan), addons: [{ productId: backups, quantity: 1 }] }],
  });
  const { read } = yield* Database;
  const [addon] = yield* read.query.services.findMany({ where: { parentId: service.id } });
  assert.isDefined(addon);
  return { service, addon };
});

layer(World.layer, { buildPerTest: true })("A service that staff suspend", (test) => {
  test.effect("runs again by itself on the day that they have set", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      assert.strictEqual(yield* suspend(service, { resumesOn: World.begin }), "resumption_too_early");
      const resumesOn = CalendarDate.make("2025-01-20");
      assert.strictEqual(yield* suspend(service, { resumesOn, remark: "4,200 mails in the queue" }), "done");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended", resumesOn });

      yield* World.liveThrough("2025-01-19");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* World.liveThrough("2025-01-20");
      World.isWith(yield* World.serviceNow(service.id), {
        status: "active",
        suspension: null,
        suspendedOn: null,
        suspensionRemark: "",
        resumesOn: null,
        // It was billed as usual, so its days are the same.
        nextDue: "2025-02-15",
      });
      assert.strictEqual(yield* World.mailsOf("ServiceSuspended"), 1);
      assert.strictEqual(yield* World.mailsOf("ServiceUnsuspended"), 1);
    }),
  );

  test.effect("is suspended without a mail if they say so", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      yield* suspend(service, { isMailed: false });
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      assert.strictEqual(yield* World.mailsOf("ServiceSuspended"), 0);
    }),
  );

  test.effect("is not billed for the time in which it stands still, and has as much left afterwards as before", () =>
    Effect.gen(function* () {
      const { addon, service } = yield* withBackups;
      yield* World.liveThrough("2025-02-01");
      const first = "2025-01-15 paid";
      for (const { id } of [service, addon]) {
        assert.deepStrictEqual(yield* billed(id), [first, "2025-02-15 unpaid"]);
      }

      yield* World.setDay("2025-02-05");
      assert.strictEqual(yield* suspend(service, paused), "done");
      assert.isEmpty(yield* World.unpaid(service.customerId));
      for (const day of ["2025-02-15", "2025-02-16", "2025-02-18", "2025-03-01"]) yield* World.liveThrough(day);
      for (const { id } of [service, addon]) assert.deepStrictEqual(yield* billed(id), [first]);

      yield* World.setDay("2025-03-07");
      assert.strictEqual(yield* doing(service, { _tag: "Unsuspend" }), "done");
      const goesOn = { status: "active", billingPausedOn: null, nextDue: "2025-03-17", anchorDay: 17 };
      for (const { id } of [service, addon]) World.isWith(yield* World.serviceNow(id), goesOn);
      yield* World.liveThrough("2025-03-07");
      for (const { id } of [service, addon]) assert.deepStrictEqual(yield* billed(id), [first, "2025-03-17 unpaid"]);
    }),
  );

  test.effect("moves an add-on by each day once, if that stood still before its service did", () =>
    Effect.gen(function* () {
      const { addon, service } = yield* withBackups;
      yield* World.setDay("2025-01-20");
      yield* suspend(addon, paused);
      yield* World.setDay("2025-01-25");
      yield* suspend(service, paused);
      yield* World.setDay("2025-01-30");
      yield* doing(addon, { _tag: "Unsuspend" });
      yield* World.setDay("2025-02-04");
      yield* doing(service, { _tag: "Unsuspend" });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-25" });
      World.isWith(yield* World.serviceNow(addon.id), { nextDue: "2025-03-02" });
    }),
  );

  test.effect("keeps the day since which it stands still when they change their mind about the rest", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      yield* World.setDay("2025-01-20");
      yield* suspend(service, paused);
      yield* World.setDay("2025-01-25");
      yield* suspend(service, { ...paused, remark: "Has written to us" });
      World.isWith(yield* World.serviceNow(service.id), { billingPausedOn: "2025-01-20", suspendedOn: "2025-01-20" });
      yield* World.setDay("2025-01-30");
      // From now on it is billed, though still suspended.
      yield* suspend(service, {});
      World.isWith(yield* World.serviceNow(service.id), {
        status: "suspended",
        billingPausedOn: null,
        nextDue: "2025-02-25",
      });
    }),
  );

  test.effect("cannot stand still before anything was paid for it", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "order" });
      yield* World.order(customerId, { products: [World.cartProduct(productId)] });
      yield* World.work;
      const { read } = yield* Database;
      const [service] = yield* read.query.services.findMany({ where: { customerId } });
      assert.isDefined(service);
      assert.strictEqual(yield* suspend(service, paused), "first_invoice_unpaid");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      assert.strictEqual(yield* suspend(service, {}), "done");
    }),
  );
});
