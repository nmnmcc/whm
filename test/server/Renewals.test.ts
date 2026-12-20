import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, pipe, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import * as Daily from "#server/Daily";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Provisioning from "#server/Provisioning";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

const statusOf = (id: CustomerId) =>
  Effect.map(
    Database.use(({ read }) => read.query.customers.findFirst({ where: { id }, columns: { status: true } })),
    (found) => found?.status,
  );

const twice = (day: string) => Effect.andThen(World.liveThrough(day), World.liveThrough(day));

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
        lateFee: { after: 2, fee: { _tag: "Fixed", amount: 250 } },
      });
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));

      yield* twice("2025-02-01");
      yield* twice("2025-02-10");
      assert.strictEqual(yield* World.mailsOf("InvoiceReminder"), 1);
      yield* twice("2025-02-17");
      const [late] = yield* World.unpaid(id);
      World.isWith(late, { total: 1250 });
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
      yield* Daily.run;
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
      yield* World.onAccount(id, Services.requestCancellation(big.id, { kind: "end_of_period", reason: "" }));
      World.isWith(yield* World.invoiceNow(shared.id), { status: "paid", total: 1000, paid: 1500, credit: -500 });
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
      assert.notInclude(yield* Ref.get(calls), "charge INV-2");
      yield* World.liveThrough("2025-02-15");
      assert.include(yield* Ref.get(calls), "charge INV-2");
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
      yield* World.onAccount(id, Orders.withdraw(mixed.order.id, "cancelled"));
      World.isWith(yield* World.invoiceNow(mixed.invoice.id), { status: "unpaid", total: 1000 });

      const ofOrder = Database.use(({ read }) => read.query.services.findFirst({ where: { orderId: order.id } }));
      World.isWith(yield* ofOrder, { status: "active" });
      yield* World.liveThrough("2025-01-18");
      World.isWith(yield* ofOrder, { status: "suspended" });
      yield* World.pay(invoice, "late");
      yield* World.work;
      World.isWith(yield* ofOrder, { status: "active", nextDue: "2025-02-15" });
    }),
  );

  test.effect("an invoice that is reduced below what was paid returns the difference", () =>
    Effect.gen(function* () {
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
        products: [{ ...World.cartProduct(product, "annually"), addons: [addon] }],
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
        { kind: "addon", amount: 900 },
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
        [["service", "addon"], ["domain_renew"]],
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
      World.isWith(yield* World.domainNow(domain.id), { status: "expired" });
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
