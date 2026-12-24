import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Record, Stream, String, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { ServiceId } from "#domain/Ids";
import type { ServiceCountsFilter, ServicesInFile, StaffServiceFilter } from "#domain/Services";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Exports from "#server/Exports";
import * as Failures from "#server/Failures";
import { inquiry, known, operation } from "#server/Operation";
import * as ServiceList from "#server/ServiceList";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

const prices = { monthly: 1000 } as const;

const listed = (filter: StaffServiceFilter) => Effect.map(inquiry(ServiceList.list(filter)), ({ entries }) => entries);

const idsIn = (filter: StaffServiceFilter) => Effect.map(listed(filter), Array.map(Struct.get("id")));

const nextOf = (id: ServiceId) =>
  Effect.gen(function* () {
    const found = Array.findFirst(yield* listed({}), (entry) => entry.id === id);
    return Struct.pick(yield* Effect.fromOption(found), ["hasFailed", "overdueSince", "status", "stopsOn"]);
  });

/** What is counted of each part, but for what has nothing in it. */
const counted = (filter: ServiceCountsFilter = {}) =>
  Effect.map(
    inquiry(ServiceList.counts(filter)),
    Record.filter((count) => count > 0),
  );

/** What each part has, which must be as much as is counted. */
const inParts = Effect.gen(function* () {
  const counts = yield* counted();
  for (const status of ["pending", "failed", "suspending", "suspended", "ending"] as const)
    assert.lengthOf(yield* listed({ status }), counts[status] ?? 0, status);
  return counts;
});

/** How many services are in a file. */
const lines = (which: ServicesInFile) =>
  Effect.gen(function* () {
    const { content } = yield* inquiry(Exports.ofServices(which, { language: "en", timeZone: null }));
    const text = yield* content.pipe(Stream.decodeText, Stream.mkString);
    return Array.drop(Array.filter(String.split(text, "\r\n"), String.isNonEmpty), 1).length;
  });

const change = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id))));

