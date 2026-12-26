import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Exit, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CustomerId, ServiceId } from "#domain/Ids";
import { Quantity, type Scheme, UnitPrice, type UsagePrices } from "#domain/Metering";
import * as Rate from "#domain/Rate";
import type { Usage as UseOfServer } from "#domain/Services";
import { CurrencyCode } from "#domain/Text";
import type { Metric } from "#domain/Vocabulary";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Erasure from "#server/Erasure";
import * as Health from "#server/Health";
import type { Item } from "#server/Invoices";
import * as Metering from "#server/Metering";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnServices from "#server/OwnServices";
import * as Provisioning from "#server/Provisioning";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";
import * as Usage from "#server/Usage";
import * as UsagePricing from "#server/UsagePrices";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** What a panel says that tells only some of it. */
const told = (usage: Partial<UseOfServer>): UseOfServer => ({
  diskMegabytes: null,
  diskLimit: null,
  trafficMegabytes: null,
  trafficLimit: null,
  ...usage,
});

const megabytes = (gigabytes: number) => gigabytes * 1024;

/** A price for each gigabyte in cents, from as many gigabytes on. */
const price = (
  metric: Metric,
  included: number,
  steps: Array.NonEmptyReadonlyArray<readonly [number, number]>,
  scheme: Scheme = "graduated",
): UsagePrices => ({
  disk: null,
  traffic: null,
  [metric]: {
    included: Quantity.make(included * 1000),
    scheme,
    steps: Array.map(steps, ([from, cents]) => ({
      from: Quantity.make(from * 1000),
      prices: { [World.usd]: UnitPrice.make(cents * 10_000) },
    })),
  },
});

const traffic = price("traffic", 1000, [
  [0, 5],
  [1200, 3],
]);

type Machine = { readonly customerId: CustomerId; readonly id: ServiceId };

/** Asks the panel on a day after it has told what a counter shows, in gigabytes. */
const counts = Effect.fnUntraced(function* (machine: Machine, day: string, gigabytes: number) {
  yield* World.setDay(day);
  yield* World.tellUse(machine.id, { trafficMegabytes: megabytes(gigabytes) });
  yield* Provisioning.measure(machine);
});

const useOf = ({ customerId, id }: Machine) => inquiry(ofAccount(customerId)(Metering.overview(id)));

const isUse = ({ kind }: Pick<Item, "kind">) => kind === "usage";

/** The first unpaid invoice of a customer that bills what was used, with its line for that. */
const usageInvoice = (customerId: CustomerId) =>
  Effect.flatMap(World.unpaid(customerId), (invoices) =>
    Effect.fromOption(
      Array.head(
        Array.flatMap(invoices, (invoice) =>
          Array.map(Array.filter(invoice.items, isUse), (line) => ({ ...invoice, line })),
        ),
      ),
    ),
  );

/** What the lines for use on the unpaid invoices of a customer come to. */
const billed = (customerId: CustomerId) =>
  Effect.map(World.unpaid(customerId), (invoices) =>
    Array.flatMap(invoices, ({ items }) =>
      Array.flatMap(items, ({ amount, kind }): ReadonlyArray<number> => (kind === "usage" ? [amount] : [])),
    ),
  );

const serverOf = (id: ServiceId) =>
  Effect.flatMap(World.serviceNow(id), ({ serverId }) => Effect.fromNullishOr(serverId));

const unknownThere = new ModuleError({ reason: "Refused", detail: "There is no such machine." });

/** Whether the database itself refuses a change, however it is asked for. */
const isRefused = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.exit(operation(change)), Exit.isFailure);

