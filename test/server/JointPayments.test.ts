import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, JointPaymentId } from "#domain/Ids";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as Payables from "#server/Payables";
import * as PaymentLinks from "#server/PaymentLinks";
import * as Payments from "#server/Payments";
import * as Transactions from "#server/Transactions";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const invoiceFor = (customerId: CustomerId, amount: number, due = World.begin) =>
  Effect.map(
    World.onAccount(
      customerId,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
        due,
      }),
    ),
    Struct.get("id"),
  );

const gather = (customerId: CustomerId, invoices: ReadonlyArray<InvoiceId>) =>
  World.onAccount(customerId, Payables.gatherOwn({ invoices }));

const viewOf = (customerId: CustomerId, id: JointPaymentId) => inquiry(ofAccount(customerId)(Billing.jointView(id)));

/** A customer with three unpaid invoices, and what is to be paid for all of them. */
const joint = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const ids = yield* Effect.forEach([1000, 2000, 3000], (amount) => invoiceFor(customerId, amount));
  return { customerId, ids, id: yield* gather(customerId, ids) };
});

const statuses = Effect.forEach((id: InvoiceId) => Effect.map(World.invoiceNow(id), Struct.get("status")));

const paid = (payableId: JointPaymentId, amount: number, reference = "payment-1") =>
  ({ _tag: "Paid", payableId, reference, amount: World.dollars(amount), fee: World.dollars(90), kept: null }) as const;

