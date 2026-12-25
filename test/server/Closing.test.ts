/** How owners close their account themselves, and what has to be over before. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { ClosingView, obstacleOf } from "#domain/Closing";
import type { CustomerId } from "#domain/Ids";
import * as Billing from "#server/Billing";
import * as Closing from "#server/Closing";
import { Database } from "#server/database/Database";
import * as Endings from "#server/Endings";
import { inquiry, known, ofAccount } from "#server/Operation";

import { addMember, answerOf } from "../support/desk.ts";
import { charles } from "../support/joining.ts";
import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const viewOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(Closing.view)).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(ClosingView), exact)));
const close = (id: CustomerId) => answerOf(World.onAccount(id, Closing.close));
const statusOf = (id: CustomerId) =>
  Database.use(({ read }) =>
    Effect.map(known(read.query.customers.findFirst({ where: { id } })), Struct.get("status")),
  );

layer(World.layer, { buildPerTest: true })("An account that its owner closes", (test) => {
  test.effect("is closed once nothing is left in it, and a mail says so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* addMember(id, { email: charles });
      const view = yield* viewOf(id);
      assert.isNull(obstacleOf(view));
      assert.strictEqual(view.members, 2);
      assert.strictEqual(yield* close(id), "done");
      assert.strictEqual(yield* statusOf(id), "closed");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountClosed"), 1);
      assert.strictEqual(yield* close(id), "account_closed");
    }),
  );

  test.effect("stays open as long as something runs in it or is owed, which is named", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, product);
      const view = yield* viewOf(id);
      assert.deepStrictEqual(Array.map([...view.services, ...view.domains], Struct.pick(["id", "endsOn"])), [
        { id: service.id, endsOn: null },
        { id: domain.id, endsOn: null },
      ]);
      assert.strictEqual(yield* close(id), "account_in_use");
      assert.strictEqual(yield* statusOf(id), "active");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountClosed"), 0);

      // Once it has been asked for, the day of the end stands there.
      yield* World.onAccount(id, Endings.request(service.id, { kind: "end_of_period", reason: "", stopDomain: false }));
      assert.deepStrictEqual(Array.map((yield* viewOf(id)).services, Struct.get("endsOn")), [service.nextDue]);
      assert.strictEqual(yield* close(id), "account_in_use");
    }),
  );

  test.effect("stays open with an order or an invoice that waits", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(product)] });
      const { invoices, orders } = yield* viewOf(id);
      assert.deepStrictEqual(Array.map(orders, Struct.get("id")), [order.id]);
      assert.deepStrictEqual(Array.map(invoices, Struct.pick(["id", "balance"])), [
        { id: invoice.id, balance: World.dollars(1000) },
      ]);
      assert.strictEqual(yield* close(id), "account_in_use");
    }),
  );

  test.effect("is not closed over what is owed to its customer", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Billing.adjustCredit({ amount: Amount.make(500), note: "Sorry" }));
      assert.deepStrictEqual((yield* viewOf(id)).credit, World.dollars(500));
      assert.strictEqual(yield* close(id), "account_has_credit");
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );

  test.effect("shows nothing of another account", () =>
    Effect.gen(function* () {
      yield* World.holding();
      const bob = yield* World.addCustomer("Bob");
      const view = yield* viewOf(bob.id);
      assert.isNull(obstacleOf(view));
      assert.strictEqual(view.members, 1);
    }),
  );
});
