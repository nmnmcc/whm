import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import type { CreditNoteInput } from "#domain/Corrections";
import type { CustomerId, InvoiceId, ProductId, ServiceId } from "#domain/Ids";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as DomainExtras from "#server/DomainExtras";
import * as Holdings from "#server/Holdings";
import { inquiry, known, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Takes a payment of an invoice out of the books that came under some name. */
const strike = Effect.fnUntraced(function* (id: InvoiceId, name: string) {
  const { payments } = yield* inquiry(Billing.staffView(id));
  const payment = yield* Effect.fromOption(Array.findFirst(payments, ({ reference }) => reference === name));
  yield* Payments.strike(payment.id);
});

const debit = (id: InvoiceId, amount: number) =>
  operation(
    Billing.withOwnerOf(id)(
      Billing.debit(id, {
        lines: [{ description: "Travel", amount: Amount.Positive.make(amount), taxable: true }],
        reason: "",
        due: World.begin,
        notify: false,
      }),
    ),
  );

const credit = (id: InvoiceId, time: CreditNoteInput["time"]) =>
  Effect.flatMap(World.invoiceNow(id), ({ items }) =>
    operation(
      Billing.withOwnerOf(id)(
        Billing.credit(id, {
          lines: Array.map(items, (item) => ({ id: item.id, amount: item.amount })),
          reason: "",
          time,
          notify: false,
        }),
      ),
    ),
  );

const changed = Effect.fnUntraced(function* (customerId: CustomerId, id: ServiceId, productId: ProductId) {
  const { choices, cycle, quantity } = yield* World.serviceNow(id);
  return yield* World.onAccount(customerId, Upgrades.order(id, { productId, cycle, quantity, choices }));
});

/** A service that was changed to a bigger plan on the 20th, for which the money turned out to be none. */
const struckChange = Effect.gen(function* () {
  yield* World.setRules({ suspendAfter: 3, terminateAfter: 30 });
  const { id: customerId } = yield* World.addCustomer();
  const small = yield* World.addProduct({ prices: { monthly: 1000 } });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, package: "business" });
  yield* World.makeExchangeable(small, big);
  const { id } = yield* World.running(customerId, small);
  yield* World.setDay("2025-01-20");
  const invoice = yield* known(changed(customerId, id, big));
  yield* World.pay(invoice, "change");
  yield* World.work;
  yield* strike(invoice.id, "change");
  return { customerId, id, small, big, invoice };
});

const statusOf = (id: ServiceId) => Effect.map(World.serviceNow(id), ({ status }) => status);

const timesOf = Effect.fnUntraced(function* (tag: string) {
  const { read } = yield* Database;
  const all = yield* read.query.activities.findMany({ columns: { activity: true } });
  return Array.filter(all, ({ activity }) => activity._tag === tag).length;
});

