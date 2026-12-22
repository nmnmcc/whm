import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as InvoiceList from "#server/InvoiceList";
import * as Invoices from "#server/Invoices";
import { inquiry, known, operation } from "#server/Operation";
import * as Rewriting from "#server/Rewriting";

import { answerOf, telling } from "../support/desk.ts";
import * as World from "../support/world.ts";

const amountOf = (cents: number) => Amount.Amount.make(cents);
const line = (amount: number): Invoices.Line => ({
  kind: "manual",
  description: `Work for ${amount}`,
  amount: amountOf(amount),
  taxable: true,
});
const raise = (customerId: CustomerId, amounts: ReadonlyArray<number>, bill: Partial<Invoices.Bill> = {}) =>
  World.onAccount(
    customerId,
    Invoices.raise({ lines: Array.map(amounts, line), due: World.begin, owed: true, ...bill }),
  );
const view = (id: InvoiceId) => inquiry(Billing.staffView(id));
const vat = (percent: number) =>
  operation(
    Writer.use((writer) =>
      writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(percent * 1000) }),
    ),
  );

/** An invoice as the form shows it, with other values where they are given. */
const replace = (
  id: InvoiceId,
  change: (amount: number, index: number) => number | undefined = (amount) => amount,
  reason = "",
) =>
  Effect.gen(function* () {
    const { lines, notes } = yield* view(id);
    return yield* operation(
      Billing.withOwnerOf(id)(
        Rewriting.replace(id, {
          due: CalendarDate.make("2025-01-20"),
          notes,
          reason,
          lines: Array.flatMap(lines, ({ amount, description, id: item, taxable }, index) => {
            const changed = change(amount, index);
            return changed === undefined ? [] : [{ id: item, description, taxable, amount: amountOf(changed) }];
          }),
        }),
      ),
    );
  });
const merge = (customerId: CustomerId, invoices: ReadonlyArray<InvoiceId>) =>
  World.onAccount(customerId, Rewriting.merge({ invoices }));

const renewal = Effect.fnUntraced(function* (customerId: CustomerId) {
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(customerId, product);
  const { entries } = yield* inquiry(InvoiceList.list({ customerId }));
  const { id } = yield* known(Effect.succeed(entries[0]));
  return { service, first: id };
});

