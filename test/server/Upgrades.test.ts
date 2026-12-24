import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref } from "effect";

import * as Amount from "#domain/Amount";
import type { Choices } from "#domain/Choice";
import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import { PromotionCode } from "#domain/Promotions";
import * as Rate from "#domain/Rate";
import type { ServiceChange } from "#domain/Upgrades";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { first, known, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** A small and a big plan that can be exchanged. */
const plans = Effect.gen(function* () {
  const small = yield* World.addProduct({ prices: { monthly: 1000 } });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, package: "business" });
  yield* World.makeExchangeable(small, big);
  return { small, big };
});

const changeOf = Effect.fnUntraced(function* (id: ServiceId, values: Partial<ServiceChange>) {
  const { productId, cycle, quantity, choices } = yield* World.serviceNow(id);
  assert(productId !== null);
  return { productId, cycle, quantity, choices, ...values };
});

/** Orders an add-on for a running service, as the basket of its customer does. */
const orderAddon = (customerId: CustomerId, parentId: ServiceId, productId: ProductId, quantity = 1) =>
  World.order(customerId, {
    products: [{ ...World.cartProduct(productId), parentId, quantity, domain: null }],
  }).pipe(Effect.map(({ invoice }) => invoice));

const upgrade = (customerId: CustomerId, id: ServiceId, values: Partial<ServiceChange>) =>
  Effect.flatMap(changeOf(id, values), (change) => World.onAccount(customerId, Upgrades.order(id, change)));

const quote = (customerId: CustomerId, id: ServiceId, values: Partial<ServiceChange>) =>
  Effect.flatMap(changeOf(id, values), (change) => World.onAccount(customerId, Upgrades.quote(id, change)));

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

const atHalf = operation(
  Writer.use((writer) =>
    writer.insert(tables.promotions).values({
      code: PromotionCode.make("HALF"),
      discount: { _tag: "Percent", rate: Rate.Rate.make(50_000) },
      cycles: [],
    }),
  ),
);

