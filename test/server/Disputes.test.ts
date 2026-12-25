/** Payments that customers dispute, what staff answer, and what a lost dispute takes back. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Deferred, Effect, Fiber, Redacted, Ref, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type CustomerId, InvoiceId } from "#domain/Ids";
import { asThemselves } from "#server/Actor";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Disputes from "#server/Disputes";
import * as Failures from "#server/Failures";
import type { Event } from "#server/modules/Gateway";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnCredit from "#server/OwnCredit";
import * as Sessions from "#server/Sessions";
import * as Totals from "#server/Totals";
import * as Transactions from "#server/Transactions";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** What Stripe tells of $10 that were paid as `pi_1`. */
const payment = (payableId: InvoiceId) =>
  ({ _tag: "Paid", payableId, reference: "pi_1", amount: World.dollars(1000), fee: null, kept: null }) as const;

/** A customer whose order of a service for $10 was paid through Stripe as `pi_1`. */
const paid = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const { invoice } = yield* World.order(customerId, {
    products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
  });
  yield* World.tell(payment(invoice.id));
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
      World.isWith(yield* inquiry(Disputes.view((yield* disputeOf(customerId)).id)), { outcome: "left" });
    }),
  );

  test.effect("tell staff once how they ended, and what that means for the payment", () =>
    Effect.gen(function* () {
      const { mails } = yield* World.Outside;
      const { customerId, invoiceId } = yield* paid;
      const told = Effect.gen(function* () {
        yield* World.work;
        const all = yield* Ref.getAndSet(mails, []);
        return Array.flatMap(all, (mail) =>
          mail._tag === "StaffDispute" ? ["open"] : mail._tag === "StaffDisputeDecided" ? [mail.outcome] : [],
        );
      });
      yield* Ref.set(mails, []);
      yield* World.tell(disputed());
      assert.deepStrictEqual(yield* told, ["open"]);
      yield* World.tell(disputed({ state: "lost" }), disputed({ state: "lost" }));
      assert.deepStrictEqual(yield* told, ["takenBack"]);
      yield* World.tell(disputed({ state: "won" }));
      assert.deepStrictEqual(yield* told, ["won"]);

      // One that is lost at once cannot be answered, so nobody is asked to.
      yield* World.tell(disputed({ reference: "du_2", state: "lost", amount: World.dollars(400) }));
      assert.deepStrictEqual(yield* told, ["left"]);
      yield* World.tell(disputed({ reference: "du_3", state: "lost", takesBack: false }));
      yield* World.tell({ _tag: "Refunded", payment: "pi_1", reference: "re_1", amount: World.dollars(1000) });
      assert.deepStrictEqual(yield* told, ["refunded"]);
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "refunded" });
      const all = yield* Database.use(({ read }) =>
        read.query.disputes.findMany({ where: { customerId }, orderBy: { id: "asc" } }),
      );
      const views = yield* Effect.forEach(all, ({ id }) => inquiry(Disputes.view(id)));
      assert.deepStrictEqual(Array.map(views, Struct.get("outcome")), ["won", "refunded", "refunded"]);
    }),
  );

  test.effect("that are won after they were lost bring the payment back, and what it paid for", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* paid;
      const { read } = yield* Database;
      const nextDue = Effect.map(known(read.query.services.findFirst()), (service) => service.nextDue);
      const viewNow = Effect.flatMap(disputeOf(customerId), ({ id }) => inquiry(Disputes.view(id)));
      const counted = Effect.gen(function* () {
        const [sums] = yield* inquiry(Transactions.sums({ customerId }));
        const { money } = yield* inquiry(ofAccount(customerId)(Totals.ofCustomer));
        const amounts: ReadonlyArray<number | undefined> = [
          sums?.received.amount,
          sums?.paidOut.amount,
          money?.received.amount,
          money?.fees.amount,
        ];
        return amounts;
      });
      const lost = disputed({ state: "lost", dueBy: null, fee: World.dollars(150) });
      const won = disputed({ state: "won", dueBy: null });

      yield* World.setDay("2025-01-20");
      yield* World.tell(lost);
      World.isWith(yield* viewNow, { outcome: "takenBack" });
      assert.strictEqual(yield* nextDue, "2025-01-15");
      assert.deepStrictEqual(yield* counted, [0, 0, 0, 150]);

      // Whoever tells of the payment once more does not say that it is back.
      yield* World.setDay("2025-01-21");
      yield* World.tell(payment(invoiceId), lost);
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 0, status: "unpaid" });

      yield* World.tell(payment(invoiceId), won);
      yield* World.tell(won);
      World.isWith(yield* viewNow, { outcome: "won", state: "won" });
      World.isWith(yield* World.invoiceNow(invoiceId), { paid: 1000, status: "paid", paidOn: "2025-01-21" });
      assert.strictEqual(yield* nextDue, "2025-02-15");
      assert.deepStrictEqual(yield* counted, [1000, 0, 1000, 150]);
      const { payments } = yield* inquiry(Billing.staffView(invoiceId));
      assert.deepStrictEqual(
        Array.map(payments, ({ amount, isStruck, kind, refundable }) => [kind, amount, isStruck, refundable]),
        [
          ["payment", 1000, false, 1000],
          ["strike", -1000, true, 0],
          ["restore", 1000, false, 0],
        ],
      );

      // The payment is as it was: it can go back at the provider, or be lost once more.
      yield* World.tell(lost);
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 0, status: "unpaid" });
      yield* World.tell(won);
      yield* World.tell({ _tag: "Refunded", payment: "pi_1", reference: "re_1", amount: World.dollars(1000) });
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "refunded", paid: 0 });
      assert.deepStrictEqual(yield* counted, [1000, 1000, 1000, 300]);
    }),
  );

  test.effect("that are won too late to pay the invoice give the money as credit", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* paid;
      yield* World.tell(disputed({ state: "lost" }));
      yield* World.pay({ id: invoiceId, customerId }, "transfer");
      yield* World.tell(disputed({ state: "won" }));
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "paid" });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
    }),
  );

  test.effect("are noted once and end the same, whoever tells of them at the same time", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* paid;
      const lost = disputed({ state: "lost" });
      const won = disputed({ state: "won" });
      yield* World.tell(lost);
      yield* Effect.all(
        Array.map([won, won, won], (event) => World.tell(event)),
        { concurrency: "unbounded" },
      );
      assert.deepStrictEqual(yield* invoiceState(invoiceId), { paid: 1000, status: "paid" });
      yield* Effect.all(
        Array.map([lost, won, lost, won, lost], (event) => World.tell(event)),
        { concurrency: "unbounded" },
      );
      const { state } = yield* disputeOf(customerId);
      assert.deepStrictEqual(
        yield* invoiceState(invoiceId),
        state === "won" ? { paid: 1000, status: "paid" } : { paid: 0, status: "unpaid" },
      );
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );

  test.effect("leave the payment to staff if it became credit that is spent", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* World.tell(
        payment(yield* World.onAccount(customerId, OwnCredit.buy({ amount: Amount.Positive.make(1000) }))),
      );
      const plan = yield* World.addProduct({ prices: { monthly: 700 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      yield* World.tell(disputed({ state: "lost" }));
      yield* World.tell(disputed({ state: "lost" }));
      const { id, state } = yield* disputeOf(customerId);
      assert.strictEqual(state, "lost");
      World.isWith(yield* inquiry(Disputes.view(id)), { outcome: "left" });
      assert.strictEqual(yield* World.creditOf(customerId), 300);
      assert.deepStrictEqual(yield* invoiceState(invoice.id), { paid: 0, status: "paid" });
    }),
  );

  test.effect("of payments that the books do not have are told to staff, unless nothing was ever there to lose", () =>
    Effect.gen(function* () {
      yield* paid;
      const waiting = Effect.map(World.failures, Array.map(Struct.get("subject")));
      // A bank debit that failed before it arrived was never booked.
      yield* World.tell(disputed({ payment: "pi_2", reference: "du_2", state: "lost" }));
      assert.deepStrictEqual(yield* waiting, []);

      yield* World.tell(disputed({ payment: "pi_3", reference: "du_3" }));
      yield* World.tell(disputed({ payment: "pi_3", reference: "du_3" }));
      assert.deepStrictEqual(yield* waiting, ["Stripe du_3"]);

      // The payment has arrived and is not booked yet, so the books have to learn that it is gone again.
      const unknown = InvoiceId.make("01948a3e-0000-7000-8000-000000000000");
      yield* World.tell({ ...payment(unknown), reference: "pi_4" });
      yield* World.tell(disputed({ payment: "pi_4", reference: "du_4", state: "lost" }));
      assert.deepStrictEqual(yield* waiting, ["Stripe du_3", "Stripe pi_4", "Stripe du_4"]);
      assert.lengthOf(yield* Database.use(({ read }) => read.query.disputes.findMany()), 0);
    }),
  );

  test.effect("stand as the provider told last, whenever that is noted", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { invoice } = yield* World.order(customerId, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      yield* World.tell(disputed());
      yield* World.setDay("2025-01-16");
      yield* World.tell(payment(invoice.id), disputed({ state: "lost" }));
      assert.lengthOf(yield* World.failures, 1);
      yield* operation(Failures.retryAll({}));
      yield* World.work;
      assert.lengthOf(yield* World.failures, 0);
      World.isWith(yield* disputeOf(customerId), { state: "lost" });
      assert.deepStrictEqual(yield* invoiceState(invoice.id), { paid: 0, status: "unpaid" });
    }),
  );

  test.effect("are answered with a draft from the account, and only until the evidence is sent", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId } = yield* paid;
      const owner = yield* World.ownerOf(customerId);
      yield* operation(Sessions.begin(owner, ["password"])).pipe(asThemselves(owner, "203.0.113.9"));
      yield* World.tell(disputed());
      const { id } = yield* disputeOf(customerId);
      const { evidence, isAnsweredHere, link } = yield* inquiry(Disputes.view(id));
      assert.strictEqual(evidence.serviceDate, "15 Jan 2025");
      assert.match(evidence.accessActivityLog, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z, 203\.0\.113\.9, .+\n$/);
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

  test.effect("are acted on by one of the staff at a time, which the log of modules has", () =>
    Effect.gen(function* () {
      const { customerId } = yield* paid;
      yield* World.tell(disputed());
      const { id } = yield* disputeOf(customerId);
      const { evidence } = yield* inquiry(Disputes.view(id));
      const [isAsked, isAnswered] = yield* Effect.all([Deferred.make<void>(), Deferred.make<void>()]);
      const accept = () =>
        Deferred.succeed(isAsked, undefined).pipe(
          Effect.andThen(Deferred.await(isAnswered)),
          Effect.as([disputed({ state: "lost" })]),
        );
      yield* Effect.gen(function* () {
        const first = yield* Effect.forkChild(Disputes.accept(id));
        yield* Deferred.await(isAsked);
        assert.strictEqual(yield* answerOf(Disputes.answer(id, evidence, true)), "action_in_progress");
        assert.strictEqual(yield* answerOf(Disputes.accept(id)), "action_in_progress");
        yield* Deferred.succeed(isAnswered, undefined);
        yield* Fiber.join(first);
        assert.strictEqual(yield* answerOf(Disputes.accept(id)), "dispute_not_answerable");
      }).pipe(World.stripeWith({ accept }));
      World.isWith(yield* disputeOf(customerId), { state: "lost" });
      const logged = yield* Database.use(({ read }) =>
        read.query.moduleLogs.findMany({
          where: { module: "stripe", action: { ne: "notification" } },
          columns: { action: true, request: true, customerId: true, failed: true },
        }),
      );
      assert.deepStrictEqual(logged, [{ action: "accept dispute", request: "du_1", customerId, failed: false }]);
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
