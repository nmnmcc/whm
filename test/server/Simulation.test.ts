/** What a draft of the rules would do to invoices that are unpaid. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import type { InvoiceId } from "#domain/Ids";
import { known, inquiry, operation } from "#server/Operation";
import * as Settings from "#server/Settings";
import * as Simulation from "#server/Simulation";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const draft = (rules: Parameters<typeof Settings.draft>[0]) => operation(Settings.draft(rules));

const moved = Effect.map(inquiry(Simulation.movedSuspensions({})), ({ entries, isLast }) => {
  assert.isTrue(isLast);
  return Array.map(entries, ({ customer, drafted, now }) => [customer.name, now, drafted]);
});

const planOf = (id: InvoiceId) =>
  Effect.map(inquiry(Simulation.simulateInvoice(id)), ({ drafted, now }) => ({
    now: Array.map(now, ({ on, step }) => `${on} ${step}`),
    drafted: Array.map(drafted, ({ on, step }) => `${on} ${step}`),
  }));

layer(World.layer, { buildPerTest: true })("A draft of the rules", (test) => {
  test.effect("says which services it would have suspended on another day, and which not at all", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper", { overdueExempt: true });
      yield* World.running(ada, product);
      yield* World.running(grace, product);
      yield* World.liveThrough("2025-02-01");

      // As long as the day is the same, there is nothing to tell.
      yield* draft({ terminateAfter: 40 });
      assert.deepStrictEqual(yield* moved, []);
      yield* draft({ suspendAfter: 10 });
      assert.deepStrictEqual(yield* moved, [["Ada Lovelace", "2025-02-18", "2025-02-25"]]);
      yield* draft({ suspendAfter: null, terminateAfter: null });
      assert.deepStrictEqual(yield* moved, [["Ada Lovelace", "2025-02-18", null]]);

      // What is late already is suspended with the next daily work.
      yield* draft({ suspendAfter: 10 });
      yield* World.setDay("2025-02-20");
      assert.deepStrictEqual(yield* moved, [["Ada Lovelace", "2025-02-20", "2025-02-25"]]);
    }),
  );

  test.effect("has a plan for an invoice beside the one of the rules that hold", () =>
    Effect.gen(function* () {
      yield* World.setRules({ remindDaysBefore: null, overdueNoticeDays: [1], terminateAfter: 20 });
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(customerId);
      const { id } = yield* known(Effect.succeed(invoice));

      yield* draft({ overdueNoticeDays: [1, 9], suspendAfter: 10 });
      assert.deepStrictEqual(yield* planOf(id), {
        now: ["2025-02-01 invoice", "2025-02-16 notice", "2025-02-18 suspension", "2025-03-07 termination"],
        drafted: [
          "2025-02-01 invoice",
          "2025-02-16 notice",
          "2025-02-24 notice",
          "2025-02-25 suspension",
          "2025-03-07 termination",
        ],
      });

      // Nobody pursues what is paid.
      yield* World.pay(yield* known(Effect.succeed(invoice)), "paid");
      assert.strictEqual(yield* answerOf(inquiry(Simulation.simulateInvoice(id))), "NotFound");
    }),
  );
});
