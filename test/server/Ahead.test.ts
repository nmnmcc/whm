import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Record, Result, String } from "effect";

import { Amount } from "#domain/Amount";
import { addDays, CalendarDate } from "#domain/CalendarDate";
import type { DailyTask } from "#domain/DailyWork";
import type { HoldInput } from "#domain/Hold";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { PursuitStep } from "#domain/Pursuit";
import * as Billing from "#server/Billing";
import * as Holds from "#server/Holds";
import * as InvoiceList from "#server/InvoiceList";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, operation } from "#server/Operation";
import * as Simulation from "#server/Simulation";

import * as World from "../support/world.ts";

/** Which task of the daily work does what is said to come next. A domain ends without it. */
const tasks: Readonly<Record<Exclude<PursuitStep, "expiry">, ReadonlyArray<DailyTask>>> = {
  charge: ["charge"],
  reminder: ["remind"],
  notice: ["remind"],
  late_fee: ["late_fee"],
  suspension: ["suspend"],
  termination: ["terminate"],
  cancellation: ["give_up", "withdraw"],
};

const entryOf = (id: InvoiceId) =>
  Effect.gen(function* () {
    const { entries } = yield* inquiry(InvoiceList.list({}));
    return yield* known(Effect.succeed(Option.getOrUndefined(Array.findFirst(entries, (entry) => entry.id === id))));
  });

/** What the daily work has just done of all that it does about unpaid invoices. */
const done = Effect.map(World.dailyReport(), ({ entries: { entries } }) =>
  Array.intersection(
    Array.map(entries, ({ task }) => task),
    Array.flatten(Record.values(tasks)),
  ),
);

const first = CalendarDate.make("2025-02-01");

/** Goes through the days one by one. Each morning the list says what comes next, and in the evening that was true. */
const isKept = Effect.fnUntraced(function* (id: InvoiceId, days: number) {
  const steps = yield* Effect.forEach(
    Array.makeBy(days, (index) => addDays(first, index)),
    Effect.fnUntraced(function* (day) {
      yield* World.setDay(day);
      const { next } = yield* entryOf(id);
      yield* World.liveThrough(day);
      const did = yield* done;
      if (next === null || next.step === "expiry" || next.on > day) {
        assert.deepStrictEqual(did, [], `Nothing was said to come on ${day}`);
        return [];
      }
      assert.strictEqual(next.on, day);
      assert.isNotEmpty(Array.intersection(did, tasks[next.step]), `${next.step} was said to come on ${day}`);
      return [`${day} ${next.step}`];
    }),
  );
  return Array.flatten(steps);
});

/** An invoice for some work, which is due on the 10th of February. */
const invoiceFor = (customerId: CustomerId) =>
  World.onAccount(
    customerId,
    Effect.map(
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.make(1000), taxable: false }],
        due: CalendarDate.make("2025-02-10"),
      }),
      ({ id }) => id,
    ),
  );

layer(World.layer, { buildPerTest: true })("What comes next for an unpaid invoice", (test) => {
  test.effect("is what the daily work does about a renewal on that day, until the service is gone", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        chargeAgain: { every: 2, times: 2 },
        terminateAfter: 12,
        lateFee: { after: 5, fee: { _tag: "Fixed", amount: 250 }, minimum: null },
      });
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.addPayMethod(customerId, "empty");
      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(customerId);
      const { id } = yield* known(Effect.succeed(invoice));
      assert.deepStrictEqual((yield* entryOf(id)).way, {
        gateway: "stripe",
        method: { label: "4242", isEnded: false },
      });
      const { now: plan } = yield* inquiry(Simulation.simulateInvoice(id));
      const lived = yield* isKept(id, 30);
      assert.deepStrictEqual(lived, [
        "2025-02-08 reminder",
        "2025-02-15 charge",
        "2025-02-16 notice",
        "2025-02-17 charge",
        "2025-02-18 suspension",
        "2025-02-19 charge",
        "2025-02-20 late_fee",
        "2025-02-22 notice",
        "2025-02-27 termination",
      ]);

      // The plan of the first day was right about all of it. The list names only the gravest of what falls on one day.
      const [issued, ...planned] = plan;
      assert.deepStrictEqual(issued, { step: "invoice", on: first });
      assert.isEmpty(
        Array.difference(
          lived,
          Array.map(planned, ({ on, step }) => `${on} ${step}`),
        ),
      );
      assert.deepStrictEqual(
        Array.dedupe(Array.map(planned, ({ on }) => on)),
        Array.map(lived, (line) => CalendarDate.make(String.takeLeft(line, 10))),
      );
    }),
  );

  test.effect("is what the daily work does about one for something that is done, until it is given up", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelInvoicesAfter: 9 });
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId);
      assert.deepStrictEqual((yield* entryOf(id)).way, null);
      assert.deepStrictEqual(yield* isKept(id, 20), [
        "2025-02-03 reminder",
        "2025-02-11 notice",
        "2025-02-13 notice",
        "2025-02-17 notice",
        "2025-02-19 cancellation",
      ]);
    }),
  );

  test.effect("waits until a payment that is on its way should be there, and is nothing while others collect it", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId);
      const hold = (input: HoldInput) => operation(Billing.withOwnerOf(id)(Holds.put(id, input)));
      yield* World.setDay("2025-02-11");
      yield* hold({ _tag: "Payment", until: CalendarDate.make("2025-02-12") });
      const { now: plan } = yield* inquiry(Simulation.simulateInvoice(id));
      const lived = yield* isKept(id, 20);
      assert.deepStrictEqual(lived, ["2025-02-13 notice", "2025-02-17 notice"]);
      // Whoever simulates it hears the same.
      assert.deepStrictEqual(
        Array.filterMap(plan, ({ on, step }) =>
          step === "notice" ? Result.succeed(`${on} ${step}`) : Result.failVoid,
        ),
        lived,
      );
      yield* hold({ _tag: "Collections" });
      assert.isNull((yield* entryOf(id)).next);
    }),
  );

  test.effect("waits until the day on which a customer wants to pay has passed", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId);
      yield* World.setDay(first);
      const until = CalendarDate.make("2025-02-14");
      yield* operation(
        Billing.withOwnerOf(id)(Effect.flatMap(Ledger.invoiceOf(id), (invoice) => Holds.promise(invoice, until))),
      );
      const { now: plan } = yield* inquiry(Simulation.simulateInvoice(id));
      const lived = yield* isKept(id, 20);
      assert.deepStrictEqual(lived, ["2025-02-15 notice", "2025-02-17 notice"]);
      const [, ...planned] = plan;
      assert.deepStrictEqual(Array.dedupe(Array.map(planned, ({ on }) => on)), [
        CalendarDate.make("2025-02-15"),
        CalendarDate.make("2025-02-17"),
      ]);
    }),
  );

  test.effect("is told for an order that waits for its payment", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelOrdersAfter: 5 });
      const { id: customerId } = yield* World.addCustomer();
      yield* World.setDay(first);
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.order(customerId, { products: [World.cartProduct(product)] });
      const [invoice] = yield* World.unpaid(customerId);
      const { id } = yield* known(Effect.succeed(invoice));
      assert.deepStrictEqual(yield* isKept(id, 20), [
        "2025-02-02 notice",
        "2025-02-04 notice",
        "2025-02-06 cancellation",
      ]);
    }),
  );
});
