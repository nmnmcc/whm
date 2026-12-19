import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { Actor } from "#server/Actor";
import * as Affiliates from "#server/Affiliates";
import { Database } from "#server/database/Database";
import { known } from "#server/Operation";

import * as World from "../support/world.ts";

layer(World.layer, { buildPerTest: true })("Affiliates", (test) => {
  test.effect("earn a share of what those they bring pay, when that can no longer be refunded", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true, minimumPayout: 50 });
      const seller = yield* World.addCustomer();
      yield* World.onAccount(seller.id, Affiliates.join());
      const { read } = yield* Database;
      const { code } = yield* known(read.query.affiliates.findFirst());
      const buyer = yield* World.addCustomer("Charles Babbage");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(invoice, "payment");

      const payOut = World.onAccount(seller.id, Affiliates.payOut()).pipe(
        Effect.provideService(Actor, { _tag: "Customer", id: seller.id, contactId: null, ip: "" }),
      );
      World.isWith(yield* Effect.flip(payOut), { rule: "payout_below_minimum" });
      yield* World.setDay("2025-02-20");
      yield* payOut;
      assert.strictEqual(yield* World.creditOf(seller.id), 100);
      World.isWith(yield* Effect.flip(payOut), { rule: "payout_below_minimum" });
    }),
  );

  test.effect("earn nothing from their own orders", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true });
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Affiliates.join());
      const { read } = yield* Database;
      const { code } = yield* known(read.query.affiliates.findFirst());
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(invoice, "payment");
      assert.lengthOf(yield* read.query.commissions.findMany(), 0);
    }),
  );
});
