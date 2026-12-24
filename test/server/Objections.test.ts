/** Customers who say what is wrong with an invoice, and what becomes of the invoice until staff have looked into it. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, DepartmentId, InvoiceId } from "#domain/Ids";
import type { Objection } from "#domain/Objections";
import * as Billing from "#server/Billing";
import * as Filing from "#server/Filing";
import * as Invoices from "#server/Invoices";
import * as Objections from "#server/Objections";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Rewriting from "#server/Rewriting";
import * as Settings from "#server/Settings";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, answerOf, asAdmin, staffView, view } from "../support/desk.ts";
import * as World from "../support/world.ts";

const wrong: Objection = {
  kind: "amount",
  itemId: null,
  expected: Amount.make(400),
  message: "We agreed on less.",
};

const object = (customerId: CustomerId, id: InvoiceId, values: Partial<Objection> = {}) =>
  World.onAccount(customerId, Objections.raise(id, { ...wrong, ...values }, []));
const seen = (customerId: CustomerId, id: InvoiceId) => inquiry(ofAccount(customerId)(OwnInvoices.view(id)));

/** Staff have a week to look into objections. */
const looking = Effect.gen(function* () {
  const departmentId = yield* addDepartment("Finance");
  yield* World.setRules({ objections: { departmentId, days: 7 }, suspendAfter: null, overdueNoticeDays: [1, 9] });
  return departmentId;
});

/** What a customer owes for some work. */
const billed = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { id } = yield* World.onAccount(
    customerId,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.make(1000), taxable: false }],
      due: CalendarDate.make("2025-02-15"),
    }),
  );
  return { customerId, id };
});
const stranger = Effect.flatMap(World.addCustomer("Mallory"), ({ id }) => billed(id));

/** The renewal of a service, which is due on the 15th of February. */
const renewed = Effect.gen(function* () {
  const departmentId = yield* looking;
  const { id: customerId } = yield* World.addCustomer();
  const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
  yield* World.liveThrough("2025-02-14");
  const [invoice] = yield* World.unpaid(customerId);
  const { id } = yield* known(Effect.succeed(invoice));
  return { customerId, departmentId, id, service };
});

/** The departments that the rules name. */
const named = Effect.map(inquiry(Settings.view), Struct.pick(["handWork", "objections"]));

const remove = (id: DepartmentId, values: Parameters<typeof Support.removeDepartment>[1] = {}) =>
  operation(Support.removeDepartment(id, values));

