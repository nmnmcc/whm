import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Schema, String, Struct } from "effect";
import { Headers } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import type { HoldInput } from "#domain/Hold";
import type { InvoiceId } from "#domain/Ids";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Holds from "#server/Holds";
import { inquiry, known, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Rewriting from "#server/Rewriting";
import * as Worker from "#server/Worker";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const hold = (id: InvoiceId, input: HoldInput) => operation(Billing.withOwnerOf(id)(Holds.put(id, input)));
const release = (id: InvoiceId) => operation(Billing.withOwnerOf(id)(Holds.release(id)));
const until = (day: string) => ({ _tag: "Payment" as const, until: CalendarDate.make(day) });

/** What the processor says in a notification. */
const tell = Effect.fnUntraced(function* (...events: typeof World.Reported.Type) {
  const body = yield* Schema.encodeEffect(World.Reported)(events);
  yield* Payments.notified("stripe", { headers: Headers.fromInput({ signature: "right" }), body }, "192.0.2.1");
});

const tags = Effect.map(
  inquiry(Database.use(({ read }) => read.query.activities.findMany({ columns: { activity: true } }))),
  Array.map(({ activity }) => activity._tag),
);

/** A service whose renewal is due on the 15th of February and not paid. */
const renewed = Effect.fnUntraced(function* (token?: string) {
  yield* World.setRules({
    terminateAfter: 10,
    lateFee: { after: 2, fee: { _tag: "Fixed", amount: 250 }, minimum: null },
  });
  const { id: customerId } = yield* World.addCustomer();
  const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
  if (token !== undefined) yield* World.addPayMethod(customerId, token);
  yield* World.liveThrough("2025-02-01");
  const [invoice] = yield* World.unpaid(customerId);
  return { customerId, service, invoice: yield* known(Effect.succeed(invoice)) };
});

layer(World.layer, { buildPerTest: true })("While a payment is under way", (test) => {
  test.effect("nothing is reminded of, charged, fined, suspended or deleted, until it has arrived", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { invoice, service } = yield* renewed("bank");
      const called = Effect.map(Ref.get(calls), (all) => Array.filter(all, String.startsWith("charge")));
      const reminded = Effect.map(
        Effect.all([World.mailsOf("InvoiceReminder"), World.mailsOf("InvoiceOverdue")]),
        ([before, after]) => before + after,
      );
      yield* World.liveThrough("2025-02-15");
      World.isWith(yield* World.invoiceNow(invoice.id), {
        status: "unpaid",
        hold: { _tag: "Payment", gateway: "stripe", reference: "charge-INV-2", until: "2025-03-01" },
      });
      const mails = yield* reminded;
      for (const day of ["2025-02-18", "2025-02-26", "2025-03-01"]) yield* World.liveThrough(day);
      assert.strictEqual(yield* reminded, mails);
      assert.deepStrictEqual(yield* called, ["charge INV-2"]);
      World.isWith(yield* World.invoiceNow(invoice.id), { payable: 1000, lateFeeAdded: false });
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });

      const paid = { _tag: "Paid", invoiceId: invoice.id, reference: "charge-INV-2", fee: null, kept: null } as const;
      yield* tell({ ...paid, amount: World.dollars(1000) });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", hold: null });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-15" });
      // What the processor told before may arrive once more.
      yield* tell({ _tag: "Pending", invoiceId: invoice.id, reference: "charge-INV-2" });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", hold: null });
    }),
  );

  test.effect("nobody can pay a second time", () =>
    Effect.gen(function* () {
      const { customerId, invoice } = yield* renewed();
      const { id } = invoice;
      yield* World.addPayMethod(customerId);
      yield* World.onAccount(customerId, Billing.adjustCredit({ amount: World.dollars(400).amount, note: "Gift" }));
      const { id: method } = yield* known(Effect.map(inquiry(Payments.methodsOf(customerId)), (methods) => methods[0]));
      yield* tell({ _tag: "Pending", invoiceId: id, reference: "debit-1" });
      const answers = yield* Effect.all([
        answerOf(Payments.checkout({ customerId, id }, "stripe")),
        answerOf(Payments.pay({ customerId, id }, method)),
        answerOf(Payments.collect(id, method)),
        answerOf(World.onAccount(customerId, Billing.payFromCredit(id))),
      ]);
      assert.deepStrictEqual(Array.dedupe(answers), ["payment_under_way"]);
      // A charge that was ordered before has nothing to do any more.
      assert.isUndefined(yield* Worker.handle({ _tag: "Charge", invoiceId: id }, 1));
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", paid: 0 });
      assert.strictEqual(yield* World.mailsOf("PaymentFailed"), 0);
    }),
  );

  test.effect("all goes on when it fails, and the customer is told", () =>
    Effect.gen(function* () {
      const { invoice, service } = yield* renewed();
      const { id } = invoice;
      const failed = { _tag: "Failed", invoiceId: id, reason: "The account is closed." } as const;
      yield* World.liveThrough("2025-02-14");
      yield* tell({ _tag: "Pending", invoiceId: id, reference: "debit-1" });
      yield* tell({ ...failed, reference: "debit-0" });
      assert.isNotNull((yield* World.invoiceNow(id)).hold);
      yield* World.liveThrough("2025-02-19");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });

      yield* tell({ ...failed, reference: "debit-1" }, { ...failed, reference: "debit-1" });
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", hold: null });
      yield* World.liveThrough("2025-02-20");
      assert.strictEqual(yield* World.mailsOf("PaymentFailed"), 1);
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 1);
      World.isWith(yield* World.invoiceNow(id), { payable: 1250 });
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
    }),
  );

  test.effect("that failed on the page of the processor, nobody is told again", () =>
    Effect.gen(function* () {
      const { invoice } = yield* renewed();
      yield* tell({ _tag: "Failed", invoiceId: invoice.id, reference: "card-1", reason: "Declined" });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PaymentFailed"), 0);
      assert.notInclude(yield* tags, "ChargeFailed");
    }),
  );

  test.effect("a service that was suspended before stays so, but is not deleted", () =>
    Effect.gen(function* () {
      const { invoice, service } = yield* renewed();
      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* tell({ _tag: "Pending", invoiceId: invoice.id, reference: "debit-1" });
      yield* World.liveThrough("2025-02-26");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* World.pay(invoice, "debit-1");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
    }),
  );

  test.effect("it is waited for until the day that staff say, and not longer", () =>
    Effect.gen(function* () {
      const { invoice } = yield* renewed();
      const { id } = invoice;
      assert.strictEqual(yield* answerOf(hold(id, until("2025-01-31"))), "due_too_early");
      yield* hold(id, until("2025-02-20"));
      yield* World.liveThrough("2025-02-20");
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 0);
      yield* World.liveThrough("2025-02-21");
      World.isWith(yield* World.invoiceNow(id), { hold: null });
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 1);
      assert.include(yield* tags, "PaymentMissing");
    }),
  );

  test.effect("staff enter what arrived, and what is missing is owed as before", () =>
    Effect.gen(function* () {
      const { invoice } = yield* renewed();
      yield* hold(invoice.id, until("2025-02-20"));
      yield* World.pay(invoice, "transfer-1", 600);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", paid: 600, hold: null });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An invoice that somebody else collects", (test) => {
  test.effect("is not reminded of, charged or fined, but what it was for is suspended", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId, invoice, service } = yield* renewed();
      const { id } = invoice;
      yield* hold(id, { _tag: "Collections" });
      yield* World.addPayMethod(customerId);
      yield* World.liveThrough("2025-02-20");
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 0);
      assert.notInclude(yield* Ref.get(calls), "charge INV-2");
      World.isWith(yield* World.invoiceNow(id), { payable: 1000, lateFeeAdded: false });
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });

      const listed = Effect.fnUntraced(function* (kind: "Collections" | "Payment") {
        const { entries } = yield* inquiry(Billing.staffList({ hold: kind }));
        return Array.map(entries, Struct.pick(["id", "hold"]));
      });
      assert.deepStrictEqual(yield* listed("Collections"), [{ id, hold: "Collections" }]);
      assert.deepStrictEqual(yield* listed("Payment"), []);

      // The customer may still pay here.
      yield* World.pay(invoice, "late");
      World.isWith(yield* World.invoiceNow(id), { status: "paid", hold: null });
    }),
  );

  test.effect("does not become part of another one before it is taken back", () =>
    Effect.gen(function* () {
      const { customerId, invoice } = yield* renewed();
      const { id } = invoice;
      yield* World.liveThrough("2025-03-01");
      const all = Array.map(yield* World.unpaid(customerId), Struct.get("id"));
      const merging = World.onAccount(customerId, Rewriting.merge({ invoices: all }));
      yield* hold(id, { _tag: "Collections" });
      assert.strictEqual(yield* answerOf(merging), "invoice_on_hold");
      yield* release(id);
      yield* release(id);
      assert.strictEqual(
        Array.countBy(yield* tags, (tag) => tag === "InvoiceReleased"),
        1,
      );
      yield* merging;
      World.isWith(yield* World.invoiceNow(id), { status: "cancelled" });
      assert.strictEqual(yield* answerOf(hold(id, { _tag: "Collections" })), "invoice_not_unpaid");
    }),
  );
});