layer(World.layer, { buildPerTest: true })("What is paid for by how much of it is used", (test) => {
  test.effect("is invoiced once after the month, with how the sum comes about", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-05");
      const machine = yield* World.meteredMachine(traffic);
      yield* counts(machine, "2025-03-10", 700);
      // The same answer again, and one after the counter has begun anew.
      yield* counts(machine, "2025-03-10", 700);
      yield* counts(machine, "2025-03-20", 1000);
      yield* counts(machine, "2025-03-25", 250);
      const { cost, past, running } = yield* useOf(machine);
      assert.deepStrictEqual(cost, World.dollars(1150));
      assert.isEmpty(past);
      World.isWith(running[0], { metric: "traffic", from: "2025-03-05" });
      World.isWith(running[0]?.statement, { used: 1_250_000, included: 1_000_000 });
      World.isWith(
        yield* inquiry(
          ofAccount(machine.customerId)(
            OwnServices.view(World.contactOf(machine.customerId, ["services"]), machine.id),
          ),
        ),
        { isMetered: true },
      );

      yield* World.liveThrough("2025-03-31");
      assert.isEmpty(yield* billed(machine.customerId));
      yield* World.liveThrough("2025-04-01");
      yield* World.liveThrough("2025-04-01");
      yield* World.liveThrough("2025-04-02");
      assert.deepStrictEqual(yield* billed(machine.customerId), [1150]);
      const invoice = yield* usageInvoice(machine.customerId);
      World.isWith(invoice, { total: 1150, dueOn: "2025-04-15", owed: true });
      World.isWith(invoice.line, {
        description: Array.join(
          [
            "Traffic: Plan 1 – example.com (5–31 Mar 2025)",
            "Used: 1,250 GB, included: 1,000 GB",
            "200 GB × US$0.05 = US$10.00",
            "50 GB × US$0.03 = US$1.50",
          ],
          "\n· ",
        ),
        periodStart: "2025-03-05",
        periodEnd: "2025-04-01",
      });
      const later = yield* useOf(machine);
      assert.deepStrictEqual(later.cost, World.dollars(0));
      World.isWith(later.past[0], { from: "2025-03-05", until: "2025-03-31" });
      World.isWith(later.past[0]?.invoice ?? undefined, { id: invoice.id });
    }),
  );

  test.effect("is counted in the month after if it is told of late, and never in two", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-30", 10);
      yield* World.liveThrough("2025-04-01");
      // Whoever asked on the last evening gets the answer after the month was closed.
      yield* counts(machine, "2025-03-31", 13);
      assert.deepStrictEqual((yield* useOf(machine)).past[0]?.cost, World.dollars(1000));
      yield* World.setDay("2025-04-01");
      assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(300));
      yield* World.liveThrough("2025-05-01");
      assert.deepStrictEqual(yield* billed(machine.customerId), [1000, 300]);
    }),
  );

  test.effect("is counted and billed once, whatever happens at the same time", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-30", 10);
      yield* World.setDay("2025-04-01");
      yield* World.tellUse(machine.id, { trafficMegabytes: megabytes(17) });
      const { customerId, id } = machine;
      yield* Effect.all(
        [
          ...Array.replicate(Provisioning.measure(machine), 5),
          ...Array.replicate(World.onAccount(customerId, Metering.beginMonth(id)), 3),
          ...Array.replicate(World.onAccount(customerId, Renewals.invoice), 3),
        ],
        { concurrency: "unbounded", discard: true },
      );
      yield* World.onAccount(customerId, Renewals.invoice);
      assert.deepStrictEqual(yield* billed(customerId), [1000]);
      assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(700));
    }),
  );

  test.effect("is told by the next answer if the panel was silent, and the staff see that it was", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      const serverId = yield* serverOf(machine.id);
      const findings = Effect.map(inquiry(Health.state), ({ findings: found }) =>
        Array.filter(found, ({ _tag }) => _tag === "UseUnknown"),
      );
      yield* counts(machine, "2025-03-02", 10);
      assert.isEmpty(yield* findings);

      yield* World.setDay("2025-03-03");
      yield* World.tellUse(machine.id, World.unreachable);
      // The work is tried again, as the panel may be back soon.
      World.isWith(yield* Effect.flip(Usage.readServer(serverId)), { reason: "Unreachable" });
      yield* World.setDay("2025-03-05");
      yield* Effect.flip(Usage.readServer(serverId));
      const silence = yield* inquiry(Usage.silence(machine.id));
      World.isWith(silence?.trouble, { _tag: "Elsewhere", detail: "No answer." });
      assert.strictEqual(silence?.since.pipe(DateTime.formatIsoDateUtc), "2025-03-03");
      assert.deepStrictEqual(yield* findings, [{ _tag: "UseUnknown", services: 1 }]);

      yield* World.tellUse(machine.id, { trafficMegabytes: megabytes(25) });
      yield* Usage.readServer(serverId);
      assert.isNull(yield* inquiry(Usage.silence(machine.id)));
      assert.isEmpty(yield* findings);
      assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(2500));
    }),
  );

  test.effect("does not stop for one account that its panel refuses to tell of", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      const { productId } = yield* World.serviceNow(machine.id);
      const other = yield* World.addCustomer("Lena");
      const second = yield* World.running(other.id, yield* Effect.fromNullishOr(productId));
      yield* World.tellUse(machine.id, unknownThere);
      yield* World.tellUse(second.id, { trafficMegabytes: megabytes(4) });
      yield* Usage.readServer(yield* serverOf(machine.id));
      assert.isNotNull(yield* inquiry(Usage.silence(machine.id)));
      assert.deepStrictEqual((yield* useOf({ customerId: other.id, id: second.id })).cost, World.dollars(400));
    }),
  );

  test.effect("is paid for by the day if it is there at a time", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-02");
      // 31 cents for each gigabyte in a whole month.
      const machine = yield* World.meteredMachine(price("disk", 10, [[0, 31]]));
      const fills = Effect.fnUntraced(function* (day: string, gigabytes: number) {
        yield* World.setDay(day);
        yield* World.tellUse(machine.id, { diskMegabytes: megabytes(gigabytes) });
        yield* Provisioning.measure(machine);
      });
      yield* fills("2025-03-10", 50);
      yield* fills("2025-03-10", 20);
      yield* fills("2025-03-20", 40);
      yield* World.liveThrough("2025-04-01");
      const invoice = yield* usageInvoice(machine.customerId);
      // 20 GB more than included on average, for 30 of 31 days.
      World.isWith(invoice.line, {
        amount: 600,
        description: Array.join(
          [
            "Disk space: Plan 1 – example.com (2–31 Mar 2025)",
            "Average of the days: 30 GB, included: 10 GB",
            "20 GB × US$0.31 × 30/31 of the month = US$6.00",
          ],
          "\n· ",
        ),
      });
    }),
  );

  test.effect("is counted for each plan of a month on its own, with a part of what each includes", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const { customerId, id } = yield* World.meteredMachine(price("traffic", 310, [[0, 100]]));
      const bigger = yield* World.addProduct({
        prices: { monthly: 2000 },
        values: { module: World.container.name, moduleSettings: World.container.settings },
      });
      yield* operation(UsagePricing.save(bigger, price("traffic", 3100, [[0, 50]])));
      yield* counts({ customerId, id }, "2025-03-10", 150);
      yield* World.setDay("2025-03-11");
      yield* World.onAccount(customerId, Services.update(id, { productId: bigger, quantity: 2 }));
      yield* counts({ customerId, id }, "2025-03-31", 150 + 4300);
      yield* World.liveThrough("2025-04-01");
      // Ten days with 100 of 310 GB, then 21 days with two times 2,100 GB.
      assert.deepStrictEqual(yield* billed(customerId), [5000, 5000]);
      World.isWith((yield* useOf({ customerId, id })).running[0]?.statement, { included: 6_200_000 });
    }),
  );

  test.effect(
    "begins to cost with the next month if its product did not before, and new prices hold from then on",
    () =>
      Effect.gen(function* () {
        yield* World.setDay("2025-03-10");
        const machine = yield* World.runningMachine;
        const { productId } = yield* World.serviceNow(machine.id);
        const product = yield* Effect.fromNullishOr(productId);
        yield* operation(UsagePricing.save(product, price("traffic", 0, [[0, 100]])));
        yield* counts(machine, "2025-03-20", 100);
        assert.isEmpty((yield* useOf(machine)).running);
        yield* World.liveThrough("2025-04-01");
        yield* counts(machine, "2025-04-02", 103);
        assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(300));

        yield* operation(UsagePricing.save(product, price("traffic", 0, [[0, 200]])));
        assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(300));
        yield* World.liveThrough("2025-05-01");
        yield* counts(machine, "2025-05-02", 104);
        assert.deepStrictEqual((yield* useOf(machine)).cost, World.dollars(200));
        // What costs nothing any more is counted until the month is over.
        yield* operation(UsagePricing.save(product, { disk: null, traffic: null }));
        yield* World.liveThrough("2025-06-01");
        yield* counts(machine, "2025-06-02", 500);
        assert.deepStrictEqual(yield* billed(machine.customerId), [300, 200]);
        assert.isEmpty((yield* useOf(machine)).running);
      }),
  );

  test.effect("is asked for a last time when the service ends, and is owed for then", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-05", 10);
      yield* World.setDay("2025-03-08");
      yield* World.tellUse(machine.id, { trafficMegabytes: megabytes(12) });
      yield* Provisioning.terminate(machine, "asked");
      const { past, running } = yield* useOf(machine);
      assert.isEmpty(running);
      World.isWith(past[0], { from: "2025-03-01", until: "2025-03-08", invoice: null });
      yield* World.liveThrough("2025-03-09");
      assert.deepStrictEqual(yield* billed(machine.customerId), [1200]);
      assert.strictEqual(
        yield* answerOf(
          World.onAccount(machine.customerId, Services.reportUsage(machine.id, told({ trafficMegabytes: 1 }))),
        ),
        "service_not_active",
      );
    }),
  );

  test.effect("is not deleted before its panel has told what it used, unless that knows nothing of it", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* World.tellUse(machine.id, World.unreachable);
      World.isWith(yield* Effect.flip(Provisioning.terminate(machine, "asked")), { reason: "Unreachable" });
      assert.strictEqual((yield* World.serviceNow(machine.id)).status, "active");
      yield* World.tellUse(machine.id, unknownThere);
      yield* Provisioning.terminate(machine, "asked");
      assert.strictEqual((yield* World.serviceNow(machine.id)).status, "terminated");
    }),
  );

  test.effect("is billed again if its line is withdrawn, and not if it is only waived", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-05", 10);
      yield* World.liveThrough("2025-04-01");
      const cancel = (time: "rebilled" | "waived") =>
        Effect.flatMap(usageInvoice(machine.customerId), ({ id }) =>
          operation(Billing.withOwnerOf(id)(Billing.cancel(id, { time, reason: "" }))),
        );
      yield* cancel("rebilled");
      assert.isEmpty(yield* billed(machine.customerId));
      yield* World.liveThrough("2025-04-02");
      assert.deepStrictEqual(yield* billed(machine.customerId), [1000]);
      yield* cancel("waived");
      yield* World.liveThrough("2025-04-03");
      assert.isEmpty(yield* billed(machine.customerId));
    }),
  );

  test.effect("has the discount of the customer in its price", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 5]]));
      const group = yield* World.addGroup("Friends", { discount: Rate.Rate.make(Rate.whole / 10) });
      const { customers } = tables;
      yield* operation(
        Writer.use((writer) =>
          writer.update(customers).set({ groupId: group.id }).where(eq(customers.id, machine.customerId)),
        ),
      );
      yield* counts(machine, "2025-03-05", 1001);
      const { running } = yield* useOf(machine);
      World.isWith(running[0]?.tariff.steps[0], { price: 45_000 });
      yield* World.liveThrough("2025-04-01");
      // 1,001 GB at 4.5 cents.
      assert.deepStrictEqual(yield* billed(machine.customerId), [4505]);
    }),
  );

  test.effect("suspends as any other debt does, from the day on which its invoice is due", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3, terminateAfter: null });
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-05", 10);
      yield* World.liveThrough("2025-04-01");
      // The service itself is paid for.
      yield* Effect.forEach(
        Array.filter(yield* World.unpaid(machine.customerId), ({ items }) =>
          Array.every(items, ({ kind }) => kind !== "usage"),
        ),
        (invoice) => World.pay(invoice, invoice.id),
      );
      const { dueOn } = yield* usageInvoice(machine.customerId);
      yield* World.liveThrough(CalendarDate.addDays(dueOn, 2));
      assert.strictEqual((yield* World.serviceNow(machine.id)).status, "active");
      yield* World.liveThrough(CalendarDate.addDays(dueOn, 3));
      assert.strictEqual((yield* World.serviceNow(machine.id)).status, "suspended");
      yield* World.pay(yield* usageInvoice(machine.customerId), "late");
      yield* World.work;
      assert.strictEqual((yield* World.serviceNow(machine.id)).status, "active");
    }),
  );

  test.effect("warns the customer at 80 and at 100 percent of what is included, each once in a month", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 100, [[0, 100]]));
      const warnings = World.Outside.use(({ mails }) =>
        Effect.map(
          Ref.get(mails),
          Array.flatMap((mail) => (mail._tag === "UsageWarning" ? [mail.percent] : [])),
        ),
      );
      yield* counts(machine, "2025-03-05", 79);
      assert.isEmpty(yield* warnings);
      yield* counts(machine, "2025-03-06", 81);
      yield* counts(machine, "2025-03-07", 85);
      yield* World.work;
      assert.deepStrictEqual(yield* warnings, [80]);
      yield* counts(machine, "2025-03-08", 100);
      yield* counts(machine, "2025-03-09", 200);
      yield* World.liveThrough("2025-04-01");
      assert.deepStrictEqual(yield* warnings, [80, 100]);
      // Whoever jumps over a warning gets the one that counts.
      yield* counts(machine, "2025-04-02", 400);
      yield* World.work;
      assert.deepStrictEqual(yield* warnings, [80, 100, 100]);
    }),
  );

  test.effect("costs no more than the customer has decided, who is only told of it unless it is to stop then", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      const { customerId, id } = machine;
      const status = Effect.map(World.serviceNow(id), Struct.get("status"));
      const limit = (dollars: number, stops: boolean) =>
        Effect.andThen(
          World.onAccount(customerId, Services.limitUsage(id, { amount: Amount.Amount.make(dollars * 100), stops })),
          World.work,
        );
      yield* limit(10, false);
      yield* counts(machine, "2025-03-02", 9);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("UsageLimitReached"), 0);
      yield* counts(machine, "2025-03-03", 11);
      yield* counts(machine, "2025-03-04", 12);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("UsageLimitReached"), 1);
      assert.strictEqual(yield* status, "active");

      // It is reached already when it is set.
      yield* limit(10, true);
      World.isWith(yield* World.serviceNow(id), { status: "suspended", suspension: { _tag: "Limit" } });
      assert.strictEqual(yield* World.mailsOf("ServiceSuspended"), 1);
      yield* limit(20, true);
      assert.strictEqual(yield* status, "active");
      yield* counts(machine, "2025-03-20", 20);
      yield* World.work;
      assert.strictEqual(yield* status, "suspended");
      yield* World.liveThrough("2025-03-31");
      assert.strictEqual(yield* status, "suspended");
      yield* World.liveThrough("2025-04-01");
      assert.strictEqual(yield* status, "active");
    }),
  );

  test.effect("is seen and limited by its owner alone", () =>
    Effect.gen(function* () {
      const { id } = yield* World.meteredMachine(traffic);
      const other = yield* World.addCustomer("Lena");
      const limit = { amount: Amount.Amount.make(100), stops: true };
      assert.strictEqual(yield* answerOf(useOf({ customerId: other.id, id })), "NotFound");
      assert.strictEqual(yield* answerOf(World.onAccount(other.id, Services.limitUsage(id, limit))), "NotFound");
      assert.isNull((yield* World.serviceNow(id)).usageLimit);
    }),
  );

  test.effect("needs a price in the default currency, from which the others follow", () =>
    Effect.gen(function* () {
      const euro = CurrencyCode.make("EUR");
      yield* operation(
        Writer.use((writer) => writer.insert(tables.currencies).values({ code: euro, decimals: 2, rate: 0.5 })),
      );
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const wrong: UsagePrices = {
        disk: null,
        traffic: {
          included: Quantity.make(0),
          scheme: "graduated",
          steps: [{ from: Quantity.make(0), prices: { [euro]: UnitPrice.make(100) } }],
        },
      };
      assert.strictEqual(yield* answerOf(operation(UsagePricing.save(product, wrong))), "usage_price_missing");
      yield* operation(UsagePricing.save(product, traffic));
      const [found] = yield* inquiry(UsagePricing.tariffsOf(product, euro));
      assert.deepStrictEqual(
        Array.map(found?.tariff.steps ?? [], ({ price: each }): number => each),
        [25_000, 15_000],
      );
    }),
  );

  test.effect("is let go with an account that is closed", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-05", 10);
      yield* World.onAccount(machine.customerId, Erasure.close(Erasure.wished));
      yield* World.liveThrough("2025-04-01");
      assert.isEmpty(yield* billed(machine.customerId));
    }),
  );

  test.effect("stays with whoever used it until it is paid for", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      const other = yield* World.addCustomer("Lena");
      yield* counts(machine, "2025-03-05", 10);
      yield* World.liveThrough("2025-04-01");
      assert.strictEqual(yield* answerOf(World.handOver(other.id, { services: [machine.id] })), "first_invoice_unpaid");
    }),
  );

  test.effect("cannot be changed once it is counted", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const machine = yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* counts(machine, "2025-03-05", 10);
      yield* World.liveThrough("2025-04-01");
      const { meters, usageDays } = tables;
      assert.isTrue(yield* isRefused(Writer.use((writer) => writer.update(usageDays).set({ amount: 1 }))));
      assert.isTrue(
        yield* isRefused(Writer.use((writer) => writer.update(meters).set({ amount: Amount.Amount.make(1) }))),
      );
      const { read } = yield* Database;
      const counted = yield* known(read.query.meters.findFirst({ where: { endsOn: { isNotNull: true } } }));
      // Nor can the same days be counted a second time.
      assert.isTrue(
        yield* isRefused(
          Writer.use((writer) =>
            writer
              .insert(meters)
              .values({ ...Struct.omit(counted, ["id"]), endsOn: null, statement: null, amount: null }),
          ),
        ),
      );
    }),
  );

  test.effect("is asked for every four hours, and once in the hour before a new day", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      yield* World.meteredMachine(price("traffic", 0, [[0, 100]]));
      yield* World.work;
      const orderReadings = yield* Usage.orderReadings;
      const orderedAt = Effect.fnUntraced(function* (time: string) {
        yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(`2025-03-02T${time}:00Z`)));
        yield* orderReadings;
        const waiting = Array.filter(yield* World.waiting, (task) => task === "usage");
        yield* World.work;
        return waiting.length;
      });
      const times = ["18:30", "19:00", "19:01", "22:59", "23:00", "23:59"];
      assert.deepStrictEqual(yield* Effect.forEach(times, orderedAt), [1, 1, 0, 0, 1, 0]);
    }),
  );
});