layer(World.layer, { buildPerTest: true })("When its payment turns out to be none", (test) => {
  test.effect("a change that was made is owed for, and its service suspended until it is paid", () =>
    Effect.gen(function* () {
      const { big, customerId, id, invoice, small } = yield* struckChange;
      const open = yield* World.invoiceNow(invoice.id);
      assert.strictEqual(yield* inquiry(Services.suspensionFor(open)), "2025-01-23");
      World.isWith(yield* World.serviceNow(id), { status: "active", productId: big, nextDue: "2025-02-15" });
      // Nobody gets another plan before the one that they have is paid for, nor rid of that debt by asking.
      assert.strictEqual(yield* answerOf(changed(customerId, id, small)), "invoice_renewal_exists");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
      yield* World.liveThrough("2025-01-22");
      assert.strictEqual(yield* statusOf(id), "active");
      yield* World.liveThrough("2025-01-23");
      assert.strictEqual(yield* statusOf(id), "suspended");
      yield* World.pay(invoice, "again");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { status: "active", productId: big, nextDue: "2025-02-15" });
      assert.strictEqual(yield* timesOf("UpgradeApplied"), 1);
    }),
  );

  test.effect("a change that was made stays on its invoice when the renewal is billed", () =>
    Effect.gen(function* () {
      const { customerId, id, invoice } = yield* struckChange;
      yield* World.setRules({ suspendAfter: null });
      yield* World.liveThrough("2025-02-05");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
      assert.deepStrictEqual(
        Array.map(yield* World.unpaid(customerId), ({ payable }): number => payable),
        [2516, 4000],
      );
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );

  test.effect("a change that is owed for keeps its service with its customer", () =>
    Effect.gen(function* () {
      const { id } = yield* struckChange;
      const bob = yield* World.addCustomer("Bob");
      assert.strictEqual(yield* answerOf(operation(Holdings.giveService(id, bob.id))), "handover_unpaid");
    }),
  );

  test.effect("a change is owed for no more once staff give it away", () =>
    Effect.gen(function* () {
      const { big, id, invoice } = yield* struckChange;
      yield* World.liveThrough("2025-01-23");
      assert.strictEqual(yield* statusOf(id), "suspended");
      yield* credit(invoice.id, "waived");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { status: "active", productId: big });
    }),
  );

  test.effect("what is paid for once is owed for, and suspended until it is paid", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3, terminateAfter: 10 });
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { onetime: 1000 }, values: { payType: "onetime" } });
      const { invoice } = yield* World.order(customerId, {
        products: [{ ...World.cartProduct(plan), cycle: "onetime" }],
      });
      yield* World.pay(invoice, "once");
      yield* World.work;
      const { read } = yield* Database;
      const { id } = yield* known(read.query.services.findFirst());
      yield* World.liveThrough("2025-01-25");
      assert.strictEqual(yield* statusOf(id), "active");
      yield* strike(invoice.id, "once");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", dueOn: "2025-01-25" });
      yield* World.liveThrough("2025-01-28");
      assert.strictEqual(yield* statusOf(id), "suspended");
      yield* World.pay(invoice, "again");
      yield* World.work;
      assert.strictEqual(yield* statusOf(id), "active");
      yield* strike(invoice.id, "again");
      yield* World.liveThrough("2025-02-07");
      assert.strictEqual(yield* statusOf(id), "suspended");
      yield* World.liveThrough("2025-02-08");
      assert.strictEqual(yield* statusOf(id), "terminated");
    }),
  );

  test.effect("the last instalment is due again, though everything was paid", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3 });
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { periods: 2 } });
      const { id } = yield* World.running(customerId, plan);
      yield* World.liveThrough("2025-02-05");
      const last = yield* known(Effect.map(World.unpaid(customerId), ([invoice]) => invoice));
      yield* World.pay(last, "last");
      World.isWith(yield* World.serviceNow(id), { status: "completed", nextDue: "2025-03-15" });
      yield* strike(last.id, "last");
      World.isWith(yield* World.serviceNow(id), { status: "active", nextDue: "2025-02-15" });
      yield* World.liveThrough("2025-02-18");
      assert.strictEqual(yield* statusOf(id), "suspended");
      yield* World.pay(last, "again");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { status: "completed", nextDue: "2025-03-15" });
    }),
  );

  test.effect("an extra of a domain is switched off until it is paid, and billed once", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: Amount.Amount.make(365) });
      const { domain } = yield* World.holding();
      yield* World.setDay("2025-02-16");
      const invoice = yield* known(World.onAccount(domain.customerId, DomainExtras.order(domain.id, "idProtection")));
      const now = Effect.gen(function* () {
        yield* World.work;
        const { extras } = yield* World.domainNow(domain.id);
        const { idProtection } = yield* World.knownAt(domain.name);
        return [...Array.map(extras, ({ status }) => status), idProtection];
      });
      yield* World.pay(invoice, "extra");
      assert.deepStrictEqual(yield* now, ["active", true]);
      yield* strike(invoice.id, "extra");
      assert.deepStrictEqual(yield* now, ["pending", false]);
      yield* World.pay(invoice, "again");
      assert.deepStrictEqual(yield* now, ["active", true]);
      assert.lengthOf(yield* World.unpaid(domain.customerId), 0);
    }),
  );

  test.effect("what a debit note asked for is owed, and what was delivered before it stays", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      yield* World.pay(invoice, "first");
      const { read } = yield* Database;
      const { id } = yield* known(read.query.services.findFirst());
      yield* debit(invoice.id, 100);
      yield* World.setDay("2025-01-20");
      yield* World.pay(invoice, "note");
      yield* strike(invoice.id, "note");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", paid: 1000, paidOn: World.begin });
      World.isWith(yield* World.serviceNow(id), { nextDue: "2025-02-15" });
      yield* strike(invoice.id, "first");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", paid: 0, paidOn: null });
      World.isWith(yield* World.serviceNow(id), { nextDue: "2025-01-15" });
      yield* World.pay(invoice, "all");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1100, paidOn: "2025-01-20" });
      World.isWith(yield* World.serviceNow(id), { nextDue: "2025-02-15" });
    }),
  );
});
