import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import type { Recurring } from "#domain/Cycle";
import type { CustomerId, ProductId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Assortment, Choosable, type Sale, SoldCart } from "#domain/Selling";
import { CartQuote } from "#domain/Store";
import { Slug } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OrderList from "#server/OrderList";
import * as Orders from "#server/Orders";
import * as Products from "#server/Products";
import * as Selling from "#server/Selling";
import * as ServiceList from "#server/ServiceList";
import * as Store from "#server/Store";

import * as World from "../support/world.ts";

const exact = { onExcessProperty: "error" } as const;
const reading = <A, E, R>(id: CustomerId, effect: Effect.Effect<A, E, R>) => inquiry(ofAccount(id)(effect));
const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

type Wanted = Partial<typeof SoldCart.Encoded>;

const cartWith = (wanted: Wanted) =>
  Schema.decodeEffect(SoldCart)({ products: [], domains: [], reduction: null, ...wanted });

/** Sells something as a shop does it by default, unless something else is said. */
const sell = (id: CustomerId, wanted: Wanted, values: Partial<Sale> = {}) =>
  Effect.gen(function* () {
    const cart = yield* cartWith(wanted);
    return yield* World.onAccount(
      id,
      Selling.sell({
        cart,
        registrant: World.registrant,
        gateway: null,
        notes: "",
        isAccepted: false,
        isConfirmed: true,
        invoicing: "sent",
        ...values,
      }),
    );
  });

const sold = (
  productId: ProductId,
  cycle?: Recurring,
  values: Partial<(typeof SoldCart.Encoded)["products"][number]> = {},
) => ({ ...World.cartProduct(productId, cycle), addons: [], fees: null, ...values });

const servicesOf = (customerId: CustomerId) =>
  Effect.map(inquiry(ServiceList.list({ customerId })), Struct.get("entries"));