layer(World.layer, { buildPerTest: true })("Upgrades", (test) => {
  test.effect("cost what is left of the period, and are made when they are paid", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);

      yield* World.setDay("2025-01-30");
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      // 16 of 31 days are left.
      World.isWith(order, { total: Math.round((4000 * 16) / 31) - Math.round((1000 * 16) / 31) });
      World.isWith(yield* World.serviceNow(service.id), { productId: small });

      const again = yield* upgrade(id, service.id, { productId: big });
      assert(again !== undefined);
      World.isWith(yield* World.invoiceNow(order.id), { status: "cancelled" });
      yield* World.pay(again, "upgrade");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), {
        productId: big,
        recurringAmount: 4000,
        nextDue: "2025-02-15",
      });
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com", "change example.com"]);
      assert.strictEqual(yield* World.mailsOf("ServiceChanged"), 1);
      yield* refusal(upgrade(id, service.id, { productId: big }), "upgrade_changes_nothing");
    }),
  );

  // Otherwise it could be paid later at the price of a few days and last for a whole period.
  test.effect("are offered for what their invoice then comes to, with its taxes", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      const { due } = yield* quote(id, service.id, { productId: big });
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      assert.deepStrictEqual(due, World.dollars(order.total));
      assert.strictEqual(order.total, 3600);
      const [listed] = (yield* World.onAccount(id, Orders.list({}))).entries;
      assert.deepStrictEqual(listed?.total, due);
    }),
  );

  test.effect("are offered plan by plan, the one that the service has first, each with its own options", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      // Nobody can buy this one in a cycle that has no price.
      const yearly = yield* World.addProduct({ prices: { annually: 9000 } });
      yield* World.makeExchangeable(small, yearly);
      const service = yield* World.running(id, small);
      const offered = yield* World.onAccount(id, Upgrades.plans(service.id));
      assert.deepStrictEqual(
        Array.map(offered, ({ cycle, product, recurring }) => [product.id, cycle, recurring]),
        [
          [small, "monthly", World.dollars(1000)],
          [big, "monthly", World.dollars(4000)],
          [yearly, "annually", World.dollars(9000)],
        ],
      );
      World.isWith(yield* quote(id, service.id, { productId: big }), {
        subtotal: World.dollars(3000),
        due: World.dollars(3600),
        taxInclusive: false,
      });
    }),
  );

  test.effect("that nobody has paid for lapse when the renewal is billed", () =>
    Effect.gen(function* () {
      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 5, domains: 5 } });
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      yield* World.setDay("2025-02-09");
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      yield* World.setDay("2025-02-10");
      yield* World.onAccount(id, Renewals.invoice);
      World.isWith(yield* World.invoiceNow(order.id), { status: "cancelled" });

      yield* World.pay(order, "late", order.total);
      World.isWith(yield* World.serviceNow(service.id), { productId: small });
      assert.strictEqual(yield* World.creditOf(id), order.total, "a payment that was on its way becomes credit");
      yield* refusal(upgrade(id, service.id, { productId: big }), "invoice_renewal_exists");

      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      // 5 of 31 days, and the whole period that follows.
      const { due } = yield* quote(id, service.id, { productId: big });
      assert.deepStrictEqual(due, World.dollars(Math.round((3000 * 5) / 31) + 3000));
    }),
  );

  test.effect("to a smaller plan return the difference once, and not more than was paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      yield* atHalf;
      const full = yield* World.running(id, big);
      const half = yield* World.running(id, big, { promotion: PromotionCode.make("HALF") });
      World.isWith(yield* quote(id, full.id, { productId: small }), { due: World.dollars(0) });

      yield* World.setRules({ creditDowngrades: true });
      yield* Effect.all(Array.replicate(Effect.exit(upgrade(id, full.id, { productId: small })), 8), {
        concurrency: "unbounded",
      });
      assert.strictEqual(yield* World.creditOf(id), 3000);
      yield* upgrade(id, half.id, { productId: small });
      assert.strictEqual(yield* World.creditOf(id), 4000);
    }),
  );

  test.effect("to another cycle begin a new period", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      const service = yield* World.running(id, plan);
      yield* World.setDay("2025-01-30");
      const offers = yield* World.onAccount(id, Upgrades.offers(service.id));
      assert.lengthOf(offers, 1);
      World.isWith(offers[0], { cycle: "annually", due: World.dollars(10_000 - 516) });
      const order = yield* upgrade(id, service.id, { cycle: "annually" });
      assert(order !== undefined);
      yield* World.pay(order, "year");
      World.isWith(yield* World.serviceNow(service.id), {
        cycle: "annually",
        nextDue: "2026-01-30",
        nextInvoice: "2026-01-30",
        anchorDay: 30,
        recurringAmount: 10_000,
      });
      yield* refusal(upgrade(id, service.id, { cycle: "monthly" }), "upgrade_paid_ahead");
      yield* World.setDay("2026-01-20");
      yield* World.onAccount(id, Renewals.invoice);
      const [renewal] = yield* World.unpaid(id);
      World.isWith(renewal?.items[0], { amount: 10_000, periodStart: "2026-01-30" });
    }),
  );

  test.effect("to a cycle or plan without a price are refused", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      for (const productId of [small, big]) {
        yield* refusal(upgrade(id, service.id, { productId, cycle: "free" }), "cycle_not_offered");
      }
    }),
  );

  test.effect("change options, and add-ons are renewed and cancelled with their service", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: groupId } = yield* World.addGroup("Friends", { discount: Rate.Rate.make(10_000) });
      const addresses = yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const extras = yield* known(
            first(
              writer
                .insert(tables.optionGroups)
                .values({ name: { en: "Extras" } })
                .returning(),
            ),
          );
          yield* writer.insert(tables.optionGroupProducts).values({ groupId: extras.id, productId: plan });
          const option = yield* known(
            first(
              writer
                .insert(tables.options)
                .values({ groupId: extras.id, name: { en: "Addresses" }, kind: "quantity", minimum: 1, maximum: 5 })
                .returning(),
            ),
          );
          const value = yield* known(
            first(
              writer
                .insert(tables.optionValues)
                .values({ optionId: option.id, name: { en: "Address" } })
                .returning(),
            ),
          );
          yield* writer.insert(tables.prices).values({
            valueId: value.id,
            currency: World.usd,
            cycle: "monthly",
            price: Amount.Amount.make(200),
            setupFee: Amount.zero,
          });
          return value.id;
        }),
      );
      const backups = yield* World.addAddon(plan, 310, 50);
      const { id } = yield* World.addCustomer("Ada Lovelace", { groupId });
      const choose = (quantity: number): Choices => [{ value: addresses, quantity }];
      const service = yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), choices: choose(1) }],
      });
      World.isWith(service, { firstAmount: 1080, recurringAmount: 1200 });
      const offered = Effect.map(
        World.onAccount(id, Upgrades.options(service.id)),
        Array.flatMap(({ values }) => values),
      );
      assert.deepStrictEqual(yield* offered, [{ id: addresses, name: { en: "Address" }, price: World.dollars(180) }]);
      yield* operation(Writer.use((writer) => writer.update(tables.options).set({ hidden: true })));
      assert.lengthOf(yield* offered, 1, "what a service has stays on offer");
      yield* refusal(quote(id, service.id, { choices: choose(9) }), "option_quantity_out_of_range");
      const order = yield* upgrade(id, service.id, { choices: choose(3) });
      assert(order !== undefined);
      World.isWith(order, { total: 360 });
      yield* World.pay(order, "options");
      World.isWith(yield* World.serviceNow(service.id), { recurringAmount: 1600, choices: choose(3) });

      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 5, domains: 5 } });
      yield* World.setDay("2025-02-05");
      const added = yield* orderAddon(id, service.id, backups);
      World.isWith(added, { total: 90 + 45 });
      yield* refusal(orderAddon(id, service.id, backups), "addon_not_offered");
      yield* World.pay(added, "backups");
      yield* World.work;
      yield* World.setDay("2025-02-10");
      const billed = Effect.gen(function* () {
        yield* World.onAccount(id, Renewals.invoice);
        return Array.map(yield* World.unpaid(id), ({ total }): number => total);
      });
      assert.deepStrictEqual(yield* billed, [1440 + 279]);
      yield* World.onAccount(
        id,
        Services.requestCancellation(service.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      assert.deepStrictEqual(yield* billed, []);
      yield* World.onAccount(id, Services.dismissCancellation(service.id));
      assert.deepStrictEqual(yield* billed, [1440 + 279]);
    }),
  );
});
