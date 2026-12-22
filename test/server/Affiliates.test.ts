import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import type { Settlement } from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import { NotFound } from "#domain/Errors";
import { Actor } from "#server/Actor";
import * as Affiliates from "#server/Affiliates";
import { Database } from "#server/database/Database";
import { inquiry, known, ofAccount, operation } from "#server/Operation";

import * as World from "../support/world.ts";

/** An affiliate who brought someone, and the commission for that. */
const earned = Effect.gen(function* () {
  yield* World.setRules({ affiliates: true, minimumPayout: 50 });
  const { id: seller } = yield* World.addCustomer();
  yield* World.onAccount(seller, Affiliates.join());
  const { read } = yield* Database;
  const { code, id: affiliateId } = yield* known(read.query.affiliates.findFirst());
  const buyer = yield* World.addCustomer("Charles Babbage");
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, code);
  yield* World.pay(invoice, "payment");
  const { id: commissionId } = yield* known(read.query.commissions.findFirst());
  return { affiliateId, code, commissionId, seller };
});

/** What staff have transferred by themselves. */
const bank = (amount: number): Settlement => ({
  _tag: "External",
  amount: Amount.Positive.make(amount),
  reference: "Transfer 1",
});

const count = (search: string) =>
  Effect.map(inquiry(Affiliates.staffList({ search })), ({ entries }) => entries.length);

layer(World.layer, { buildPerTest: true })("Affiliates", (test) => {
  test.effect("earn a share of what those they bring pay, when that can no longer be refunded", () =>
    Effect.gen(function* () {
      const { seller } = yield* earned;
      const { id: ownerId } = yield* World.ownerOf(seller);
      const payOut = World.onAccount(seller, Affiliates.payOut()).pipe(
        Effect.provideService(Actor, { _tag: "User", id: ownerId, contactId: null, ip: "" }),
      );
      World.isWith(yield* Effect.flip(payOut), { rule: "payout_below_minimum" });
      yield* World.setDay("2025-02-20");
      yield* payOut;
      assert.strictEqual(yield* World.creditOf(seller), 100);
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
      // It is the same person, whatever the account is called.
      const { id: ownerId } = yield* World.ownerOf(id);
      const second = yield* World.addCustomer("Analytical Engines", { ownerId });
      const { invoice: another } = yield* World.order(second.id, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(another, "payment");
      assert.lengthOf(yield* read.query.commissions.findMany(), 0);
    }),
  );

  test.effect("see what they earned and how it was paid, but not from whom", () =>
    Effect.gen(function* () {
      const { affiliateId, commissionId, seller } = yield* earned;
      const own = ofAccount(seller);
      World.isWith((yield* inquiry(own(Affiliates.view))) ?? undefined, {
        visitors: 0,
        commission: { _tag: "Share", rate: 10_000 },
        payable: World.dollars(0),
        maturing: World.dollars(100),
        paidOut: World.dollars(0),
        minimum: World.dollars(50),
      });
      const { entries } = yield* inquiry(own(Affiliates.commissionList({})));
      assert.deepStrictEqual(Array.map(entries, Struct.keys), [
        ["id", "maturesOn", "reversed", "createdAt", "product", "amount"],
      ]);
      const forStaff = yield* inquiry(Affiliates.staffCommissionList(affiliateId, {}));
      World.isWith(forStaff.entries[0], { id: commissionId, amount: World.dollars(100) });
      World.isWith(forStaff.entries[0]?.customer, { name: "Charles Babbage" });

      const buyer = yield* World.addCustomer("Grace Hopper");
      assert.isNull(yield* inquiry(ofAccount(buyer.id)(Affiliates.view)));
      assert.lengthOf((yield* inquiry(ofAccount(buyer.id)(Affiliates.commissionList({})))).entries, 0);
    }),
  );

  test.effect("get a commission earlier, or lose it, if staff say so", () =>
    Effect.gen(function* () {
      const { affiliateId, commissionId, seller } = yield* earned;
      const staff = (effect: ReturnType<typeof Affiliates.approve>) =>
        operation(Affiliates.withEarnerOf(commissionId)(effect));
      const settle = (settlement: Settlement) =>
        operation(Affiliates.withAffiliate(affiliateId)(Affiliates.settle(settlement)));
      const balance = Effect.map(inquiry(Affiliates.staffView(affiliateId)), ({ maturing, paidOut, payable }) => [
        payable.amount,
        maturing.amount,
        paidOut.amount,
      ]);

      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [0, 0, 0]);
      yield* staff(Affiliates.approve(commissionId));
      assert.deepStrictEqual(yield* balance, [100, 0, 0]);

      World.isWith(yield* Effect.flip(settle(bank(101))), { rule: "payout_exceeds_commission" });
      yield* settle(bank(40));
      assert.strictEqual(yield* World.creditOf(seller), 0);
      yield* settle({ _tag: "Credit" });
      assert.strictEqual(yield* World.creditOf(seller), 60);
      const { entries } = yield* inquiry(Affiliates.staffPayoutList(affiliateId, {}));
      assert.deepStrictEqual(Array.map(entries, Struct.get("reference")), [null, "Transfer 1"]);

      // What was paid out is owed if it was not earned after all.
      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [-100, 0, 100]);
      World.isWith(yield* Effect.flip(settle({ _tag: "Credit" })), { rule: "payout_below_minimum" });
    }),
  );

  test.effect("are found by staff, who agree with each on the commission", () =>
    Effect.gen(function* () {
      const { affiliateId, code } = yield* earned;
      yield* operation(
        Affiliates.withAffiliate(affiliateId)(
          Affiliates.edit({ commission: { _tag: "Fixed", amount: Amount.Amount.make(500) }, recurring: true }),
        ),
      );
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), {
        commission: { _tag: "Fixed", amount: 500 },
        recurring: true,
      });
      assert.deepStrictEqual(yield* Effect.all(Array.map([code, "ada", "charles", ""], count)), [1, 1, 0, 1]);
    }),
  );

  test.effect("have each visitor counted once a day", () =>
    Effect.gen(function* () {
      const { affiliateId, code } = yield* earned;
      const visit = (ip: string, whose = code) =>
        Effect.provideService(Affiliates.visit(whose), Actor, { _tag: "Guest", ip });
      yield* visit("192.0.2.1");
      yield* visit("192.0.2.1");
      yield* visit("192.0.2.2");
      assert.isTrue(Schema.is(NotFound)(yield* Effect.flip(visit("192.0.2.3", "nobody"))));
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { visitors: 2 });
    }),
  );
});
