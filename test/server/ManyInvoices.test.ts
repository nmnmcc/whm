import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { Refund } from "#domain/Payments";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import { inquiry } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Transactions from "#server/Transactions";

import * as World from "../support/world.ts";

const invoiceFor = (customerId: CustomerId, amount = 1000, due = "2025-02-01") =>
  World.onAccount(
    customerId,
    Effect.map(
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.make(amount), taxable: false }],
        due: CalendarDate.make(due),
      }),
      Struct.get("id"),
    ),
  );

const draftFor = (customerId: CustomerId) =>
  World.onAccount(
    customerId,
    Billing.write({
      due: CalendarDate.make("2025-02-01"),
      notes: "",
      lines: [{ description: "Work", amount: Amount.make(1000), taxable: false }],
    }),
  );

const statusOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), Struct.get("status"));

/** How often the log says that something was done. */
const logged = (tag: string) =>
  Effect.map(
    Database.use(({ read }) => read.query.activities.findMany({ columns: { activity: true } })),
    (all) => Array.filter(all, ({ activity }) => activity._tag === tag).length,
  );

layer(World.layer, { buildPerTest: true })("Several invoices", (test) => {
  test.effect("are sent again, each to its own customer, and the log has each of them", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const charles = yield* World.addCustomer("Charles Babbage");
      const ids = [yield* invoiceFor(ada.id), yield* invoiceFor(ada.id), yield* invoiceFor(charles.id)];
      yield* World.work;
      const before = yield* World.mailsOf("InvoiceCreated");
      assert.deepStrictEqual(yield* Billing.onEach(ids, Billing.resend), []);
      yield* World.work;
      assert.strictEqual((yield* World.mailsOf("InvoiceCreated")) - before, 3);
      assert.strictEqual(yield* logged("InvoiceResent"), 3);
    }),
  );

  test.effect("are done as far as the rules allow, and the others are told with the reason", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const paid = yield* invoiceFor(id);
      yield* World.pay({ id: paid, customerId: id }, "T-1", 1000);
      const unpaid = yield* invoiceFor(id);
      const draft = yield* draftFor(id);
      const due = CalendarDate.make("2025-03-01");
      assert.deepStrictEqual(yield* Billing.onEach([paid, unpaid, draft], (each) => Invoices.defer(each, due)), [
        { id: paid, rule: "invoice_not_unpaid" },
        { id: draft, rule: "invoice_not_unpaid" },
      ]);
      World.isWith(yield* World.invoiceNow(unpaid), { dueOn: "2025-03-01" });

      const until = CalendarDate.make("2025-02-01");
      const put = (each: InvoiceId) => Holds.put(each, { _tag: "Payment", until });
      assert.deepStrictEqual(Array.map(yield* Billing.onEach([unpaid, paid], put), Struct.get("id")), [paid]);

      const refused = yield* Billing.onEach([paid, unpaid, draft], (each) =>
        Billing.cancel(each, { reason: "Ordered twice", time: "rebilled" }),
      );
      assert.deepStrictEqual(Array.map(refused, Struct.get("id")), [paid]);
      assert.deepStrictEqual(yield* Effect.forEach([paid, unpaid, draft], statusOf), [
        "paid",
        "cancelled",
        "cancelled",
      ]);
      const { corrections } = yield* inquiry(Billing.staffView(unpaid));
      assert.deepStrictEqual(Array.map(corrections, Struct.get("reason")), ["Ordered twice"]);
    }),
  );
});

const back = (invoiceId: InvoiceId, amount: number, way: Refund["way"]): Refund => ({
  invoiceId,
  amount: Positive.make(amount),
  way,
  reason: "Too slow",
  notify: false,
});

/** An invoice that was paid in cash, and what paid it. */
const paidInvoice = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const id = yield* invoiceFor(customerId, 5000);
  yield* World.onAccount(
    customerId,
    Transactions.pay(id, {
      gateway: "Cash",
      reference: "",
      amount: Positive.make(5000),
      fee: Amount.make(0),
      paidOn: World.begin,
      note: "",
      notify: false,
    }),
  );
  const { payments } = yield* inquiry(Billing.staffView(id));
  return { id, customerId, payment: Array.getUnsafe(payments, 0).id };
});

layer(World.layer, { buildPerTest: true })("A refund", (test) => {
  test.effect("tells which credit note it took, whether it becomes credit or was paid by hand", () =>
    Effect.gen(function* () {
      const { customerId, id, payment } = yield* paidInvoice;
      const first = yield* Payments.refund(payment, back(id, 1000, { _tag: "External", reference: "" }));
      const second = yield* Payments.refund(payment, back(id, 1000, { _tag: "External", reference: "" }));
      const third = yield* Payments.refund(payment, back(id, 2000, { _tag: "Credit" }));
      const { corrections } = yield* inquiry(Billing.staffView(id));
      assert.deepStrictEqual(
        Array.flatMap([first, second, third], (outcome) => outcome.corrections),
        Array.map(corrections, Struct.pick(["id", "number"])),
      );
      assert.deepStrictEqual(Array.map(corrections, Struct.get("reason")), ["Too slow", "Too slow", "Too slow"]);
      assert.isTrue(first.isBooked);
      assert.strictEqual(yield* World.creditOf(customerId), 2000);
    }),
  );

  test.effect("takes no credit note if the invoice is owed again", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId, 5000);
      yield* World.pay({ id, customerId }, "T-1", 2000);
      const { payments } = yield* inquiry(Billing.staffView(id));
      const { id: payment } = Array.getUnsafe(payments, 0);
      assert.deepStrictEqual(yield* Payments.refund(payment, back(id, 500, { _tag: "External", reference: "R-1" })), {
        isBooked: true,
        corrections: [],
      });
    }),
  );
});