layer(World.layer, { buildPerTest: true })("An objection to an invoice", (test) => {
  test.effect("is a ticket that says what is wrong, and leaves the invoice alone for some days", () =>
    Effect.gen(function* () {
      const { customerId, departmentId, id, service } = yield* renewed;
      const { lines, objecting } = yield* seen(customerId, id);
      World.isWith(objecting ?? undefined, { _tag: "Possible", department: { en: "Finance" }, until: "2025-02-21" });
      const [line] = lines;
      const { description, id: itemId } = yield* known(Effect.succeed(line));

      const { id: ticketId, number } = yield* object(customerId, id, { itemId });
      const { hold, objecting: raised, ways } = yield* seen(customerId, id);
      assert.deepStrictEqual({ hold, raised }, { hold: "Objection", raised: { _tag: "Raised", ticket: number } });
      // They can still pay it.
      assert.isNotNull(ways);

      const { invoices, replies, subject } = yield* view(customerId, number);
      assert.strictEqual(subject, "Correction of invoice INV-2");
      assert.deepStrictEqual(Array.map(invoices, Struct.get("id")), [id]);
      assert.deepStrictEqual(Array.map(replies, Struct.get("message")), [
        `Type: Quantity or amount\nDescription: ${description}\nAmount: US$10.00\nExpected amount: US$4.00\n\nWe agreed on less.`,
      ]);
      const ada = yield* addAdmin("Ada", [departmentId]);
      World.isWith((yield* staffView(ada, ticketId)).service ?? undefined, { id: service.id });
      World.isWith(yield* inquiry(Billing.staffView(id)), { objection: { id: ticketId, number } });

      // The first notice would be sent on the 16th.
      yield* World.liveThrough("2025-02-21");
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 0);
      yield* World.liveThrough("2025-02-24");
      World.isWith(yield* World.invoiceNow(id), { hold: null, status: "unpaid" });
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 1);
    }),
  );

  test.effect("is raised once, by whom the invoice belongs to, and where the operator wants it", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      const other = yield* stranger;
      assert.strictEqual(yield* answerOf(object(other.customerId, id)), "NotFound");
      const [foreign] = (yield* World.invoiceNow(other.id)).items;
      const { id: itemId } = yield* known(Effect.succeed(foreign));
      assert.strictEqual(yield* answerOf(object(customerId, id, { itemId })), "NotFound");

      yield* object(customerId, id);
      assert.strictEqual(yield* answerOf(object(customerId, id)), "invoice_objected");
      yield* World.setRules({ objections: null });
      assert.isNull((yield* seen(other.customerId, other.id)).objecting);
      assert.strictEqual(yield* answerOf(object(other.customerId, other.id)), "objections_off");
    }),
  );

  test.effect("changes nothing about an invoice that is paid, or for which money comes", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      yield* World.pay(yield* World.invoiceNow(id), "by hand");
      World.isWith((yield* seen(customerId, id)).objecting ?? undefined, { _tag: "Possible", until: null });
      yield* object(customerId, id);
      World.isWith(yield* World.invoiceNow(id), { status: "paid", hold: null });
    }),
  );

  test.effect("does not keep staff from putting the invoice right", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      yield* object(customerId, id);
      const invoice = yield* World.invoiceNow(id);
      const [line] = invoice.items;
      const { description, id: lineId } = yield* known(Effect.succeed(line));
      yield* World.onAccount(
        customerId,
        Rewriting.replace(id, {
          due: invoice.dueOn,
          notes: "",
          reason: "",
          lines: [{ id: lineId, description, amount: Amount.make(400), taxable: false }],
        }),
      );
      World.isWith(yield* seen(customerId, id), { status: "cancelled", hold: null });
      const [right] = yield* World.unpaid(customerId);
      World.isWith(right, { total: 400 });
    }),
  );

  test.effect("follows its ticket into another one, and is gone with it", () =>
    Effect.gen(function* () {
      const { customerId, departmentId, id } = yield* renewed;
      const next = yield* billed(customerId);
      const other = yield* stranger;
      const ada = yield* addAdmin("Ada", [departmentId]);
      const bill = yield* object(customerId, id);
      const second = yield* object(customerId, next.id);
      const third = yield* object(other.customerId, other.id);

      yield* operation(Filing.merge({ tickets: [bill.id, second.id, third.id] })).pipe(asAdmin(ada));
      const { invoices } = yield* staffView(ada, bill.id);
      assert.deepStrictEqual(Array.map(invoices, Struct.get("id")), [id, next.id]);
      World.isWith((yield* seen(customerId, next.id)).objecting ?? undefined, { _tag: "Raised", ticket: bill.number });
      World.isWith((yield* seen(other.customerId, other.id)).objecting ?? undefined, { _tag: "Possible" });

      yield* operation(Filing.remove(bill.id)).pipe(asAdmin(ada));
      World.isWith((yield* seen(customerId, id)).objecting ?? undefined, { _tag: "Possible" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A department that the rules name", (test) => {
  test.effect("goes only if another one takes its place there", () =>
    Effect.gen(function* () {
      const first = yield* addDepartment("Desk");
      const second = yield* addDepartment("Finance");
      const third = yield* addDepartment("Sales");
      yield* World.setRules({ handWork: first, objections: { departmentId: second, days: 7 } });
      assert.strictEqual(yield* answerOf(remove(first)), "in_use");
      assert.strictEqual(yield* answerOf(remove(second)), "in_use");
      yield* remove(first, { successor: third });
      yield* remove(second, { successor: third });
      assert.deepStrictEqual(yield* named, { handWork: third, objections: { departmentId: third, days: 7 } });
      assert.strictEqual(
        yield* answerOf(operation(Settings.save({ handWork: first })).pipe(asAdmin(yield* addAdmin("Ada", [])))),
        "reference_missing",
      );
    }),
  );
});
