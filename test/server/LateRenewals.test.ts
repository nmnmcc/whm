import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import type * as Domains from "#server/Domains";

import * as World from "../support/world.ts";

const fee = Amount.make(500);
const high = Amount.make(8000);

const statusOf = ({ id }: Domains.Domain) => Effect.map(World.domainNow(id), Struct.get("status"));

/** The unpaid invoices of the customer, each as the amounts of its lines. */
const owed = ({ customerId }: Domains.Domain) =>
  Effect.map(
    World.unpaid(customerId),
    // What a credit note took back is not owed.
    Array.map(({ items }) =>
      Array.map(
        Array.filter(items, ({ standing }) => standing === "billed"),
        ({ amount }) => amount,
      ),
    ),
  );

const heard = World.Outside.use(({ calls }) => Ref.get(calls));

layer(World.layer, { buildPerTest: true })("A domain that has expired", (test) => {
  test.effect("is renewed at the usual price during its grace period, and is lost after that", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({}, { graceDays: null });
      yield* World.liveThrough("2026-01-02");
      yield* World.liveThrough("2026-01-16");
      assert.strictEqual(yield* statusOf(domain), "grace");
      assert.deepStrictEqual(yield* owed(domain), [[1200]]);
      yield* World.liveThrough("2026-02-14");
      assert.strictEqual(yield* statusOf(domain), "grace");
      // Without a fee there is no redemption, as the registrar would want one.
      yield* World.liveThrough("2026-02-15");
      assert.strictEqual(yield* statusOf(domain), "expired");
      assert.deepStrictEqual(yield* owed(domain), []);
      assert.strictEqual(yield* World.mailsOf("DomainEnded"), 1);
    }),
  );

  test.effect("is billed anew with the fee of each period that begins, and got back before it is renewed", () =>
    Effect.gen(function* () {
      yield* World.charge({ grace: fee, redemption: high, idProtection: Amount.make(100) });
      const { domain } = yield* World.holding({ extras: ["idProtection"] }, { graceDays: 10, redemptionDays: 10 });
      yield* World.liveThrough("2026-01-02");
      const [first] = yield* World.unpaid(domain.customerId);
      yield* World.liveThrough("2026-01-16");
      assert.deepStrictEqual(yield* owed(domain), [[1200, 100, 500]]);
      const [second] = yield* World.unpaid(domain.customerId);
      assert(first !== undefined && second !== undefined);
      assert.strictEqual((yield* World.invoiceNow(first.id)).status, "cancelled");
      assert.isTrue(second.owed);
      yield* World.liveThrough("2026-01-17");
      assert.deepStrictEqual(yield* owed(domain), [[1200, 100, 500]]);

      yield* World.liveThrough("2026-01-26");
      assert.strictEqual(yield* statusOf(domain), "redemption");
      assert.deepStrictEqual(yield* owed(domain), [[1200, 100, 8000]]);
      const [third] = yield* World.unpaid(domain.customerId);
      assert(third !== undefined);
      // It is charged to nobody who does not want it.
      assert.isFalse(third.owed);
      yield* World.pay(third, "redemption");
      yield* World.work;
      assert.deepStrictEqual(Array.filter(yield* heard, String.startsWith("re")), [
        "register example.com",
        "restore example.com",
        "renew 1 example.com",
      ]);
      const { expiresOn, status } = yield* World.domainNow(domain.id);
      assert.deepStrictEqual({ expiresOn, status }, { expiresOn: "2027-01-15", status: "active" });
    }),
  );

  test.effect("leaves an invoice alone that is for something else as well", () =>
    Effect.gen(function* () {
      yield* World.charge({ redemption: high });
      const { customer, domain } = yield* World.holding({}, { graceDays: 0, redemptionDays: 5 });
      const productId = yield* World.addProduct({ prices: { annually: 5000 } });
      yield* World.running(customer.id, productId, {}, "annually");
      yield* World.liveThrough("2026-01-02");
      assert.deepStrictEqual(Array.map(yield* owed(domain), Array.length), [2]);
      yield* World.liveThrough("2026-01-16");
      assert.deepStrictEqual(yield* owed(domain), [[5000], [1200, 8000]]);
      yield* World.liveThrough("2026-01-21");
      assert.deepStrictEqual(yield* owed(domain), [[5000]]);
    }),
  );

  test.effect("is lost at once if staff have switched late renewals off", () =>
    Effect.gen(function* () {
      yield* World.setRules({ lateRenewals: false });
      const { domain } = yield* World.holding({}, { graceDays: 30 });
      yield* World.liveThrough("2026-01-16");
      assert.strictEqual(yield* statusOf(domain), "expired");
    }),
  );
});
