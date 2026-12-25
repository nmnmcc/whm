import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Ref } from "effect";
import { TestClock } from "effect/testing";

import type { Permission } from "#domain/Permission";
import * as Balances from "#server/Balances";
import { Database } from "#server/database/Database";
import { known } from "#server/Operation";

import { addAdmin, addColleague, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const asked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.filter((call) => call === "balance"),
  ),
);

/** Whether the provider answers when it is asked. */
const setTrouble = (trouble: typeof World.unreachable | undefined) =>
  World.Outside.use((outside) => Ref.set(outside.trouble, trouble));

const all = [World.dollars(1000_00).amount];

const totals = Effect.map(Balances.list, ({ providers }) =>
  Array.map(providers, ({ problem, told }) => [
    problem,
    Array.map(told?.balances ?? [], ({ total }) => total.amount),
    told?.at,
  ]),
);

layer(World.layer, { buildPerTest: true })("Balances at payment providers", (test) => {
  test.effect("are asked for once a quarter of an hour, unless staff ask again", () =>
    Effect.gen(function* () {
      const at = yield* DateTime.now;
      assert.deepStrictEqual(yield* totals, [[null, all, at]]);
      assert.deepStrictEqual(yield* totals, [[null, all, at]]);
      assert.lengthOf(yield* asked, 1);

      yield* TestClock.adjust("15 minutes");
      yield* totals;
      assert.lengthOf(yield* asked, 2);

      yield* Balances.refresh;
      yield* totals;
      assert.lengthOf(yield* asked, 3);
    }),
  );

  test.effect("stay as they were told before if the provider does not answer, which is asked again soon", () =>
    Effect.gen(function* () {
      const at = yield* DateTime.now;
      yield* totals;
      yield* TestClock.adjust("20 minutes");
      yield* setTrouble(World.unreachable);
      assert.deepStrictEqual(yield* totals, [["No answer.", all, at]]);

      yield* setTrouble(undefined);
      assert.deepStrictEqual(yield* totals, [["No answer.", all, at]]);
      yield* TestClock.adjust("1 minute");
      assert.deepStrictEqual(yield* totals, [[null, all, yield* DateTime.now]]);
    }),
  );

  test.effect("are not there if the provider has never answered", () =>
    Effect.gen(function* () {
      yield* setTrouble(World.unreachable);
      assert.deepStrictEqual(yield* totals, [["No answer.", [], undefined]]);
    }),
  );

  test.effect("name whose payment is on its way, and whose dispute holds money for whoever may see disputes", () =>
    Effect.gen(function* () {
      const [unknown] = (yield* Balances.list).movements;
      World.isWith(unknown, { reference: "order-1", source: null });

      const { id, name } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      yield* World.tell({
        _tag: "Paid",
        payableId: invoice.id,
        reference: "order-1",
        amount: World.dollars(1000),
        fee: null,
        kept: null,
      });
      yield* World.work;
      const paid = yield* Database.use(({ read }) =>
        known(read.query.transactions.findFirst({ where: { customerId: id } })),
      );
      const customer = { id, name, group: null };
      const [payment] = (yield* Balances.list).movements;
      assert.deepStrictEqual(payment?.source, { _tag: "Payment", id: paid.id, customer });

      // The dispute has the name that the provider gives the movement.
      yield* World.tell({
        _tag: "Disputed",
        payment: "order-1",
        reference: "order-1",
        amount: World.dollars(1000),
        reason: "fraudulent",
        state: "answer",
        dueBy: null,
        fee: null,
        takesBack: true,
      });
      // Somebody always has all rights.
      yield* addAdmin("Ada");
      const tagFor = Effect.fnUntraced(function* (called: string, permissions: ReadonlyArray<Permission>) {
        const admin = yield* addColleague(called, permissions);
        const { movements } = yield* Balances.list.pipe(asAdmin(admin));
        return Array.map(movements, ({ source }) => source?._tag);
      });
      assert.deepStrictEqual(yield* tagFor("Grete", ["billing", "billing.balances"]), ["Payment"]);
      assert.deepStrictEqual(yield* tagFor("Hans", ["billing", "billing.balances", "billing.disputes"]), ["Dispute"]);
    }),
  );
});