layer(World.layer, { buildPerTest: true })("An invoice that takes the place of another", (test) => {
  test.effect("has the taxes, the address and the number of the day on which it is issued", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      const { id: customerId } = yield* World.addCustomer();
      const old = yield* raise(customerId, [1000, 500], { notes: "Thank you" });
      yield* World.pay(old, "part", 300);
      yield* vat(20);
      const told = yield* telling(replace(old.id, (amount) => (amount === 500 ? 800 : amount), "Tax was missing"));
      assert.deepStrictEqual(told, ["CreditNoteIssued to Customer", "InvoiceCreated to Customer"]);
      const before = yield* view(old.id);
      World.isWith(before, { status: "cancelled", total: World.dollars(1500) });
      assert.deepStrictEqual(Array.map(before.corrections, Struct.pick(["number", "reason"])), [
        { number: "CN-1", reason: "Tax was missing" },
      ]);
      const { id } = yield* known(Effect.succeed(before.replacedBy ?? undefined));
      const after = yield* view(id);
      World.isWith(after, {
        status: "unpaid",
        notes: "Thank you",
        dueOn: "2025-01-20",
        total: World.dollars(2160),
        // What was paid for the old one counts.
        balance: World.dollars(1860),
        number: "INV-2",
      });
      assert.deepStrictEqual(Array.map(after.replaces, Struct.get("number")), ["INV-1"]);
      assert.strictEqual(yield* answerOf(replace(old.id)), "invoice_not_unpaid");
    }),
  );

  test.effect("is paid with what was paid for the old one, and the service goes on as if nothing had happened", () =>
    Effect.gen(function* () {
      // Credit is only used where somebody says so.
      yield* World.setRules({ applyCredit: false });
      const { id: customerId } = yield* World.addCustomer();
      const { first, service } = yield* renewal(customerId);
      const id = yield* replace(first);
      World.isWith(yield* World.invoiceNow(first), { status: "refunded", payable: 0, replacedById: id });
      World.isWith(yield* World.invoiceNow(id), { status: "paid", payable: 1000, credit: 1000, paid: 0 });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15", nextInvoice: "2025-02-15" });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      const { read } = yield* Database;
      const { invoiceId } = yield* known(read.query.orders.findFirst());
      assert.strictEqual(invoiceId, id);
      // For more than was paid, the time is not paid for until the rest is there.
      const dearer = yield* replace(id, () => 1500);
      World.isWith(yield* World.invoiceNow(dearer), { status: "unpaid", payable: 1500, credit: 1000 });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-01-15", nextInvoice: "2025-02-15" });
      yield* World.pay({ customerId, id: dearer }, "rest");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15" });
      // And for less, the rest is credit.
      yield* replace(dearer, () => 400);
      assert.strictEqual(yield* World.creditOf(customerId), 1100);
    }),
  );

  test.effect("has the time invoiced again of a line that it leaves out", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { service } = yield* renewal(customerId);
      yield* World.liveThrough("2025-02-01");
      const { entries } = yield* inquiry(InvoiceList.list({ customerId, status: "unpaid" }));
      const { id } = yield* known(Effect.succeed(entries[0]));
      World.isWith(yield* World.serviceNow(service.id), { nextInvoice: "2025-03-15" });
      const { lines } = yield* view(id);
      const replaced = operation(
        Billing.withOwnerOf(id)(
          Rewriting.replace(id, {
            due: World.begin,
            notes: "",
            reason: "",
            lines: [{ description: "Something else", amount: amountOf(10), taxable: false }],
          }),
        ),
      );
      assert.lengthOf(lines, 1);
      yield* replaced;
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15", nextInvoice: "2025-02-15" });
    }),
  );

  test.effect("cannot replace what is no invoice yet, or sold credit that the customer has", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const draft = yield* raise(customerId, [100], { draft: true });
      assert.strictEqual(yield* answerOf(replace(draft.id)), "invoice_not_final");
      const funds = yield* World.onAccount(customerId, Invoices.sellCredit(amountOf(500), false));
      yield* World.pay(funds, "funds");
      assert.strictEqual(yield* answerOf(replace(funds.id)), "invoice_sells_credit");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Invoices that become one", (test) => {
  test.effect("are cancelled with credit notes, and what was paid for them counts", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { service } = yield* renewal(customerId);
      yield* World.liveThrough("2025-02-01");
      const { entries } = yield* inquiry(InvoiceList.list({ customerId, status: "unpaid" }));
      const { id: renewalId } = yield* known(Effect.succeed(entries[0]));
      const work = yield* raise(customerId, [700, 300], { due: CalendarDate.make("2025-02-10") });
      yield* World.pay(work, "part", 250);
      const told = yield* telling(merge(customerId, [renewalId, work.id]));
      assert.deepStrictEqual(told, [
        "CreditNoteIssued to Customer",
        "CreditNoteIssued to Customer",
        "InvoiceCreated to Customer",
      ]);
      const [merged, ...others] = (yield* inquiry(InvoiceList.list({ customerId, status: "unpaid" }))).entries;
      assert.deepStrictEqual(others, []);
      World.isWith(merged, { total: World.dollars(2000), balance: World.dollars(1750), dueOn: "2025-02-10" });
      const { id } = yield* known(Effect.succeed(merged));
      const { lines, replaces } = yield* view(id);
      assert.deepStrictEqual(Array.map(lines, Struct.get("amount")), Array.map([1000, 700, 300], amountOf));
      assert.deepStrictEqual(Array.map(replaces, Struct.get("status")), ["cancelled", "cancelled"]);
      yield* World.pay({ customerId, id }, "rest");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-15" });
    }),
  );

  test.effect("are all unpaid, and all of the same customer", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace");
      const one = yield* raise(customerId, [100]);
      const paid = yield* raise(customerId, [100]);
      yield* World.pay(paid, "payment");
      const foreign = yield* raise(grace.id, [100]);
      const draft = yield* raise(customerId, [100], { draft: true });
      assert.strictEqual(yield* answerOf(merge(customerId, [one.id, paid.id])), "invoice_not_unpaid");
      assert.strictEqual(yield* answerOf(merge(customerId, [one.id, draft.id])), "invoice_not_unpaid");
      assert.strictEqual(yield* answerOf(merge(customerId, [one.id, foreign.id])), "NotFound");
      World.isWith(yield* World.invoiceNow(one.id), { status: "unpaid", payable: 100 });
      // Of two at the same time, one finds nothing to merge any more.
      const other = yield* raise(customerId, [200]);
      const answers = yield* Effect.all(
        Array.makeBy(2, () => answerOf(merge(customerId, [one.id, other.id]))),
        { concurrency: "unbounded" },
      );
      assert.sameMembers(answers, ["done", "invoice_not_unpaid"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A draft", (test) => {
  test.effect("is made of any invoice, and sells nothing twice", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { first, service } = yield* renewal(customerId);
      const id = yield* operation(Billing.withOwnerOf(first)(Rewriting.copy(first)));
      const copy = yield* view(id);
      World.isWith(copy, { status: "draft", number: null, total: World.dollars(1000), replaces: [], replacedBy: null });
      assert.deepStrictEqual(Array.map(copy.lines, Struct.get("kind")), ["manual"]);
      yield* operation(Billing.withOwnerOf(id)(Invoices.publish(id, false)));
      yield* World.pay({ customerId, id }, "again");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15" });
    }),
  );

  test.effect("becomes two, of which neither is empty", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* vat(10);
      const { id: customerId } = yield* World.addCustomer();
      const draft = yield* raise(customerId, [105, 105, 1000], { draft: true, notes: "Thank you" });
      const { lines } = yield* view(draft.id);
      const ids = Array.map(lines, Struct.get("id"));
      const split = (chosen: typeof ids) =>
        operation(Billing.withOwnerOf(draft.id)(Rewriting.split(draft.id, { lines: chosen })));
      assert.strictEqual(yield* answerOf(split(ids)), "draft_keeps_no_line");
      const id = yield* split(ids.slice(0, 1));
      World.isWith(yield* view(draft.id), { status: "draft", total: World.dollars(1216) });
      World.isWith(yield* view(id), { status: "draft", total: World.dollars(116), notes: "Thank you" });
      // Those lines are on the other one now.
      assert.strictEqual(yield* answerOf(split(ids.slice(0, 1))), "NotFound");
      const issued = yield* raise(customerId, [100, 100]);
      const others = Array.map((yield* view(issued.id)).lines, Struct.get("id"));
      const late = operation(Billing.withOwnerOf(issued.id)(Rewriting.split(issued.id, { lines: others.slice(0, 1) })));
      assert.strictEqual(yield* answerOf(late), "invoice_not_draft");
    }),
  );
});
