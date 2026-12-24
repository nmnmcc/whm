import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Order, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { ServiceId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import type { Leniency } from "#domain/Services";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as ServiceCourse from "#server/ServiceCourse";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** Whoever looks at the page. */
const reader = Effect.gen(function* () {
  const { read } = yield* Database;
  const there = yield* read.query.admins.findFirst({ where: { name: "Reader" }, columns: { id: true } });
  return there?.id ?? (yield* Desk.addAdmin("Reader"));
});

const courseOf = Effect.fnUntraced(function* (id: ServiceId) {
  const who = yield* reader;
  const { customerId } = yield* inquiry(Services.subjectOf(id));
  return yield* inquiry(ofAccount(customerId)(ServiceCourse.of(id))).pipe(Desk.asAdmin(who));
});

/** What was done about it and what is ahead, in the order of the days. */
const stepsOf = (id: ServiceId) =>
  Effect.map(courseOf(id), ({ steps }) =>
    Array.sort(
      Array.map(steps, ({ kind, on }) => `${on} ${kind}`),
      Order.String,
    ),
  );

const spare = (id: ServiceId, leniency: Partial<Leniency>) =>
  operation(
    Services.withOwnerOf(id)(
      Services.spare(id, { overdueExempt: false, spareUntil: null, remindsWhileSpared: true, ...leniency }),
    ),
  );

const running = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  return yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
});

