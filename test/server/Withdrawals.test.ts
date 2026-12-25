import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, Redacted, Ref, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Consequence } from "#domain/Consequences";
import type { Refused } from "#domain/Errors";
import type { CustomerId, OrderId } from "#domain/Ids";
import type { Acceptance as Choices, Refusal } from "#domain/Orders";
import * as Rate from "#domain/Rate";
import { HostName } from "#domain/Text";
import * as Acceptance from "#server/Acceptance";
import * as Affiliates from "#server/Affiliates";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Ledger from "#server/Ledger";
import * as Logs from "#server/Logs";
import { inquiry, known, operation } from "#server/Operation";
import * as OrderLabels from "#server/OrderLabels";
import * as OrderList from "#server/OrderList";
import * as Orders from "#server/Orders";
import * as Registration from "#server/Registration";
import * as Services from "#server/Services";
import * as Several from "#server/Several";
import * as Upgrades from "#server/Upgrades";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

const on = <A, E, R>(id: OrderId, effect: Effect.Effect<A, E, R>) => operation(Orders.withOwnerOf(id)(effect));

/** The first of some records, of which there has to be one. */
const firstOf = <A>(all: ReadonlyArray<A>) => known(Effect.succeed(all[0]));

/** The rule for which something was refused. */
const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E | Refused, R>) =>
  Effect.match(effect, {
    onSuccess: () => "done",
    onFailure: (error) => ("rule" in error ? error.rule : error._tag),
  });

const usual: Refusal = { reason: "unavailable", money: "credit", message: "", isMailed: false, endsRunning: false };
const withdraw = (id: OrderId) => on(id, Withdrawals.withdraw(id, { endsRunning: false }));
const refuse = (id: OrderId, values: Partial<Refusal> = {}) => Withdrawals.refuse(id, { ...usual, ...values });
const reopen = (id: OrderId) => on(id, Withdrawals.reopen(id));
const remove = (id: OrderId) => on(id, Withdrawals.remove(id));
const accept = (id: OrderId, choices?: Choices) => on(id, Acceptance.accept(id, choices));

const orderNow = (id: OrderId) => inquiry(Orders.staffView(id));

/** Pays through the processor that the tests have. */
const payOnline = (invoice: Pick<Ledger.Invoice, "customerId" | "id">, reference: string, amount: number) =>
  World.onAccount(
    invoice.customerId,
    Effect.gen(function* () {
      const now = yield* Ledger.invoiceOf(invoice.id);
      yield* Ledger.receive(now, { gateway: "stripe", reference, amount: Amount.Amount.make(amount) });
    }),
  );

const addVat = operation(
  Writer.use((writer) =>
    writer.insert(tables.taxRules).values({ level: 1, name: { en: "VAT" }, rate: Rate.Rate.make(20_000) }),
  ),
);

/** An order of a plan that is set up when it is paid, and of one that waits for staff. */
const mixed = (id: CustomerId) =>
  Effect.gen(function* () {
    const quick = yield* World.addProduct({ prices: { monthly: 1000 }, values: { taxable: true } });
    const slow = yield* World.addProduct({
      prices: { monthly: 333 },
      setup: "accept",
      values: { stock: 5, taxable: true },
    });
    const { invoice, order } = yield* World.order(id, {
      products: [World.cartProduct(quick), World.cartProduct(slow)],
    });
    return { invoice, id: order.id, slow };
  });

const servicesOf = (orderId: OrderId) =>
  Database.use(({ read }) => read.query.services.findMany({ where: { orderId }, orderBy: { id: "asc" } }));
const statesOf = (orderId: OrderId) => Effect.map(servicesOf(orderId), Array.map(Struct.get("status")));

const stockOf = (id: typeof tables.products.$inferSelect.id) =>
  Database.use(({ read }) =>
    Effect.map(known(read.query.products.findFirst({ where: { id }, columns: { stock: true } })), Struct.get("stock")),
  );

