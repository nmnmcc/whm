import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { PromotionCode } from "#domain/Promotions";
import * as Rate from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Payments from "#server/Payments";
import * as Store from "#server/Store";
import * as Ways from "#server/Ways";

import { wholeCountry } from "../support/places.ts";
import * as World from "../support/world.ts";

const work = (amount: number): Invoices.Line => ({
  kind: "manual",
  description: "Work",
  amount: Amount.Amount.make(amount),
  taxable: true,
});

const { begin } = World;

layer(World.layer, { buildPerTest: true })("Orders and payments", (test) => {
  test.effect("a service is set up when the whole invoice is paid", () =>
    Effect.gen(function* () {
      const { accounts } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      World.isWith(invoice, { total: 1000, status: "unpaid", number: "INV-1" });

      assert.isTrue(yield* World.pay(invoice, "first", 400));
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", paid: 400 });
      assert.isFalse(yield* World.pay(invoice, "first", 400), "the same payment is told twice");
      yield* World.work;
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 0);

      yield* World.pay(invoice, "second", 700);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1100, credit: -100 });
      assert.strictEqual(yield* World.creditOf(id), 100, "what is paid too much becomes credit");

      assert.deepStrictEqual(yield* World.waiting, ["create"]);
      yield* World.work;
      const service = yield* Database.use(({ read }) =>
        read.query.services.findFirst({ where: { orderId: order.id } }),
      );
      World.isWith(service, { status: "active", nextDue: "2025-02-15", nextInvoice: "2025-02-15" });
      assert.strictEqual(HashMap.size(yield* Ref.get(accounts)), 1);
    }),
  );

  test.effect("a payment that arrives many times at once counts once", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [work(1000)], due: begin, announce: true }));
      const answers = yield* Effect.all(Array.replicate(World.pay(invoice, "same", 1000), 8), {
        concurrency: "unbounded",
      });
      assert.strictEqual(
        Array.countBy(answers, (isNew) => isNew),
        1,
      );
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1000 });
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("taxes are added, credit is used, and given back when the invoice is cancelled", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values([
            { level: 1, name: { en: "VAT" }, country: wholeCountry("GB"), rate: Rate.Rate.make(20_000) },
            { level: 1, name: { en: "None" }, rate: Rate.Rate.make(0) },
          ]),
        ),
      );
      const { id } = yield* World.addCustomer("Ada Lovelace", { address: World.registrant.address });
      yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(500), { _tag: "Adjusted", note: "goodwill" }));
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [work(1000)], due: begin, announce: true }));
      World.isWith(invoice, { tax1: 200, total: 1200, credit: 500 });
      assert.strictEqual(Ledger.balanceOf(invoice), Amount.Amount.make(700));
      yield* World.onAccount(
        id,
        Effect.flatMap(Ledger.invoiceOf(invoice.id), (now) => Invoices.withdraw(now, "withdrawn", "Mistake")),
      );
      assert.strictEqual(yield* World.creditOf(id), 500);
    }),
  );

  test.effect("no more is refunded than was paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [work(1000)], due: begin, announce: true }));
      yield* World.pay(invoice, "payment");
      const refund = (amount: number) =>
        World.onAccount(
          id,
          Effect.gen(function* () {
            const { read } = yield* Database;
            const payment = yield* read.query.transactions.findFirst({ where: { customerId: id } });
            assert(payment !== undefined);
            const paid = yield* Ledger.invoiceOf(invoice.id);
            yield* Ledger.refundToCredit(paid, payment, Amount.Amount.make(amount), "Goodwill");
          }),
        );
      yield* refund(1000);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded" });
      assert.strictEqual(yield* World.creditOf(id), 1000);
      assert.strictEqual((yield* Effect.flip(refund(1)))._tag, "Refused");
    }),
  );

  test.effect("a promotion lowers the first payment, and is not used more often than allowed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { annually: 1000 } });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.promotions).values({
            code: PromotionCode.make("HALF"),
            discount: { _tag: "Percent", rate: Rate.Rate.make(50_000) },
            cycles: [],
            maxUses: 1,
          }),
        ),
      );
      const cart = { products: [World.cartProduct(plan, "annually")], promotion: PromotionCode.make("HALF") };
      const { invoice, order } = yield* World.order(id, cart);
      World.isWith(invoice, { total: 500 });
      const service = yield* Database.use(({ read }) =>
        read.query.services.findFirst({ where: { orderId: order.id } }),
      );
      World.isWith(service, { recurringAmount: 1000 });
      assert.strictEqual((yield* Effect.flip(World.order(id, cart)))._tag, "Refused");
    }),
  );

  test.effect("nobody orders without end", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.addCustomer();
      const once = World.order(id, { products: [World.cartProduct(plan)] });
      yield* Effect.replicateEffect(once, 30, { discard: true });
      World.isWith(yield* Effect.flip(once), { _tag: "Refused", rule: "too_many_attempts" });
      const other = yield* World.addCustomer("Grace");
      yield* World.order(other.id, { products: [World.cartProduct(plan)] });
    }),
  );

  test.effect("nothing is ordered at another price than the customer was told", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.addCustomer();
      const orderFor = (total: number) =>
        World.onAccount(
          id,
          Orders.place({
            cart: {
              products: [World.cartProduct(plan)],
              domains: [],
              renewals: [],
              renewedServices: [],
              promotion: null,
            },
            registrant: null,
            gateway: null,
            notes: "",
            referrer: null,
            total: Amount.Amount.make(total),
          }),
        );
      World.isWith(yield* Effect.flip(orderFor(900)), { _tag: "Refused", rule: "price_changed" });
      assert.deepStrictEqual(yield* World.unpaid(id), []);
      World.isWith((yield* orderFor(1000)).invoice, { total: 1000 });
    }),
  );

  test.effect("a cart is priced before its products have a domain, and ordered only when they have", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { requireDomain: true } });
      const { id } = yield* World.addCustomer();
      const cart = {
        products: [{ ...World.cartProduct(plan), domain: null }],
        domains: [],
        renewals: [],
        renewedServices: [],
        promotion: null,
      };
      const { products, total } = yield* inquiry(Store.quote(cart, { customerId: null, language: "en" }));
      assert.strictEqual(total, 1000);
      const lines = Array.flatMap(products, Struct.get("lines"));
      assert.match(Array.join(Array.map(lines, Struct.get("description")), "\n"), /^Plan 1 \(.+\)$/u);
      const refused = yield* Effect.flip(World.order(id, cart));
      World.isWith(refused, { _tag: "Refused", rule: "domain_required", part: "products.0" });
      assert.deepStrictEqual(yield* World.unpaid(id), []);
    }),
  );

  test.effect("are paid only through payment providers that are offered for orders", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.addCustomer();
      const orderThrough = (gateway: "gocardless" | "stripe") =>
        World.onAccount(
          id,
          Orders.place({
            cart: {
              products: [World.cartProduct(plan)],
              domains: [],
              renewals: [],
              renewedServices: [],
              promotion: null,
            },
            registrant: null,
            gateway,
            notes: "",
            referrer: null,
          }),
        );
      assert.deepStrictEqual(yield* inquiry(Payments.orderable), ["stripe"]);
      World.isWith(yield* Effect.flip(orderThrough("gocardless")), { _tag: "Refused", rule: "gateway_disabled" });
      const usual = { name: {}, position: 0, convertsTo: null };
      yield* operation(Ways.save("stripe", { ...usual, atOrder: false }));
      assert.deepStrictEqual(yield* inquiry(Payments.orderable), []);
      World.isWith(yield* Effect.flip(orderThrough("stripe")), { _tag: "Refused", rule: "gateway_disabled" });
      yield* operation(Ways.save("stripe", { ...usual, atOrder: true }));
      World.isWith((yield* orderThrough("stripe")).invoice, { gateway: "stripe" });
    }),
  );

  test.effect("a product has no price in a cycle or currency in which it is not sold", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.addCustomer();
      const error = yield* Effect.flip(World.order(id, { products: [World.cartProduct(plan, "annually")] }));
      World.isWith(error, { _tag: "Refused", rule: "cycle_not_offered" });
      const elsewhere = yield* World.addCustomer("Hanako", { currency: CurrencyCode.make("JPY") });
      assert.strictEqual(
        (yield* Effect.flip(World.order(elsewhere.id, { products: [World.cartProduct(plan)] })))._tag,
        "Refused",
      );
    }),
  );
});
