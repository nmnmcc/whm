import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { InvoiceId } from "#domain/Ids";
import { Database } from "#server/database/Database";

import * as World from "../support/world.ts";

/** What the log says of notifications of Stripe, the oldest first. */
const told = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.moduleLogs.findMany({ where: { action: "notification" }, orderBy: { id: "asc" } });
  return Array.map(found, ({ request, response }) => [request, response]);
});

layer(World.layer, { buildPerTest: true })("What a payment provider tells", (test) => {
  test.effect("is in the log with what was done about it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      const paid = {
        _tag: "Paid",
        payableId: invoice.id,
        reference: "pi_1",
        amount: World.dollars(1000),
        fee: null,
        kept: null,
      } as const;
      yield* World.tell({ _tag: "Pending", payableId: invoice.id, reference: "pi_1" });
      yield* World.tell(paid);
      yield* World.tell(paid);
      yield* World.tell({ ...paid, reference: "pi_2", payableId: InvoiceId.make(id) });
      yield* World.tell();
      assert.deepStrictEqual(yield* told, [
        ["Pending pi_1", "Noted."],
        ["Paid pi_1 10.00 USD", "Booked."],
        ["Paid pi_1 10.00 USD", "Known already."],
        ["Paid pi_2 10.00 USD", "Not booked."],
        ["", "Nothing in it is for wsctl."],
      ]);
      // Whoever sends the same again and again fills no log.
      yield* World.tell(paid);
      yield* World.tell();
      assert.lengthOf(yield* told, 5);
    }),
  );
});