layer(World.layer, { buildPerTest: true })("Orders in the hands of staff", (test) => {
  test.effect("are accepted as staff choose it for everything in them", () =>
    Effect.gen(function* () {
      const { accounts, domains } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { order } = yield* World.order(id, {
        products: [World.cartProduct(plan), World.cartProduct(plan)],
        domains: [World.cartDomain("ada.com")],
      });
      const { waiting } = yield* orderNow(order.id);
      assert.deepStrictEqual(
        Array.map(waiting.services, ({ panel, waitsFor }) => ({ panel, waitsFor })),
        Array.replicate({ panel: "cpanel" as const, waitsFor: "acceptance" as const }, 2),
      );
      assert.deepStrictEqual(
        Array.map(waiting.domains, Struct.get("waitsFor")),
        ["payment"],
        "a domain waits for its payment",
      );

      const one = yield* firstOf(waiting.services);
      const other = yield* firstOf(Array.drop(waiting.services, 1));
      const domain = yield* firstOf(waiting.domains);
      const { read } = yield* Database;
      const server = yield* known(read.query.servers.findFirst());
      const asUsual = { isWelcomed: true, serverId: null, username: "" };
      yield* accept(order.id, {
        services: [
          {
            id: one.id,
            isSetUp: true,
            isWelcomed: false,
            serverId: server.id,
            username: "countess",
            password: Redacted.make("Analytical-1843"),
          },
          { ...asUsual, id: other.id, isSetUp: false },
        ],
        domains: [{ id: domain.id, isOrdered: true, registrar: "namesilo" }],
      });
      yield* World.work;
      World.isWith(HashMap.getUnsafe(yield* Ref.get(accounts), "countess"), { password: "Analytical-1843" });
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 1);
      assert.strictEqual(yield* World.mailsOf("ServiceWelcome"), 0);
      assert.deepStrictEqual(yield* statesOf(order.id), ["active", "pending"]);
      assert.strictEqual(HashMap.size(yield* Ref.get(domains)), 1);
      assert.strictEqual(yield* ruleOf(accept(order.id)), "order_not_pending");
    }),
  );

  test.effect("take no choices for what is not in them or has been set up", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "order" });
      const service = yield* World.running(id, plan);
      const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      const choice = { isSetUp: true, isWelcomed: true, serverId: null, username: "other" };
      const accepting = (chosen: typeof service.id) =>
        ruleOf(accept(order.id, { services: [{ ...choice, id: chosen }], domains: [] }));
      assert.strictEqual(yield* accepting(service.id), "NotFound");
      yield* World.work;
      const own = yield* firstOf(yield* servicesOf(order.id));
      assert.strictEqual(yield* accepting(own.id), "service_not_in_state");
      World.isWith(yield* World.serviceNow(service.id), { username: service.username });
      World.isWith(yield* orderNow(order.id), { status: "pending" });
    }),
  );

  test.effect("wait for staff if the customer is new and the operator wants that", () =>
    Effect.gen(function* () {
      yield* World.setRules({ checkNewCustomers: true });
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const atOnce = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "order" });
      const { invoice, order } = yield* World.order(id, {
        products: [World.cartProduct(plan), World.cartProduct(atOnce)],
        domains: [World.cartDomain("ada.com")],
      });
      yield* World.pay(invoice, "first");
      assert.deepStrictEqual(yield* World.waiting, []);
      World.isWith(yield* orderNow(order.id), { status: "pending" });

      yield* accept(order.id);
      yield* World.work;
      assert.deepStrictEqual(yield* statesOf(order.id), ["active", "active"]);
      World.isWith(yield* World.onlyDomain, { status: "active" });

      const { order: second } = yield* World.order(id, { products: [World.cartProduct(atOnce)] });
      yield* World.work;
      assert.deepStrictEqual(yield* statesOf(second.id), ["active"], "they are not new any more");
    }),
  );

  test.effect("go by themselves for whoever has a domain, or something in another account", () =>
    Effect.gen(function* () {
      const { customer } = yield* World.holding();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: ownerId } = yield* World.ownerOf(customer.id);
      const company = yield* World.addCustomer("Ada Ltd", { ownerId });
      const stranger = yield* World.addCustomer("Bo");
      yield* World.setRules({ checkNewCustomers: true });
      const states = yield* Effect.forEach([customer, company, stranger], ({ id }) =>
        Effect.gen(function* () {
          const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
          yield* World.pay(invoice, `order-${order.number}`);
          yield* World.work;
          return yield* statesOf(order.id);
        }),
      );
      assert.deepStrictEqual(states, [["active"], ["active"], ["pending"]]);
    }),
  );

  test.effect("are to be paid when the operator wants it, and their invoice is mailed only if that is wanted", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      assert.strictEqual(invoice.dueOn, World.begin);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 1);
      yield* World.setRules({ firstInvoiceDays: 7, mailFirstInvoice: false });
      const { invoice: second } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      assert.strictEqual(second.dueOn, CalendarDate.addDays(World.begin, 7));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 1);
    }),
  );

  test.effect("give back what was paid for what ends, with its tax, and nothing else", () =>
    Effect.gen(function* () {
      yield* World.setRules({ acceptPaidOrders: false, taxes: true });
      yield* addVat;
      const { id } = yield* World.addCustomer();
      const { id: orderId, invoice, slow } = yield* mixed(id);
      World.isWith(invoice, { subtotal: 1333, total: 1600 });
      yield* World.pay(invoice, "first");
      yield* World.work;
      yield* refuse(orderId);
      assert.deepStrictEqual(yield* statesOf(orderId), ["active", "cancelled"]);
      // The plan that runs costs 1000 and 200 of tax.
      assert.strictEqual(yield* World.creditOf(id), 400);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1600, credit: -400 });
      assert.strictEqual(yield* stockOf(slow), 5);
      assert.strictEqual(yield* ruleOf(refuse(orderId)), "order_not_pending");
      assert.strictEqual(yield* World.creditOf(id), 400);
    }),
  );

  test.effect("pay back through the processor as far as it was paid there", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      yield* World.setRules({ acceptPaidOrders: false });
      const { id } = yield* World.addCustomer();
      const { id: orderId, invoice } = yield* mixed(id);
      yield* World.pay(invoice, "by-post", 100);
      yield* payOnline(invoice, "card-1", 200);
      yield* payOnline(invoice, "card-2", 1033);
      yield* World.work;
      yield* refuse(orderId, { endsRunning: true, money: "provider" });
      assert.deepStrictEqual(Array.filter(yield* Ref.get(calls), String.startsWith("refund")), [
        "refund card-1",
        "refund card-2",
      ]);
      assert.strictEqual(yield* World.creditOf(id), 100, "what came by post becomes credit");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded", paid: 100, credit: -100 });

      const { accounts } = yield* World.Outside;
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 1);
      yield* World.work;
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 0);
      assert.deepStrictEqual(yield* statesOf(orderId), ["terminated", "cancelled"]);
    }),
  );

  // The registrar goes on, and the operator pays for the domain that comes.
  test.effect("leave what a registrar was told to get, with what is owed or was paid for it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const slow = yield* World.addProduct({ prices: { monthly: 333 }, setup: "accept" });
      yield* World.setRules({ acceptPaidOrders: false });
      const { invoice, order } = yield* World.order(id, {
        products: [World.cartProduct(slow)],
        domains: [World.cartDomain("ada.com", { kind: "transfer", authCode: "code" })],
      });
      yield* World.pay(invoice, "first");
      yield* World.work;
      const domain = yield* World.onlyDomain;
      World.isWith(domain, { status: "pending_transfer" });
      yield* refuse(order.id);
      assert.deepStrictEqual(yield* statesOf(order.id), ["cancelled"]);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer" });
      assert.strictEqual(yield* World.creditOf(id), 333, "what was paid for the transfer is kept");
      yield* World.atRegistrar(domain.name, { status: "active" });
      yield* Registration.sync(domain);
      World.isWith(yield* World.domainNow(domain.id), { status: "active" });
    }),
  );

  test.effect(
    "leave a domain unpaid that staff have ordered, and one of which nobody knows whether it was ordered",
    () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const { invoice, order } = yield* World.order(id, {
          domains: [World.cartDomain("ada.com"), World.cartDomain("bo.com"), World.cartDomain("cy.com")],
        });
        const { waiting } = yield* orderNow(order.id);
        yield* accept(order.id, {
          services: [],
          domains: Array.map(waiting.domains, ({ id: domain, name }) => ({
            id: domain,
            isOrdered: name === "ada.com",
            registrar: "namesilo" as const,
          })),
        });
        yield* World.work;
        const isLost = eq(tables.domains.name, HostName.make("bo.com"));
        yield* operation(
          Writer.use((writer) => writer.update(tables.domains).set({ orderedFrom: "namesilo" }).where(isLost)),
        );
        yield* withdraw(order.id);
        const { domains } = yield* orderNow(order.id);
        assert.sameDeepMembers(
          Array.map(domains, ({ name, status }) => [name, status]),
          [
            ["ada.com", "active"],
            ["bo.com", "pending"],
            ["cy.com", "cancelled"],
          ],
        );
        assert.strictEqual(Ledger.balanceOf(yield* World.invoiceNow(invoice.id)), 2400);
      }),
  );

  test.effect("are withdrawn even if the processor does not pay back", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { id: orderId, invoice } = yield* mixed(id);
      yield* payOnline(invoice, "card", 1333);
      yield* Ref.set(trouble, World.unreachable);
      assert.strictEqual(yield* ruleOf(refuse(orderId, { reason: "fraud", money: "provider" })), "order_not_refunded");
      World.isWith(yield* orderNow(orderId), { status: "fraud" });
      // A credit note took the order back all the same, and what did not go back is credit.
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded", paid: 1333, credit: -1333 });
      assert.strictEqual(yield* World.creditOf(id), 1333);
      yield* Ref.set(trouble, undefined);
      yield* World.work;
      assert.deepStrictEqual(yield* statesOf(orderId), ["fraud", "fraud"], "nothing is set up any more");
    }),
  );

  test.effect("give nothing back that was not paid, or that staff keep", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: unpaid, invoice } = yield* mixed(id);
      yield* refuse(unpaid);
      World.isWith(yield* orderNow(unpaid), { status: "cancelled", payment: null });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      const { id: paid, invoice: second } = yield* mixed(id);
      yield* World.pay(second, "first");
      World.isWith((yield* orderNow(paid)).payment ?? undefined, {
        amount: World.dollars(1333),
        returnable: World.dollars(0),
      });
      yield* refuse(paid, { money: "keep" });
      World.isWith(yield* orderNow(paid), { status: "cancelled" });
      World.isWith(yield* World.invoiceNow(second.id), { status: "paid", paid: 1333, credit: 0 });
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("tell the customer in the words of staff, unless these say nothing, and the log says why", () =>
    Effect.gen(function* () {
      const { mails } = yield* World.Outside;
      const { id } = yield* World.addCustomer("ada");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const place = World.order(id, { products: [World.cartProduct(plan)] });
      const { order } = yield* place;
      yield* refuse(order.id, { isMailed: true, message: "No server in Nuuk before spring." });
      yield* World.work;
      assert.deepStrictEqual(
        Array.filter(yield* Ref.get(mails), ({ _tag }) => _tag === "OrderCancelled"),
        [{ _tag: "OrderCancelled", orderId: order.id, message: "No server in Nuuk before spring." }],
      );
      const { order: other } = yield* place;
      yield* refuse(other.id, { reason: "fraud", message: "Nobody reads this." });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OrderCancelled"), 1);
      World.isWith(yield* orderNow(other.id), { status: "fraud" });
      const { entries } = yield* inquiry(Logs.activities({ customerId: id }));
      assert.deepStrictEqual(
        Array.flatMap(entries, ({ activity }) => (activity._tag === "OrderCancelled" ? [activity.cause] : [])),
        ["unavailable"],
      );
    }),
  );

  test.effect("say beforehand what comes of it, and do none of it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("ada");
      yield* World.setRules({ acceptPaidOrders: false });
      const { id: paid, invoice } = yield* mixed(id);
      yield* World.pay(invoice, "first");
      const { id: unpaid } = yield* mixed(id);
      const { id: over } = yield* mixed(id);
      yield* withdraw(over);
      const asked = { ...usual, isMailed: true };
      const found = yield* Withdrawals.foresee([paid, unpaid, over], asked);
      const note = yield* Effect.fromOption(Array.findFirst(found, Consequence.guards.CreditNote));
      World.isWith(note, { of: World.dollars(1333) });
      // An invoice that was issued is taken back by a credit note too, whether it was paid or not.
      assert.deepStrictEqual(Array.filter(found, Consequence.guards.Mails), [{ _tag: "Mails", count: 4 }]);
      assert.deepStrictEqual(
        Array.map(Array.filter(found, Consequence.guards.Relief), Struct.get("by")),
        [World.dollars(1333)],
        "the invoice that is not paid goes",
      );
      assert.strictEqual(yield* ruleOf(Withdrawals.foresee([over], asked)), "order_not_pending");
      assert.deepStrictEqual(
        yield* Effect.map(Effect.all([orderNow(paid), orderNow(unpaid)]), Array.map(Struct.get("status"))),
        ["pending", "pending"],
      );
      yield* refuse(paid);
      const issued = yield* known(
        Database.use(({ read }) =>
          read.query.corrections.findFirst({ columns: { number: true }, where: { invoiceId: invoice.id } }),
        ),
      );
      World.isWith(note, issued);
    }),
  );

  test.effect("come back, and what was withdrawn with them is invoiced again", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: orderId, invoice, slow } = yield* mixed(id);
      assert.strictEqual(yield* ruleOf(reopen(orderId)), "order_is_pending");
      yield* withdraw(orderId);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      assert.strictEqual(yield* stockOf(slow), 5);

      yield* reopen(orderId);
      assert.strictEqual(yield* stockOf(slow), 4);
      assert.deepStrictEqual(yield* statesOf(orderId), ["pending", "pending"]);
      const again = yield* firstOf(yield* World.unpaid(id));
      World.isWith(again, { total: 1333 });
      assert.notStrictEqual(again.id, invoice.id);
      World.isWith((yield* orderNow(orderId)).invoice ?? undefined, { id: again.id });

      yield* World.pay(again, "second");
      yield* World.work;
      assert.deepStrictEqual(yield* statesOf(orderId), ["active", "active"]);
      World.isWith(yield* orderNow(orderId), { status: "active" });
    }),
  );

  test.effect("come back without another invoice if they are paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.setRules({ acceptPaidOrders: false });
      yield* World.pay(invoice, "first");
      yield* withdraw(order.id);
      yield* reopen(order.id);
      assert.deepStrictEqual(yield* World.unpaid(id), []);
      yield* accept(order.id);
      yield* World.work;
      assert.deepStrictEqual(yield* statesOf(order.id), ["active"]);
    }),
  );

  test.effect("are over with their invoice if nothing of them can come back", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(small, large);
      const service = yield* World.running(customer.id, small);
      const backups = yield* World.addAddon(small, 300, 0);

      const renewal = yield* World.order(customer.id, { renewals: [{ domainId: domain.id, years: 1 }] });
      const addon = yield* World.order(customer.id, {
        products: [{ ...World.cartProduct(backups), parentId: service.id, domain: null }],
      });
      yield* World.onAccount(
        customer.id,
        Upgrades.order(service.id, { productId: large, cycle: "monthly", quantity: 1, choices: [] }),
      );
      const change = yield* firstOf(
        yield* Database.use(({ read }) =>
          read.query.orders.findMany({ where: { customerId: customer.id, upgrade: true }, columns: { id: true } }),
        ),
      );
      const orders = [renewal.order.id, change.id, addon.order.id];
      yield* Effect.forEach(orders, (id) => withdraw(id));
      yield* operation(Services.withOwnerOf(service.id)(Services.update(service.id, { status: "terminated" })));

      assert.deepStrictEqual(yield* Effect.forEach(orders, (id) => ruleOf(reopen(id))), [
        "order_brings_nothing_back",
        "order_brings_nothing_back",
        "order_brings_nothing_back",
      ]);
      const now = yield* Effect.forEach(orders, orderNow);
      assert.deepStrictEqual(
        Array.map(now, ({ invoice, status }) => [status, invoice?.status]),
        [
          ["cancelled", "cancelled"],
          ["cancelled", "cancelled"],
          ["cancelled", "cancelled"],
        ],
      );
    }),
  );

  test.effect("come back for what is new in them alone, as renewals are billed as usual again", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { order } = yield* World.order(customer.id, {
        products: [World.cartProduct(plan)],
        renewals: [{ domainId: domain.id, years: 1 }],
      });
      World.isWith((yield* orderNow(order.id)).total, { amount: 2200 });
      yield* withdraw(order.id);
      yield* reopen(order.id);
      const again = yield* orderNow(order.id);
      World.isWith(again.invoice ?? undefined, { status: "unpaid" });
      World.isWith(again.total, { amount: 1000 });
      assert.deepStrictEqual(
        Array.map(yield* World.unpaid(customer.id), ({ total }): number => total),
        [1000],
      );
    }),
  );

  test.effect("are only deleted once they are withdrawn, and leave the books as they are", () =>
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const cart = { products: [World.cartProduct(plan)], domains: [World.cartDomain("ada.com")] };
      const { invoice, order } = yield* World.order(id, cart);
      assert.strictEqual(yield* ruleOf(remove(order.id)), "order_not_withdrawn");
      yield* withdraw(order.id);
      yield* remove(order.id);
      assert.strictEqual(yield* ruleOf(orderNow(order.id)), "NotFound");
      assert.deepStrictEqual(yield* read.query.services.findMany(), []);
      assert.deepStrictEqual(yield* read.query.domains.findMany(), []);
      const left = yield* World.invoiceNow(invoice.id);
      World.isWith(left, { status: "cancelled", total: invoice.total });
      assert.lengthOf(left.items, 2);

      const { invoice: paid, order: second } = yield* World.order(id, cart);
      yield* World.pay(paid, "first");
      yield* withdraw(second.id);
      yield* remove(second.id);
      assert.lengthOf(yield* read.query.services.findMany(), 1, "an invoice that was paid names it");
      World.isWith(yield* World.invoiceNow(paid.id), { status: "paid" });
    }),
  );

  test.effect("leave records of which only those can be deleted that have ended and that no invoice needs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      yield* World.addAddon(plan, 100, 0);
      const { order } = yield* World.order(id, {
        products: [World.cartProduct(plan)],
        domains: [World.cartDomain("ada.com")],
      });
      const service = yield* firstOf(yield* servicesOf(order.id));
      const domain = yield* World.onlyDomain;
      const removing = operation(Services.withOwnerOf(service.id)(Services.remove(service.id)));
      const removingDomain = operation(Domains.withOwnerOf(domain.id)(Domains.remove(domain.id)));
      assert.strictEqual(yield* ruleOf(removing), "record_needed");
      assert.strictEqual(yield* ruleOf(removingDomain), "record_needed");
      yield* withdraw(order.id);
      yield* removing;
      yield* removingDomain;
      assert.strictEqual(yield* ruleOf(removing), "NotFound");
      const { invoice, services } = yield* orderNow(order.id);
      assert.deepStrictEqual(services, []);
      assert.isNotNull(invoice);
    }),
  );

  test.effect("are given to an affiliate later, or taken away", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true });
      const { read } = yield* Database;
      const { id: seller } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const { id: buyer } = yield* World.addCustomer("Charles Babbage");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(buyer, { products: [World.cartProduct(plan)] });
      yield* World.pay(invoice, "first");
      const giveTo = (customerId: CustomerId | null) =>
        ruleOf(on(order.id, Orders.attribute(order.id, { customerId })));
      const commissions = read.query.commissions.findMany({
        columns: { amount: true },
        with: { affiliate: { columns: { customerId: true } } },
      });

      assert.strictEqual(yield* giveTo(seller), "affiliate_unknown");
      yield* World.onAccount(seller, Affiliates.join());
      yield* World.onAccount(other, Affiliates.join());
      assert.strictEqual(yield* giveTo(buyer), "affiliate_is_customer");
      assert.strictEqual(yield* giveTo(seller), "done");
      assert.strictEqual(yield* giveTo(seller), "done");
      assert.deepStrictEqual(yield* commissions, [{ amount: 100, affiliate: { customerId: seller } }]);
      World.isWith((yield* orderNow(order.id)).affiliate ?? undefined, { id: seller });
      assert.strictEqual(yield* giveTo(other), "done");
      assert.deepStrictEqual(yield* commissions, [{ amount: 100, affiliate: { customerId: other } }]);
      assert.strictEqual(yield* giveTo(null), "done");
      assert.deepStrictEqual(yield* commissions, []);
      assert.isNull((yield* orderNow(order.id)).affiliate);
    }),
  );

  test.effect("have statuses of the operator, each for one of the usual ones", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: orderId } = yield* mixed(id);
      const blank = { hue: null, position: 1 } as const;
      yield* operation(OrderLabels.add({ ...blank, name: "Waits for papers", status: "pending" }));
      yield* operation(OrderLabels.add({ ...blank, name: "Finished", status: "active", position: 2 }));
      const labels = yield* inquiry(OrderLabels.list);
      const papers = yield* firstOf(labels);
      const finished = yield* firstOf(Array.drop(labels, 1));
      const label = Effect.map(orderNow(orderId), (order) => order.label?.name ?? null);

      assert.strictEqual(yield* ruleOf(on(orderId, OrderLabels.give(orderId, finished.id))), "order_label_unfit");
      yield* on(orderId, OrderLabels.give(orderId, papers.id));
      assert.strictEqual(yield* label, "Waits for papers");
      assert.lengthOf((yield* inquiry(OrderList.list({ labelId: papers.id }))).entries, 1);
      assert.strictEqual(
        yield* ruleOf(operation(OrderLabels.edit(papers.id, { ...blank, name: "Finished", status: "pending" }))),
        "order_labels_name_taken",
      );
      yield* accept(orderId);
      assert.isNull(yield* label, "it counted as another status than the order has now");

      yield* on(orderId, OrderLabels.give(orderId, finished.id));
      yield* operation(OrderLabels.edit(finished.id, { ...blank, name: "Finished", status: "pending" }));
      assert.isNull(yield* label);
      yield* operation(OrderLabels.remove(finished.id));
      assert.lengthOf(yield* inquiry(OrderLabels.list), 1);
    }),
  );

  test.effect("are handled together, and those that are refused stay as they were", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const orders = yield* Effect.forEach(Array.range(1, 3), () =>
        Effect.map(World.order(id, { products: [World.cartProduct(plan)] }), ({ order }) => order.id),
      );
      const first = yield* firstOf(orders);
      yield* withdraw(first);
      assert.deepStrictEqual(yield* Several.each(orders, (each) => accept(each)), [
        { id: first, rule: "order_not_pending" },
      ]);
      assert.deepStrictEqual(Array.map(yield* Several.each(orders, remove), Struct.get("rule")), [
        "order_not_withdrawn",
        "order_not_withdrawn",
      ]);
      assert.deepStrictEqual(yield* Several.each([first], remove), [], "it is not there any more");
    }),
  );

  test.effect("set nothing up if they are accepted and withdrawn at once", () =>
    Effect.gen(function* () {
      const { accounts } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* Effect.all([ruleOf(accept(order.id)), withdraw(order.id)], { concurrency: "unbounded" });
      yield* World.work;
      World.isWith(yield* orderNow(order.id), { status: "cancelled" });
      assert.deepStrictEqual(yield* statesOf(order.id), ["cancelled"]);
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 0);
    }),
  );
});
