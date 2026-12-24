import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, pipe, Ref, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import type { RenewalChoice } from "#domain/Renewals";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Endings from "#server/Endings";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

const statusOf = (id: CustomerId) =>
  Effect.map(
    Database.use(({ read }) => read.query.customers.findFirst({ where: { id }, columns: { status: true } })),
    (found) => found?.status,
  );
const work = (amount: number): Invoices.Line => ({
  kind: "manual",
  description: "Work",
  amount: Amount.Amount.make(amount),
  taxable: false,
});

const twice = (day: string) => Effect.andThen(World.liveThrough(day), World.liveThrough(day));

/** Another due day for one service alone, whose days until then are paid. */
const to = (day: string) => ({ day: CalendarDate.CalendarDate.make(day), others: [], isBilled: true });

layer(World.layer, { buildPerTest: true })("Renewals", (test) => {
  test.effect("a service is billed once before it is due, suspended when that stays unpaid, and runs again", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));

      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-01");
      const [renewal, ...more] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      assert.lengthOf(more, 0);
      World.isWith(renewal, { dueOn: "2025-02-15" });
      World.isWith(renewal.items[0], { periodStart: "2025-02-15", periodEnd: "2025-03-15" });

      yield* World.liveThrough("2025-02-17");
      World.isWith(yield* World.serviceNow(serviceId), { status: "active" });
      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended", suspension: { _tag: "Overdue" } });

      yield* World.pay(renewal, "renewal");
      yield* World.work;
      World.isWith(yield* World.serviceNow(serviceId), { status: "active", nextDue: "2025-03-15" });
    }),
  );

  test.effect("the daily work takes an unpaid service from the reminder to its end, each step once", () =>
    Effect.gen(function* () {
      const { accounts, calls } = yield* World.Outside;
      yield* World.setRules({
        terminateAfter: 10,
        lateFee: { after: 2, fee: { _tag: "Fixed", amount: 250 }, minimum: null },
      });
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));

      yield* twice("2025-02-01");
      yield* twice("2025-02-10");
      assert.strictEqual(yield* World.mailsOf("InvoiceReminder"), 1);
      yield* twice("2025-02-17");
      const [late] = yield* World.unpaid(id);
      World.isWith(late, { total: 1000, payable: 1250 });
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 1);
      yield* twice("2025-02-19");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* twice("2025-02-26");
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated" });
      assert.strictEqual(Array.fromIterable(yield* Ref.get(accounts)).length, 0);
      assert.deepStrictEqual(yield* Ref.get(calls), [
        "create example.com",
        "suspend example.com",
        "terminate example.com",
      ]);
    }),
  );

  test.effect("customers with terms of their own are told of no delay and charged only by hand", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer("Ada Lovelace", {
        noticeExempt: true,
        chargeExempt: true,
        overdueExempt: true,
      });
      yield* World.addPayMethod(id);
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* twice("2025-02-01");
      yield* twice("2025-02-10");
      assert.strictEqual(yield* World.mailsOf("InvoiceReminder"), 1);
      yield* twice("2025-02-20");
      assert.lengthOf(yield* World.unpaid(id), 1);
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 0);
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com"]);
    }),
  );

  test.effect("customers for whom nothing runs rest after a while, until they order again", () =>
    Effect.gen(function* () {
      yield* World.setRules({ restAfter: 30 });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const createdAt = yield* DateTime.now;
      const idle = yield* World.addCustomer("Grace Hopper", { createdAt });
      const asked = yield* World.addCustomer("Alan Turing", { createdAt, staysActive: true });
      const here = yield* World.addCustomer("Ada Lovelace", {
        createdAt,
        lastLoginAt: DateTime.makeUnsafe("2025-02-01T00:00:00Z"),
      });
      const served = yield* World.addCustomer("Mary Somerville", { createdAt });
      yield* World.running(served.id, product);
      yield* World.liveThrough("2025-02-10");
      assert.strictEqual(yield* statusOf(idle.id), "active");
      yield* World.liveThrough("2025-02-20");
      assert.strictEqual(yield* statusOf(idle.id), "inactive");
      assert.strictEqual(yield* statusOf(asked.id), "active");
      assert.strictEqual(yield* statusOf(here.id), "active");
      assert.strictEqual(yield* statusOf(served.id), "active");
      yield* World.order(idle.id, { products: [World.cartProduct(product)] });
      assert.strictEqual(yield* statusOf(idle.id), "active");
      // What they have to pay keeps them.
      yield* World.liveThrough("2025-05-20");
      assert.strictEqual(yield* statusOf(idle.id), "active");
      assert.strictEqual(yield* statusOf(here.id), "inactive");
    }),
  );

  test.effect("who pays before the work begins is not suspended", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.liveThrough("2025-02-01");
      yield* World.setDay("2025-02-20");
      yield* World.dailyWork;
      assert.include(yield* World.waiting, "suspendOverdue");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "just in time");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com"]);
    }),
  );

  test.effect("periods that are paid out of their order are counted in their order", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.setDay("2025-02-01");
      yield* World.onAccount(id, Renewals.invoice);
      yield* World.setDay("2025-03-01");
      yield* World.onAccount(id, Renewals.invoice);
      const [earlier, later] = yield* World.unpaid(id);
      assert(earlier !== undefined && later !== undefined);
      yield* World.pay(later, "later");
      World.isWith(yield* World.serviceNow(serviceId), { nextDue: "2025-02-15" });
      yield* World.pay(earlier, "earlier");
      World.isWith(yield* World.serviceNow(serviceId), { nextDue: "2025-04-15" });
    }),
  );

  test.effect("all periods that were missed are on one invoice", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.setDay("2025-03-10");
      yield* World.onAccount(id, Renewals.invoice);
      const [invoice, ...more] = yield* World.unpaid(id);
      assert.lengthOf(more, 0);
      assert.deepStrictEqual(
        pipe(
          invoice?.items ?? [],
          Array.map(({ periodStart }): string | null => periodStart),
        ),
        ["2025-02-15", "2025-03-15"],
      );
    }),
  );

  test.effect("what is paid yearly and what are domains can be invoiced earlier than the rest", () =>
    Effect.gen(function* () {
      yield* World.setRules({ invoiceDaysBefore: { months: 0, years: 60, domains: 30 } });
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      yield* World.running(id, product, { domains: [World.cartDomain("example.com")] });
      yield* World.running(id, product, {}, "annually");
      const invoiced = Effect.fnUntraced(function* (day: string) {
        yield* World.liveThrough(day);
        const invoices = yield* World.unpaid(id);
        yield* Effect.forEach(invoices, (invoice) => World.pay(invoice, day));
        return Array.flatMap(invoices, ({ items }) => Array.map(items, Struct.get("amount")));
      });
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-02-14"), []);
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-02-15"), [1000]);
      yield* Effect.forEach(
        Array.map(Array.range(3, 11), (month) => `2025-${String.padStart(2, "0")(`${month}`)}-15`),
        invoiced,
      );
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-11-15"), []);
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-11-16"), [10_000]);
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-12-15"), [1000]);
      assert.deepStrictEqual<unknown>(yield* invoiced("2025-12-16"), [1200]);
    }),
  );

  test.effect("a service can have one unpaid invoice at a time, and what was missed follows day by day", () =>
    Effect.gen(function* () {
      yield* World.setRules({ onlyOneUnpaid: true, suspendAfter: null });
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const periods = Effect.map(
        World.unpaid(id),
        Array.flatMap(({ items }) => Array.map(items, Struct.get("periodStart"))),
      );
      yield* twice("2025-02-01");
      yield* twice("2025-05-01");
      assert.deepStrictEqual<unknown>(yield* periods, ["2025-02-15"]);

      const [first] = yield* World.unpaid(id);
      assert(first !== undefined);
      yield* World.pay(first, "first");
      // From credit, each is paid at once.
      yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(1500), { _tag: "Adjusted", note: "Gift" }));
      yield* World.liveThrough("2025-05-02");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-04-15" });
      yield* World.liveThrough("2025-05-03");
      yield* World.liveThrough("2025-05-04");
      assert.deepStrictEqual<unknown>(yield* periods, ["2025-04-15"]);
    }),
  );

  test.effect("staff can invoice the next period of what they choose before its time, but not two", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Lena");
      const product = yield* World.addProduct({ prices: { annually: 10_000 } });
      const addon = yield* World.addAddon(product, 1000, 0, "annually");
      const service = yield* World.running(
        id,
        product,
        {
          products: [{ ...World.cartProduct(product, "annually"), addons: [{ productId: addon, quantity: 1 }] }],
          domains: [World.cartDomain("example.com")],
        },
        "annually",
      );
      const foreign = yield* World.running(other.id, product, {}, "annually");
      const upcoming = inquiry(ofAccount(id)(Renewals.upcoming));
      const { domains, services } = yield* upcoming;
      const none = { services: [], domains: [], billables: [] };
      const ahead = (choice: Partial<RenewalChoice>) =>
        World.onAccount(id, Renewals.invoiceAhead({ ...none, ...choice }));
      assert.deepStrictEqual<unknown>(
        Array.map([...services, ...domains], ({ begins, isOwed, price }) => [begins, price.amount, isOwed]),
        [
          ["2026-01-15", 10_000, false],
          ["2026-01-15", 1000, false],
          ["2026-01-15", 1200, false],
        ],
      );

      yield* ahead({ services: [service.id], domains: Array.map(domains, Struct.get("id")) });
      const [invoice, ...more] = yield* World.unpaid(id);
      assert(invoice !== undefined);
      assert.lengthOf(more, 0);
      World.isWith(invoice, { dueOn: "2026-01-15", total: 11_200 });
      const refused = yield* Effect.flip(ahead({ services: [service.id] }));
      assert.deepInclude(refused, { _tag: "Refused", rule: "invoice_renewal_exists" });
      assert.deepInclude(yield* Effect.flip(ahead(none)), { rule: "nothing_to_invoice" });
      assert.deepInclude(yield* Effect.flip(ahead({ services: [foreign.id] })), { _tag: "NotFound" });
      const after = yield* upcoming;
      // The add-on is a service of its own, which nobody chose.
      assert.deepStrictEqual(Array.map(after.services, Struct.get("isOwed")), [true, false]);

      // The daily work goes on from there, and so can staff once it is paid.
      yield* World.pay(invoice, "early");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2027-01-15" });
      yield* ahead({ services: [service.id] });
      yield* World.liveThrough("2026-01-05");
      assert.deepStrictEqual<unknown>(
        Array.map(yield* World.unpaid(id), ({ dueOn, total }) => [dueOn, total]),
        [
          ["2027-01-15", 10_000],
          ["2026-01-15", 1000],
        ],
      );
    }),
  );

  test.effect("a service moves to another due day when the days until then are paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Lena");
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 2800 } }));
      const move = (day: string) => World.onAccount(id, Renewals.moveDueDays(service.id, to(day)));
      const refused = (day: string) =>
        Effect.flip(move(day)).pipe(Effect.map((error) => (error._tag === "Refused" ? error.rule : error._tag)));
      assert.strictEqual(yield* refused("2025-02-15"), "due_day_out_of_reach");
      assert.strictEqual(yield* refused("2025-03-16"), "due_day_out_of_reach");
      assert.deepInclude(
        yield* Effect.flip(World.onAccount(other.id, Renewals.moveDueDays(service.id, to("2025-03-01")))),
        { _tag: "NotFound" },
      );

      const first = yield* move("2025-03-01");
      assert(first !== null);
      World.isWith(yield* World.invoiceNow(first.id), { dueOn: "2025-02-15", total: 1400 });
      World.isWith((yield* inquiry(Services.staffView(service.id))).move ?? undefined, { day: "2025-03-01" });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15", anchorDay: 15 });
      assert.strictEqual(yield* refused("2025-03-01"), "invoice_renewal_exists");

      // Nothing has moved if the customer does not want it.
      yield* World.onAccount(id, Billing.cancel(first.id, { time: "rebilled", reason: "" }));
      yield* World.setDay("2025-02-05");
      yield* World.onAccount(id, Renewals.invoice);
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      World.isWith(renewal, { dueOn: "2025-02-15", total: 2800 });
      yield* World.pay(renewal, "renewal");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-15" });

      const second = yield* move("2025-03-31");
      assert(second !== null);
      const invoice = yield* World.invoiceNow(second.id);
      World.isWith(invoice, { total: 1445 });
      yield* World.pay(invoice, "days");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-31", anchorDay: 31 });
      assert.strictEqual((yield* inquiry(Services.staffView(service.id))).move, null);
      // The days are no renewal, which counts for promotions.
      assert.strictEqual(yield* Upgrades.nextRenewal(service.id), 2);
      yield* World.liveThrough("2025-03-20");
      yield* World.onAccount(id, Renewals.invoice);
      const lines = Array.flatMap(yield* World.unpaid(id), Struct.get("items"));
      assert.deepStrictEqual<unknown>(Array.map(lines, Struct.pick(["amount", "periodEnd", "periodStart"])), [
        { amount: 2800, periodStart: "2025-03-31", periodEnd: "2025-04-30" },
      ]);
    }),
  );

  test.effect("services come to the same due day with one invoice, or for nothing", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const lena = yield* World.addCustomer("Lena");
      const plan = yield* World.addProduct({ prices: { monthly: 2800 } });
      const first = yield* World.running(id, plan);
      yield* World.setDay("2025-01-20");
      const second = yield* World.running(id, plan);
      const theirs = yield* World.running(lena.id, plan);
      const day = CalendarDate.CalendarDate.make("2025-03-01");
      const others = [second.id];

      const movable = yield* World.onAccount(id, Renewals.movable(second.id));
      assert.deepStrictEqual(
        Array.map(movable, (service) => [service.id, service.nextDue, service.latest]),
        [
          [second.id, "2025-02-20", "2025-03-20"],
          [first.id, "2025-02-15", "2025-03-15"],
        ],
      );
      const quote = yield* World.onAccount(id, Renewals.quoteDueDays(first.id, { day, others }));
      assert.deepStrictEqual(quote.due, World.dollars(1400 + 900));
      assert.deepStrictEqual(
        Array.map(quote.services, ({ share }) => [share.days, share.of]),
        [
          [14, 28],
          [9, 28],
        ],
      );
      World.isWith(
        yield* Effect.flip(
          World.onAccount(id, Renewals.moveDueDays(first.id, { day, others: [theirs.id], isBilled: false })),
        ),
        { _tag: "NotFound" },
      );

      const invoice = yield* World.onAccount(id, Renewals.moveDueDays(first.id, { day, others, isBilled: true }));
      assert(invoice !== null);
      const billed = yield* World.invoiceNow(invoice.id);
      World.isWith(billed, { total: 2300, dueOn: "2025-02-15" });
      yield* World.pay(billed, "days");
      for (const service of [first, second]) {
        World.isWith(yield* World.serviceNow(service.id), { nextDue: day, nextInvoice: day, anchorDay: 1 });
      }

      // What nobody pays for holds at once.
      const later = CalendarDate.CalendarDate.make("2025-03-10");
      const move = { day: later, others, isBilled: false };
      assert.isNull(yield* World.onAccount(id, Renewals.moveDueDays(first.id, move)));
      World.isWith(yield* World.serviceNow(second.id), { nextDue: later, nextInvoice: later, anchorDay: 10 });
      assert.lengthOf(yield* World.unpaid(id), 0);
    }),
  );

  test.effect("staff can have done today's renewals at once", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const now = World.onAccount(id, Renewals.invoiceDue({ notify: true }));
      assert.deepInclude(yield* Effect.flip(now), { rule: "nothing_to_invoice" });
      const mailed = yield* World.mailsOf("InvoiceCreated");
      yield* World.setDay("2025-02-05");
      yield* now;
      yield* World.work;
      assert.lengthOf(yield* World.unpaid(id), 1);
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), mailed + 1);
      assert.deepInclude(yield* Effect.flip(now), { rule: "nothing_to_invoice" });

      yield* World.setDay("2025-03-05");
      yield* World.onAccount(id, Renewals.invoiceDue({ notify: false }));
      yield* World.work;
      assert.lengthOf(yield* World.unpaid(id), 2);
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), mailed + 1);
    }),
  );

  test.effect("invoices that nobody ever paid are cancelled, but not those for something that goes on", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelInvoicesAfter: 10, suspendAfter: null });
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const raise = (amount: number) =>
        World.onAccount(id, Invoices.raise({ lines: [work(amount)], due: World.begin, owed: true, announce: false }));
      const nothing = yield* raise(100);
      const part = yield* raise(200);
      yield* World.pay(part, "part", 50);
      const awaited = yield* raise(300);
      yield* World.onAccount(id, Holds.put(awaited.id, { _tag: "Collections" }));

      yield* World.liveThrough("2025-01-24");
      World.isWith(yield* World.invoiceNow(nothing.id), { status: "unpaid" });
      yield* World.liveThrough("2025-01-25");
      World.isWith(yield* World.invoiceNow(nothing.id), { status: "cancelled" });
      const { corrections } = yield* World.onAccount(id, Ledger.invoiceOf(nothing.id));
      assert.deepStrictEqual<unknown>(Array.map(corrections, Struct.get("reason")), ["Not paid"]);
      yield* World.liveThrough("2025-03-10");
      assert.deepStrictEqual<unknown>(Array.map(yield* World.unpaid(id), Struct.get("total")), [200, 300, 2000]);
    }),
  );

  test.effect("cancelling one service leaves what else is on the invoice, and returns what is paid too much", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const small = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const big = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 4000 } }));
      yield* World.setDay("2025-02-05");
      yield* World.onAccount(id, Renewals.invoice);
      const [shared] = yield* World.unpaid(id);
      assert(shared !== undefined);
      World.isWith(shared, { total: 5000 });
      yield* World.pay(shared, "part", 1500);
      yield* World.onAccount(id, Endings.request(big.id, { kind: "end_of_period", reason: "", stopDomain: false }));
      World.isWith(yield* World.invoiceNow(shared.id), {
        status: "paid",
        total: 5000,
        payable: 1000,
        paid: 1500,
        credit: -500,
      });
      assert.strictEqual(yield* World.creditOf(id), 500);
      World.isWith(yield* World.serviceNow(small.id), { nextDue: "2025-03-15" });

      yield* World.liveThrough("2025-02-15");
      World.isWith(yield* World.serviceNow(big.id), { status: "cancelled" });
      World.isWith(yield* World.serviceNow(small.id), { status: "active" });
    }),
  );

  test.effect("what staff have suspended stays suspended when it is paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* Provisioning.suspend({ customerId: id, id: service.id }, { _tag: "Staff", note: "Spam" });
      yield* World.setDay("2025-02-05");
      yield* World.onAccount(id, Renewals.invoice);
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
    }),
  );

  test.effect("a saved payment method is charged on the day an invoice is due", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-14");
      assert.notInclude(yield* Ref.get(calls), "charge INV-2 as renewal");
      yield* World.liveThrough("2025-02-15");
      assert.include(yield* Ref.get(calls), "charge INV-2 as renewal");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-15" });
    }),
  );

  test.effect("a renewal is not charged for what was only ordered", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      yield* World.setRules({ cancelOrdersAfter: 5 });
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.liveThrough("2025-01-19");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
      yield* World.liveThrough("2025-01-20");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      assert.deepStrictEqual(yield* Ref.get(calls), []);
    }),
  );

  test.effect("what was set up before it is paid for is not withdrawn with the rest of its order", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelOrdersAfter: 2, suspendAfter: 3 });
      const { id } = yield* World.addCustomer();
      const prompt = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "order" });
      const patient = yield* World.addProduct({ prices: { monthly: 500 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(prompt)] });
      const mixed = yield* World.order(id, {
        products: [World.cartProduct(prompt), World.cartProduct(patient)],
      });
      yield* World.work;
      yield* World.liveThrough("2025-01-17");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", total: 1000 });
      yield* World.onAccount(id, Withdrawals.withdraw(mixed.order.id, { as: "cancelled", endsRunning: false }));
      World.isWith(yield* World.invoiceNow(mixed.invoice.id), { status: "unpaid", total: 1500, payable: 1000 });

      const ofOrder = Database.use(({ read }) => read.query.services.findFirst({ where: { orderId: order.id } }));
      World.isWith(yield* ofOrder, { status: "active" });
      yield* World.liveThrough("2025-01-18");
      World.isWith(yield* ofOrder, { status: "suspended" });
      yield* World.pay(invoice, "late");
      yield* World.work;
      World.isWith(yield* ofOrder, { status: "active", nextDue: "2025-02-15" });
    }),
  );

  test.effect("a proforma that is reduced below what was paid returns the difference", () =>
    Effect.gen(function* () {
      yield* World.setRules({ proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } });
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(300), { _tag: "Adjusted", note: "Gift" }));
      const line: Invoices.Line = {
        kind: "manual",
        description: "Work",
        amount: Amount.Amount.make(1000),
        taxable: false,
      };
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [line], due: World.begin, announce: true }));
      yield* World.pay(invoice, "part", 400);
      const { items } = yield* World.invoiceNow(invoice.id);
      yield* World.onAccount(
        id,
        Invoices.edit({
          id: invoice.id,
          due: invoice.dueOn,
          notes: "",
          lines: Array.map(items, (item) => ({
            ...Struct.pick(item, ["id", "description", "taxable"]),
            amount: Amount.Amount.make(500),
          })),
        }),
      );
      const after = yield* World.invoiceNow(invoice.id);
      World.isWith(after, { status: "paid" });
      assert.strictEqual(Ledger.heldBy(after), Amount.Amount.make(500));
      assert.strictEqual(yield* World.creditOf(id), 200);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A group of customers", (test) => {
  /** A customer with a service, an add-on of it, and a domain, which all end on the same day. */
  const addMember = Effect.fnUntraced(function* (terms: Parameters<typeof World.addGroup>[1]) {
    const { id: groupId } = yield* World.addGroup("Resellers", terms);
    const { id } = yield* World.addCustomer("Ada", { groupId });
    const product = yield* World.addProduct({ prices: { annually: 10_000 } });
    const addon = yield* World.addAddon(product, 1000, 0, "annually");
    const service = yield* World.running(
      id,
      product,
      {
        products: [{ ...World.cartProduct(product, "annually"), addons: [{ productId: addon, quantity: 1 }] }],
        domains: [World.cartDomain("example.com")],
      },
      "annually",
    );
    return { id, service };
  });

  test.effect("pays less for all that it renews, from the day that a customer joins until the customer leaves", () =>
    Effect.gen(function* () {
      const { id } = yield* addMember({ discount: Rate.make(10_000) });
      yield* World.liveThrough("2026-01-05");
      const [renewal, ...more] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      assert.lengthOf(more, 0);
      assert.deepStrictEqual<unknown>(Array.map(renewal.items, Struct.pick(["kind", "amount"])), [
        { kind: "service", amount: 9000 },
        { kind: "service", amount: 900 },
        { kind: "domain_renew", amount: 1080 },
      ]);
      yield* World.pay(renewal, "renewal");
      yield* World.work;

      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ groupId: null })));
      yield* World.liveThrough("2027-01-05");
      const [next] = yield* World.unpaid(id);
      World.isWith(next, { subtotal: 12_200 });
    }),
  );

  test.effect("can have an invoice for each service and each domain", () =>
    Effect.gen(function* () {
      const { id } = yield* addMember({ separateInvoices: true });
      yield* World.liveThrough("2026-01-05");
      const invoices = yield* World.unpaid(id);
      assert.sameDeepMembers(
        Array.map(invoices, ({ items }) => Array.map(items, Struct.get("kind"))),
        [["service", "service"], ["domain_renew"]],
      );
      yield* World.liveThrough("2026-01-06");
      assert.lengthOf(yield* World.unpaid(id), 2);
    }),
  );

  test.effect("can keep what it has not paid for", () =>
    Effect.gen(function* () {
      yield* World.setRules({ terminateAfter: 10 });
      const { id, service } = yield* addMember({ overdueExempt: true });
      yield* World.liveThrough("2026-01-05");
      yield* World.liveThrough("2026-03-01");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });

      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ groupId: null })));
      yield* World.liveThrough("2026-03-02");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      assert.isAbove((yield* World.unpaid(id)).length, 0);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Domains", (test) => {
  test.effect("are registered when they are paid for, and renewed once for each payment", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, { domains: [World.cartDomain("example.com")] });
      World.isWith(invoice, { total: 1200 });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      const domain = yield* World.onlyDomain;
      World.isWith(domain, { name: "example.com", status: "active", expiresOn: "2026-01-15" });
      const again = yield* Effect.flip(World.order(id, { domains: [World.cartDomain("example.com")] }));
      assert.strictEqual(again._tag, "Refused");

      yield* World.liveThrough("2026-01-05");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      World.isWith(renewal, { total: 1200 });
      yield* World.pay(renewal, "renewal");
      yield* World.work;
      yield* World.liveThrough("2026-01-16");
      World.isWith(yield* World.domainNow(domain.id), { expiresOn: "2027-01-15" });
      assert.deepStrictEqual(yield* Ref.get(calls), ["register example.com", "renew 1 example.com"]);
    }),
  );

  test.effect("are not billed while they are not to be renewed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, { domains: [World.cartDomain("example.com")] });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      const domain = yield* World.onlyDomain;
      yield* World.setDay("2026-01-10");
      const billed = (isOn: boolean) =>
        Effect.gen(function* () {
          yield* World.onAccount(id, Domains.setAutoRenew(domain.id, isOn));
          yield* World.onAccount(id, Renewals.invoice);
          return (yield* World.unpaid(id)).length;
        });
      assert.strictEqual(yield* billed(true), 1);
      assert.strictEqual(yield* billed(false), 0);
      assert.strictEqual(yield* billed(true), 1);
      yield* World.liveThrough("2026-01-20");
      World.isWith(yield* World.domainNow(domain.id), { status: "grace" });
    }),
  );

  test.effect("whose renewal was missed are renewed later", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, { domains: [World.cartDomain("example.com")] });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      const domain = yield* World.onlyDomain;
      yield* World.liveThrough("2026-01-05");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      yield* Ref.set(trouble, World.unreachable);
      yield* World.work;
      World.isWith(yield* World.domainNow(domain.id), { expiresOn: "2026-01-15" });
      yield* Ref.set(trouble, undefined);
      yield* World.liveThrough("2026-01-06");
      World.isWith(yield* World.domainNow(domain.id), { expiresOn: "2027-01-15" });
    }),
  );
});