layer(World.layer, { buildPerTest: true })("What staff sell", (test) => {
  test.effect("can cost what was agreed, in a cycle that the catalogue does not have", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backup = yield* World.addAddon(plan, 200, 0);
      const agreed = sold(plan, "annually", {
        fees: { price: 9000, setup: 500 },
        addons: [{ productId: backup, quantity: 1, fees: { price: 700, setup: 0 } }],
      });
      const domain = { ...World.cartDomain("ada.com"), years: 2, fees: { first: 100, renewal: 1900 } };
      const cart = yield* cartWith({ products: [agreed], domains: [domain] });
      const quote = yield* reading(id, Selling.quote(cart, "en"));
      yield* Schema.decodeEffect(Schema.toType(CartQuote), exact)(quote);
      assert.strictEqual(quote.total, 10_300);
      assert.deepStrictEqual(
        Array.map(quote.later, ({ amount, months, until }) => [amount, months, until]),
        [
          [9700, 12, null],
          [1900, 24, null],
        ],
      );

      yield* sell(id, { products: [agreed], domains: [domain] });
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 10_300);
      const services = yield* servicesOf(id);
      assert.sameMembers(
        Array.map(services, ({ recurring }) => recurring.amount as number),
        [9000, 700],
      );
      const registered = yield* World.onlyDomain;
      World.isWith(registered, { years: 2, firstAmount: 100, recurringAmount: 1900 });
    }),
  );

  test.effect("is refused at the price of the catalogue in a cycle that has none", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const free = yield* World.addProduct({ prices: {}, values: { payType: "free" } });
      yield* refusal(sell(id, { products: [sold(plan, "annually")] }), "cycle_not_offered");
      const fees = { price: 1, setup: 0 };
      yield* refusal(sell(id, { products: [sold(free, "monthly", { fees })] }), "cycle_not_offered");
      yield* refusal(
        sell(id, { domains: [{ ...World.cartDomain("ada.unknown"), fees: { first: 1, renewal: 1 } }] }),
        "domain_not_offered",
      );
    }),
  );

  test.effect("can be hidden from the store", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { status: "unlisted" } });
      const secret = yield* World.addAddon(plan, 200, 0, "monthly", { status: "unlisted" });
      const assortment = yield* reading(id, Selling.assortment);
      yield* Schema.decodeEffect(Schema.toType(Assortment), exact)(assortment);
      World.isWith(assortment.products[0], { id: plan, isHidden: true });
      const choosable = yield* reading(id, Selling.choosable(plan, "monthly"));
      yield* Schema.decodeEffect(Schema.toType(Choosable), exact)(choosable);
      assert.deepStrictEqual(Array.map(choosable.addons, Struct.get("id")), [secret]);

      const addons = [{ productId: secret, quantity: 1, fees: null }];
      yield* sell(id, { products: [sold(plan, "monthly", { addons })] });
      assert.lengthOf(yield* servicesOf(id), 2);
      const own = { ...World.cartProduct(plan), addons: [{ productId: secret, quantity: 1 }] };
      yield* refusal(World.order(id, { products: [own] }), "addon_not_offered");
    }),
  );

  test.effect("can have add-ons that the store does not show while a product is ordered", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const always = yield* World.addAddon(plan, 200, 0);
      const later = yield* World.addAddon(plan, 300, 0);
      const { stock: _, ...rest } = yield* inquiry(Products.view(plan));
      const addons = Array.map([always, later], (addon) => ({ id: addon, atOrder: addon === always }));
      yield* operation(Products.edit(plan, { ...rest, addons }));
      const shown = yield* inquiry(Store.product(Slug.make("plan-1"), { customerId: null, language: "en" }));
      assert.deepStrictEqual(Array.map(shown.addons, Struct.get("id")), [always]);
      const own = { ...World.cartProduct(plan), addons: [{ productId: later, quantity: 1 }] };
      yield* refusal(World.order(id, { products: [own] }), "addon_not_offered");

      // Staff can add it at once, and customers once they have the service.
      const chosen = [{ productId: later, quantity: 1, fees: null }];
      yield* sell(id, { products: [sold(plan, "monthly", { addons: chosen })] });
      assert.lengthOf(yield* servicesOf(id), 2);
      const { id: parentId } = yield* World.running((yield* World.addCustomer("Ben")).id, plan);
      const { customerId } = yield* World.serviceNow(parentId);
      yield* World.order(customerId, { products: [{ ...World.cartProduct(later), parentId, domain: null }] });
      assert.lengthOf(yield* servicesOf(customerId), 2);
    }),
  );

  test.effect("is told in the language of whoever asks, while the invoice has that of the customer", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const agreed = sold(yield* World.addProduct({ prices: { monthly: 1000 } }), "monthly", {
        fees: { price: 1000, setup: 500 },
      });
      const cart = yield* cartWith({ products: [agreed] });
      const linesIn = (language: Language) =>
        Effect.map(reading(id, Selling.quote(cart, language)), ({ products }) =>
          Array.map(
            Array.flatMap(products, ({ lines }) => lines),
            ({ name }) => name,
          ),
        );
      assert.include(yield* linesIn("de"), "Plan 1 – Einrichtungsgebühr");
      assert.include(yield* linesIn("en"), "Plan 1 – setup fee");
      yield* sell(id, { products: [agreed] });
      const [invoice] = yield* World.unpaid(id);
      assert.include(
        Array.map(invoice?.items ?? [], ({ description }) => description),
        "Plan 1 – setup fee",
      );
    }),
  );

  test.effect("can have a discount that nobody else gets", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const products = [sold(plan)];
      const reduction = {
        _tag: "Own" as const,
        discount: { _tag: "Percent" as const, rate: 25_000 },
        recurring: true,
        renewals: 1,
      };
      const quote = yield* reading(id, Selling.quote(yield* cartWith({ products, reduction }), "en"));
      assert.strictEqual(quote.total, 750);
      // The first renewal is the last one with the discount.
      assert.deepStrictEqual(
        Array.map(quote.later, ({ amount, from, until }) => [amount, from, until]),
        [
          [750, "2025-02-15", "2025-02-15"],
          [1000, "2025-03-15", null],
        ],
      );
      yield* sell(id, { products, reduction });
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 750);

      const bob = yield* World.addCustomer("Bob");
      const { promotion } = yield* inquiry(
        Effect.flatMap(OrderList.list({ customerId: id }), ({ entries }) =>
          Effect.flatMap(Effect.fromOption(Array.head(entries)), (order) => Orders.staffView(order.id)),
        ),
      );
      assert.isNotNull(promotion);
      const again = { products, reduction: { _tag: "Code" as const, code: promotion?.code ?? "" } };
      yield* refusal(sell(bob.id, again), "promotion_not_valid");
      const yen = { ...reduction, discount: { _tag: "Fixed" as const, amounts: { JPY: 5 } } };
      yield* refusal(sell(bob.id, { products, reduction: yen }), "promotion_not_valid");
    }),
  );

  test.effect("can be accepted at once, and stay without mails", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const products = [sold(plan)];
      yield* sell(id, { products }, { isAccepted: true, isConfirmed: false, invoicing: "silent" });
      const [unpaid] = yield* World.unpaid(id);
      assert.strictEqual(unpaid?.total, 1000);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OrderConfirmation"), 0);
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 0);
      const { entries } = yield* inquiry(OrderList.list({ customerId: id }));
      assert.deepStrictEqual(Array.map(entries, Struct.get("status")), ["active"]);
      assert.deepStrictEqual(Array.map(yield* servicesOf(id), Struct.get("status")), ["active"]);

      yield* sell(id, { products });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OrderConfirmation"), 1);
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 1);
    }),
  );

  test.effect("is delivered without an invoice, and paid for from the next period on", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* sell(
        id,
        {
          products: [sold(plan)],
          domains: [{ ...World.cartDomain("ada.com"), fees: null }],
        },
        { invoicing: "none" },
      );
      assert.isNull(invoice);
      yield* World.work;
      const [service] = yield* servicesOf(id);
      World.isWith(service, { status: "active", nextDue: "2025-02-15" });
      World.isWith(yield* World.onlyDomain, { status: "active", nextDue: "2026-01-15" });
      assert.lengthOf(yield* World.unpaid(id), 0);
      const { entries } = yield* inquiry(OrderList.list({ customerId: id }));
      World.isWith(entries[0], { status: "active", invoice: null });
      yield* World.liveThrough("2025-02-10");
      const [renewal] = yield* World.unpaid(id);
      assert.strictEqual(renewal?.total, 1000);
    }),
  );

  test.effect("is nothing to a customer whose account is closed, nor more than there is", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Gone", { status: "closed" });
      const bob = yield* World.addCustomer("Bob");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { stock: 1 } });
      const products = [sold(plan)];
      yield* refusal(sell(id, { products }), "account_closed");
      yield* sell(bob.id, { products });
      yield* refusal(sell(bob.id, { products }), "products_in_stock");
      yield* operation(Writer.use((writer) => writer.update(tables.products).set({ status: "retired" })));
      yield* refusal(sell(bob.id, { products }), "product_not_available");
    }),
  );
});