layer(World.layer, { buildPerTest: true })("The list of services", (test) => {
  test.effect("says of what is unpaid when the daily work suspends it, and then when it ends it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ terminateAfter: 12 });
      const plan = yield* World.addProduct({ prices });
      const service = yield* World.running((yield* World.addCustomer("Ada")).id, plan);
      const { id: spared } = yield* World.addCustomer("Grace", { overdueExempt: true });
      const exempt = yield* World.running(spared, plan);
      const well = { hasFailed: false, overdueSince: null, status: "active", stopsOn: null } as const;
      // Its invoice is written and not due yet.
      yield* World.liveThrough("2025-02-10");
      assert.deepStrictEqual(yield* nextOf(service.id), well);
      assert.deepStrictEqual(yield* inParts, { all: 2 });

      yield* World.liveThrough("2025-02-16");
      const overdueSince = CalendarDate.make("2025-02-15");
      const stopsOn = CalendarDate.make("2025-02-18");
      assert.deepStrictEqual(yield* nextOf(service.id), { ...well, overdueSince, stopsOn });
      assert.deepStrictEqual(yield* nextOf(exempt.id), { ...well, overdueSince });
      assert.deepStrictEqual(yield* inParts, { all: 2, suspending: 1 });

      yield* World.liveThrough("2025-02-17");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      yield* World.liveThrough(stopsOn);
      const endsOn = CalendarDate.make("2025-02-27");
      assert.deepStrictEqual(yield* nextOf(service.id), {
        ...well,
        overdueSince,
        status: "suspended",
        stopsOn: endsOn,
      });
      assert.deepStrictEqual(yield* inParts, { all: 2, suspended: 1, ending: 1 });

      yield* World.liveThrough(endsOn);
      assert.deepStrictEqual(yield* nextOf(service.id), { ...well, status: "terminated" });
      assert.deepStrictEqual(yield* inParts, { all: 2 });
    }),
  );

  test.effect("says it too of a service that does not run without what was added to it", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices });
      const { id: customerId } = yield* World.addCustomer();
      const license = yield* World.addAddon(plan, 500, 0, "monthly", { suspendsParent: true });
      const addons = [{ productId: license, quantity: 1 }];
      const service = yield* World.running(customerId, plan, { products: [{ ...World.cartProduct(plan), addons }] });
      // Staff let the service itself go on in any case.
      yield* change(service.id, { overdueExempt: true });
      yield* World.liveThrough("2025-02-16");
      const stopsOn = CalendarDate.make("2025-02-18");
      World.isWith(yield* nextOf(service.id), { status: "active", stopsOn });
      assert.deepStrictEqual(yield* inParts, { all: 2, suspending: 2 });
      yield* World.liveThrough(stopsOn);
      World.isWith(yield* nextOf(service.id), { status: "suspended" });
    }),
  );

  test.effect("says when something ends that has a last day, or that is to be cancelled", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices });
      const { id: customerId } = yield* World.addCustomer();
      const limited = yield* World.running(customerId, plan);
      const unwanted = yield* World.running(customerId, plan);
      const endsOn = CalendarDate.make("2025-01-31");
      yield* change(limited.id, { endsOn });
      yield* World.onAccount(
        customerId,
        Services.requestCancellation(unwanted.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      World.isWith(yield* nextOf(limited.id), { status: "active", stopsOn: endsOn });
      World.isWith(yield* nextOf(unwanted.id), { status: "active", stopsOn: CalendarDate.make("2025-02-15") });
      assert.deepStrictEqual(yield* inParts, { all: 2, ending: 2 });
    }),
  );

  test.effect("keeps those apart that their panels could not set up from those that wait for something else", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices });
      const { id: customerId } = yield* World.addCustomer();
      yield* World.order(customerId, { products: [World.cartProduct(plan), World.cartProduct(plan)] });
      const [first, second] = yield* idsIn({ status: "pending" });
      const failed = yield* known(Effect.succeed(first));
      const waiting = yield* known(Effect.succeed(second));
      yield* operation(
        Failures.record({ _tag: "Provision", serviceId: failed, work: "create" }, "ada.example", {
          _tag: "Elsewhere",
          detail: "No answer.",
        }),
      );
      assert.deepStrictEqual(yield* inParts, { all: 2, pending: 1, failed: 1 });
      assert.deepStrictEqual(yield* idsIn({ status: "failed" }), [failed]);
      assert.deepStrictEqual(yield* idsIn({ status: "pending" }), [waiting]);
      World.isWith(yield* nextOf(failed), { hasFailed: true, status: "pending" });
      World.isWith(yield* nextOf(waiting), { hasFailed: false, status: "pending" });
    }),
  );

  test.effect("is narrowed down by whose they are, by product and by cycle, and goes into a file like that", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { ...prices, annually: 9000 } });
      const other = yield* World.addProduct({ prices });
      const { id: lena } = yield* World.addCustomer("Lena Schmidt");
      const { id: ada } = yield* World.addCustomer("Ada Lovelace", { company: "Engines Ltd" });
      const yearly = yield* World.running(lena, plan, {}, "annually");
      const hers = yield* World.running(lena, other);
      const site = World.cartDomain("engines.com");
      const engine = yield* World.running(ada, plan, {
        products: [{ ...World.cartProduct(plan), domain: site.name }],
        domains: [site],
      });
      assert.deepStrictEqual(yield* idsIn({ search: "schmidt" }), [hers.id, yearly.id]);
      assert.deepStrictEqual(yield* idsIn({ search: "engines ltd" }), [engine.id]);
      assert.deepStrictEqual(yield* idsIn({ search: "ENGINES.com" }), [engine.id]);
      assert.deepStrictEqual(yield* idsIn({ search: engine.username }), [engine.id]);
      assert.deepStrictEqual(yield* idsIn({ cycle: "annually" }), [yearly.id]);
      assert.deepStrictEqual(yield* idsIn({ productId: plan, search: "ada" }), [engine.id]);
      assert.deepStrictEqual(yield* counted({ search: "schmidt" }), { all: 2 });

      assert.strictEqual(yield* lines({}), 3);
      assert.strictEqual(yield* lines({ search: "schmidt" }), 2);
      assert.strictEqual(yield* lines({ services: [hers.id, engine.id] }), 2);
      assert.strictEqual(yield* lines({ services: [hers.id, engine.id], search: "ada" }), 1);
    }),
  );
});
