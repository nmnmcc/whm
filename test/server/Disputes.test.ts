/** Payments that customers dispute, what staff answer, and what a lost dispute takes back. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Redacted, Ref, String } from "effect";

import type { CustomerId, InvoiceId } from "#domain/Ids";
import { Database } from "#server/database/Database";
import * as Disputes from "#server/Disputes";
import type { Event } from "#server/modules/Gateway";
import { inquiry, known } from "#server/Operation";

import * as World from "../support/world.ts";

/** A customer whose order of a service for $10 was paid through Stripe as `pi_1`. */
const paid = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const { invoice } = yield* World.order(customerId, {
    products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
  });
  yield* World.tell({
    _tag: "Paid",
    payableId: invoice.id,
    reference: "pi_1",
    amount: World.dollars(1000),
    fee: null,
    kept: null,
  });
  yield* World.work;
  return { customerId, invoiceId: invoice.id };
});

const disputed = (changes: Partial<Extract<Event, { _tag: "Disputed" }>> = {}) =>
  ({
    _tag: "Disputed",
    payment: "pi_1",
    reference: "du_1",
    amount: World.dollars(1000),
    reason: "fraudulent",
    state: "answer",
    dueBy: DateTime.makeUnsafe("2025-01-22T12:00:00Z"),
    fee: null,
    takesBack: true,
    ...changes,
  }) as const;

const disputeOf = (customerId: CustomerId) =>
  Database.use(({ read }) => known(read.query.disputes.findFirst({ where: { customerId } })));

const invoiceState = (id: InvoiceId) =>
  Effect.map(World.invoiceNow(id), ({ paid: got, status }) => ({ paid: got, status }));

layer(World.layer, { buildPerTest: true })("Disputes", (test) => {
  test.effect("are noted once and told to staff, and a lost one takes its payment back with the fee", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* paid;
      yield* World.tell(disputed());
      yield* World.tell(disputed({ state: "waits", dueBy: null }));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffDispute"), 1);
      World.isWith(yield* disputeOf(customerId), { state: "waits", amount: 1000, strikeId: null });
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 1000, status: "paid" });

      const lost = disputed({ state: "lost", dueBy: null, fee: World.dollars(1500) });
      yield* World.tell(lost);
      yield* World.tell(lost);
      yield* World.work;
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 0, status: "unpaid" });
      const { strikeId } = yield* disputeOf(customerId);
      const strikes = yield* Database.use(({ read }) =>
        read.query.transactions.findMany({ where: { strikeOf: { isNotNull: true } } }),
      );
      assert.deepStrictEqual(
        Array.map(strikes, ({ amount, fee, id }) => ({ amount, fee, isOfDispute: id === strikeId })),
        [{ amount: -1000, fee: 1500, isOfDispute: true }],
      );
    }),
  );

  test.effect("leave the payment to staff if only a part was taken back, or the provider pays back by a refund", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* paid;
      yield* World.tell(disputed({ state: "lost", amount: World.dollars(400) }));
      yield* World.tell(disputed({ reference: "du_2", state: "lost", takesBack: false }));
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 1000, status: "paid" });
      const all = yield* Database.use(({ read }) => read.query.disputes.findMany({ where: { customerId } }));
      assert.deepStrictEqual(
        Array.map(all, ({ state, strikeId }) => ({ state, strikeId })),
        [
          { state: "lost", strikeId: null },
          { state: "lost", strikeId: null },
        ],
      );
      const { isTakenBack } = yield* inquiry(Disputes.view((yield* disputeOf(customerId)).id));
      assert.isFalse(isTakenBack);
    }),
  );

  test.effect("of payments that the books do not have are not noted", () =>
    Effect.gen(function* () {
      yield* paid;
      yield* World.tell(disputed({ payment: "pi_other" }));
      const all = yield* Database.use(({ read }) => read.query.disputes.findMany());
      assert.lengthOf(all, 0);
    }),
  );

  test.effect("are answered with a draft from the account, and only until the evidence is sent", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId } = yield* paid;
      yield* World.tell(disputed());
      const { id } = yield* disputeOf(customerId);
      const { evidence, isAnsweredHere, link } = yield* inquiry(Disputes.view(id));
      assert.isTrue(isAnsweredHere);
      assert.strictEqual(link, "https://pay.example/disputes");
      assert.strictEqual(evidence.customerName, "Ada Lovelace");
      assert.match(evidence.customerEmailAddress, /^customer\d+@example\.com$/);
      assert.notStrictEqual(evidence.productDescription, "");

      yield* Disputes.answer(id, { ...evidence, serviceDate: "January 2025" }, false);
      yield* Disputes.answer(id, evidence, true);
      const refusal = yield* Effect.flip(Disputes.answer(id, evidence, true));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "dispute_not_answerable" });
      assert.deepStrictEqual(Array.filter(yield* Ref.get(calls), String.startsWith("answer")), [
        `answer du_1: ${evidence.productDescription}`,
        `answer du_1 for good: ${evidence.productDescription}`,
      ]);
      World.isWith(yield* disputeOf(customerId), { evidence });
      assert.isNotNull((yield* disputeOf(customerId)).submittedAt);
    }),
  );

  test.effect("are given up at the provider", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId } = yield* paid;
      yield* World.tell(disputed());
      const { id } = yield* disputeOf(customerId);
      yield* Disputes.accept(id);
      assert.include(yield* Ref.get(calls), "accept du_1");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Kept bank accounts", (test) => {
  test.effect("are forgotten when the provider can charge them no more", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const token = Redacted.make("cus_1|pm_1");
      yield* World.tell({ _tag: "Kept", customerId: id, kept: { token, label: "IBAN •••• 3000", expires: null } });
      yield* World.tell({ _tag: "Lapsed", token });
      const left = yield* Database.use(({ read }) => read.query.payMethods.findMany({ where: { customerId: id } }));
      assert.lengthOf(left, 0);
    }),
  );
});