layer(World.layer, { buildPerTest: true })("Several invoices", (test) => {
  test.effect("are paid at once, each with its part, and stay as they are", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId, id, ids } = yield* joint;
      const before = yield* viewOf(customerId, id);
      World.isWith(before, { balance: World.dollars(6000) });
      assert.strictEqual(before.shares?.subtotal, 6000);
      assert.deepStrictEqual(before.ways?.gateways[0]?.gateway, "stripe");
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      assert.include(yield* Ref.get(calls), "checkout INV-1, INV-2, INV-3");

      yield* World.tell(paid(id, 6000), paid(id, 6000));
      assert.deepStrictEqual(yield* statuses(ids), ["paid", "paid", "paid"]);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* viewOf(customerId, id), { balance: World.dollars(0), ways: null });
      const { entries } = yield* inquiry(Transactions.list({ customerId }));
      assert.lengthOf(entries, 1);
      World.isWith(entries[0], { amount: World.dollars(6000), fee: World.dollars(90) });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoicePaid"), 3);
    }),
  );

  test.effect("ask only for what is still unpaid, and what comes too much becomes credit", () =>
    Effect.gen(function* () {
      const { customerId, id, ids } = yield* joint;
      const [one, two, three] = ids;
      assert(one !== undefined && two !== undefined && three !== undefined);
      yield* World.pay(yield* World.invoiceNow(two), "payment-0");
      World.isWith(yield* viewOf(customerId, id), { balance: World.dollars(4000) });
      // The customer has begun to pay before that.
      yield* World.tell(paid(id, 6000));
      assert.deepStrictEqual(yield* statuses(ids), ["paid", "paid", "paid"]);
      assert.strictEqual(yield* World.creditOf(customerId), 2000);
      assert.strictEqual(
        yield* answerOf(Payments.checkout({ customerId, id }, "stripe", computer)),
        "invoice_not_unpaid",
      );
    }),
  );

  test.effect("have no net amount and no taxes of their own once a part of one is paid", () =>
    Effect.gen(function* () {
      const { customerId, id, ids } = yield* joint;
      const [one] = ids;
      assert(one !== undefined);
      yield* World.pay(yield* World.invoiceNow(one), "payment-0", 400);
      World.isWith(yield* viewOf(customerId, id), { balance: World.dollars(5600), shares: null });
    }),
  );

  test.effect("belong to one customer, and are unpaid", () =>
    Effect.gen(function* () {
      const { customerId, id, ids } = yield* joint;
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const theirs = yield* invoiceFor(other, 1000);
      assert.strictEqual(yield* answerOf(gather(customerId, [theirs])), "NotFound");
      assert.strictEqual(yield* answerOf(viewOf(other, id)), "NotFound");
      assert.strictEqual(yield* answerOf(Payments.checkout({ customerId: other, id }, "stripe", computer)), "NotFound");
      assert.strictEqual(yield* answerOf(World.onAccount(other, Billing.payFromCredit(id))), "NotFound");
      yield* World.tell(paid(id, 6000));
      assert.strictEqual(yield* answerOf(gather(customerId, ids)), "invoice_not_unpaid");
    }),
  );

  test.effect("are put together by customers only if the operator wants that, and by staff at any time", () =>
    Effect.gen(function* () {
      yield* World.setRules({ jointPayments: false });
      const { id: customerId } = yield* World.addCustomer();
      const ids = yield* Effect.forEach([1000, 2000], (amount) => invoiceFor(customerId, amount));
      assert.strictEqual(yield* answerOf(gather(customerId, ids)), "joint_payments_disabled");
      const { id, url } = yield* World.onAccount(customerId, PaymentLinks.request({ invoices: ids, announce: true }));
      assert.include(url, "/pay/");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PaymentRequested"), 1);
      World.isWith(yield* viewOf(customerId, id), { balance: World.dollars(3000) });
    }),
  );

  test.effect("wait together for a bank debit, and one mail says that it did not go through", () =>
    Effect.gen(function* () {
      const { customerId, id, ids } = yield* joint;
      const named = { payableId: id, reference: "debit-1" };
      yield* World.tell({ _tag: "Pending", ...named });
      const held = yield* Effect.forEach(ids, World.invoiceNow);
      assert.deepStrictEqual(
        Array.map(held, ({ hold }) => hold?._tag),
        ["Payment", "Payment", "Payment"],
      );
      assert.strictEqual(
        yield* answerOf(Payments.checkout({ customerId, id }, "stripe", computer)),
        "payment_under_way",
      );
      World.isWith(yield* viewOf(customerId, id), { ways: null });
      const failed = { _tag: "Failed", ...named, reason: "The account is closed." } as const;
      yield* World.tell(failed, failed);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PaymentFailed"), 1);
      World.isWith(yield* viewOf(customerId, id), { balance: World.dollars(6000) });
    }),
  );

  test.effect("take the credit and a saved payment method, beginning with what is due first", () =>
    Effect.gen(function* () {
      yield* World.setRules({ applyCredit: false });
      const { id: customerId } = yield* World.addCustomer();
      const late = yield* invoiceFor(customerId, 2000, CalendarDate.make("2025-01-25"));
      const early = yield* invoiceFor(customerId, 1000);
      const id = yield* gather(customerId, [late, early]);
      yield* World.onAccount(customerId, Ledger.grant(Amount.Amount.make(1500), { _tag: "Adjusted", note: "Gift" }));
      World.isWith((yield* viewOf(customerId, id)).ways ?? {}, { credit: 1500 });
      yield* World.onAccount(customerId, Billing.payFromCredit(id));
      World.isWith(yield* World.invoiceNow(early), { status: "paid", credit: 1000 });
      World.isWith(yield* World.invoiceNow(late), { status: "unpaid", credit: 500 });
      assert.strictEqual(
        yield* answerOf(World.onAccount(customerId, Billing.payFromCredit(id))),
        "amount_exceeds_credit",
      );

      yield* World.addPayMethod(customerId);
      const [method] = yield* inquiry(ofAccount(customerId)(Payments.methods));
      const pay = Payments.pay({ customerId, id }, (yield* known(Effect.succeed(method))).id);
      yield* Effect.all([Effect.exit(pay), Effect.exit(pay)], { concurrency: "unbounded" });
      World.isWith(yield* World.invoiceNow(late), { status: "paid", paid: 1500 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );
});