layer(Post.layer, { buildPerTest: true })("The course of a service", (test) => {
  test.effect("does not say of a service that nobody has paid for that it is paid until some day", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.order(customerId, { products: [World.cartProduct(productId)] });
      const { read } = yield* Database;
      const { id } = yield* known(read.query.services.findFirst({ where: { customerId } }));
      World.isWith(yield* courseOf(id), { paidUntil: null, invoices: 1 });
    }),
  );

  test.effect("is what the daily work then does if nobody pays", () =>
    Effect.gen(function* () {
      const { id } = yield* running;
      yield* World.setDay("2025-01-20");
      assert.deepStrictEqual(yield* stepsOf(id), [
        "2025-01-15 invoice",
        "2025-02-01 invoice",
        "2025-02-15 due",
        "2025-02-16 notice",
        "2025-02-18 suspension",
      ]);

      yield* World.liveThrough("2025-02-01");
      // The invoice is there now, and the period after it is next.
      assert.deepStrictEqual(yield* stepsOf(id), [
        "2025-02-01 invoice",
        "2025-02-15 due",
        "2025-02-16 notice",
        "2025-02-18 suspension",
        "2025-03-15 renewal",
      ]);
      World.isWith(yield* courseOf(id), { overdueSince: null, paidUntil: "2025-02-15", suspendAfter: 3 });

      yield* World.liveThrough("2025-02-16");
      World.isWith(yield* courseOf(id), { overdueSince: "2025-02-15", invoices: 2, suspendedBy: null });
      assert.deepStrictEqual(yield* stepsOf(id), [
        "2025-02-01 invoice",
        "2025-02-16 notice",
        "2025-02-18 notice",
        "2025-02-18 suspension",
        "2025-03-15 renewal",
      ]);
      World.isWith(yield* World.serviceNow(id), { status: "active" });

      yield* World.setRules({ terminateAfter: 30 });
      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(id), { status: "suspended" });
      const over = yield* courseOf(id);
      assert.strictEqual(over.paidUntil, "2025-02-15");
      assert.deepStrictEqual(over.suspendedBy, { kind: "system", name: null });
      assert.include(yield* stepsOf(id), "2025-03-17 termination");
    }),
  );

  test.effect("says what is charged by itself, and what a period costs with add-ons and taxes", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backups = yield* World.addAddon(plan, 300, 0);
      const { id } = yield* World.running(customerId, plan, {
        products: [{ ...World.cartProduct(plan), addons: [{ productId: backups, quantity: 1 }] }],
      });
      yield* World.addPayMethod(customerId);
      const { cost, steps, way } = yield* courseOf(id);
      assert.deepStrictEqual([cost?.total.amount, cost?.taxes.amount], [1560, 260]);
      assert.deepStrictEqual(way, { gateway: "stripe", method: { label: "4242", isEnded: false } });
      const charges = Array.filter(steps, ({ kind }) => kind === "charge" || kind === "due");
      assert.deepStrictEqual(
        Array.map(charges, ({ amount, kind, on }) => `${kind} ${on} ${amount?.amount}`),
        ["charge 2025-02-15 1560"],
      );
    }),
  );

  test.effect(
    "costs what its plan costs now, while the invoice ahead is for the plan that comes with the renewal",
    () =>
      Effect.gen(function* () {
        const { id: customerId } = yield* World.addCustomer();
        const small = yield* World.addProduct({ prices: { monthly: 1000 } });
        const big = yield* World.addProduct({ prices: { monthly: 3000 } });
        yield* World.makeExchangeable(small, big);
        const { id } = yield* World.running(customerId, small);
        const wanted = { productId: big, cycle: "monthly", quantity: 1, choices: [], starts: "renewal" } as const;
        yield* World.onAccount(customerId, Upgrades.decide(id, wanted));
        const { cost, steps } = yield* courseOf(id);
        assert.strictEqual(cost?.total.amount, 1000);
        assert.strictEqual(
          Array.findFirst(steps, ({ kind }) => kind === "due").pipe(Option.getOrThrow).amount?.amount,
          3000,
        );
      }),
  );

  test.effect("knows who has suspended it", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* running;
      const ada = yield* Desk.addAdmin("Ada");
      yield* Provisioning.work({ id, customerId }, World.suspending("Port scans")).pipe(Desk.asAdmin(ada));
      yield* World.work;
      assert.deepStrictEqual((yield* courseOf(id)).suspendedBy, { kind: "admin", name: "Ada" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A service that staff spare", (test) => {
  const notices = World.mailsOf("InvoiceOverdue");

  test.effect("runs until the day has passed, and its customer hears of it or not, as staff decide", () =>
    Effect.gen(function* () {
      const [told, quiet] = [yield* running, yield* running];
      const until = CalendarDate.make("2025-02-25");
      yield* World.liveThrough("2025-02-15");
      yield* spare(told.id, { spareUntil: until });
      yield* spare(quiet.id, { spareUntil: until, remindsWhileSpared: false });
      const notice = Array.findFirst((yield* courseOf(quiet.id)).steps, ({ kind }) => kind === "notice");
      assert.deepStrictEqual(Option.map(notice, Struct.get("on")), Option.some(CalendarDate.make("2025-02-26")));

      for (const day of ["2025-02-16", "2025-02-18", "2025-02-22"]) yield* World.liveThrough(day);
      // All three are about the one of whom the customer is told.
      assert.strictEqual(yield* notices, 3);
      yield* World.liveThrough(until);
      for (const { id } of [told, quiet]) World.isWith(yield* World.serviceNow(id), { status: "active" });
      yield* World.liveThrough("2025-02-26");
      for (const { id } of [told, quiet]) World.isWith(yield* World.serviceNow(id), { status: "suspended" });
      // What was not said before is said once.
      assert.strictEqual(yield* notices, 4);
    }),
  );

  test.effect("is spared with its add-ons, and other things on the invoice are not", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backups = yield* World.addAddon(plan, 300, 0);
      const site = yield* World.running(customerId, plan, {
        products: [{ ...World.cartProduct(plan), addons: [{ productId: backups, quantity: 1 }] }],
      });
      const other = yield* World.running(customerId, plan);
      yield* spare(site.id, { spareUntil: CalendarDate.make("2025-03-31"), remindsWhileSpared: false });
      const [addon] = yield* inquiry(Services.addonsOf(site.id));
      World.isWith(addon, { spareUntil: "2025-03-31", remindsWhileSpared: false });
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-16");
      const invoices = Array.map(yield* World.unpaid(customerId), Struct.get("id"));
      const sent = yield* notices;
      assert.strictEqual(sent, 1, `for ${invoices.length} invoices`);
      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(site.id), { status: "active" });
      World.isWith(yield* World.serviceNow(other.id), { status: "suspended" });
    }),
  );
});
