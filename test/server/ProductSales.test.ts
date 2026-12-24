import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { Price } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Rate } from "#domain/Rate";
import { inquiry, operation } from "#server/Operation";
import * as Products from "#server/Products";
import * as ProductSales from "#server/ProductSales";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

layer(World.layer, { buildPerTest: true })("What a product brings in", (test) => {
  test.effect("is told by price, for a month, after the discounts of customers", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-10");
      const small = yield* World.addProduct({ prices: { monthly: 1000, annually: 9600 } });
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      const { id: groupId } = yield* World.addGroup("Friends", { discount: Rate.make(50_000) });
      const { id: ada } = yield* World.addCustomer("Ada");
      const { id: ben } = yield* World.addCustomer("Ben", { groupId });
      yield* World.running(ada, small);
      yield* World.running(ben, small);
      yield* World.running(ada, small, {}, "annually");
      // Who has it already keeps what was agreed.
      const now = yield* inquiry(Products.view(small));
      assert(now.payment._tag === "Recurring");
      yield* operation(
        Products.edit(small, {
          ...now,
          payment: {
            ...now.payment,
            prices: Array.map(now.payment.prices, (price) =>
              price.cycle === "monthly" ? { ...price, price: Price.make(1200) } : price,
            ),
          },
        }),
      );
      yield* World.setDay("2025-04-10");
      yield* World.running(ada, small);
      yield* World.running(ada, large);

      const sales = yield* inquiry(ProductSales.view(small));
      const lines = Array.map(sales.prices, ({ cycle, income, isListed, price, services }) => [
        cycle,
        price.amount,
        isListed,
        services,
        income.amount,
      ]);
      assert.sameDeepMembers(lines, [
        ["monthly", 1000, false, 2, 1500],
        ["monthly", 1200, true, 1, 1200],
        ["annually", 9600, true, 1, 800],
      ]);
      World.isWith(sales, { services: 4, income: World.dollars(3500) });
      assert.lengthOf(sales.months, 12);
      assert.deepStrictEqual(Array.takeRight(sales.months, 3), [
        { month: "2025-02-01", services: 0 },
        { month: "2025-03-01", services: 3 },
        { month: "2025-04-01", services: 1 },
      ]);

      const all = yield* inquiry(ProductSales.incomes);
      assert.deepStrictEqual(all.income, World.dollars(6500));
      assert.sameDeepMembers(
        [...all.products],
        [
          { id: small, services: 4, income: World.dollars(3500) },
          { id: large, services: 1, income: World.dollars(3000) },
        ],
      );
    }),
  );

  test.effect("comes with how often its add-ons are had, and what it was changed to in this year", () =>
    Effect.gen(function* () {
      yield* World.setDay("2024-12-10");
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      const backups = yield* World.addAddon(small, 200, 0);
      yield* World.addAddon(small, 300, 0);
      yield* World.makeExchangeable(small, large);
      const { id } = yield* World.addCustomer();
      const withBackups = {
        products: [{ ...World.cartProduct(small), addons: [{ productId: backups, quantity: 1 }] }],
      };
      yield* World.running(id, small, withBackups);
      const [early, late] = [yield* World.running(id, small), yield* World.running(id, small)];
      const change = { productId: large, cycle: "monthly", quantity: 1, choices: [], starts: "now" } as const;
      yield* World.onAccount(id, Upgrades.decide(early.id, change));
      yield* World.setDay("2025-01-02");
      World.isWith(yield* inquiry(ProductSales.matches(small)), { since: "2025-01-01", changes: [] });
      yield* World.onAccount(id, Upgrades.decide(late.id, change));
      assert.deepStrictEqual(yield* inquiry(ProductSales.matches(small)), {
        services: 1,
        addons: [{ id: backups, services: 1 }],
        since: CalendarDate.CalendarDate.make("2025-01-01"),
        changes: [{ id: large, changes: 1 }],
      });
    }),
  );

  test.effect("is nothing for one that nobody has, and not found for one that is not there", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      World.isWith(yield* inquiry(ProductSales.view(id)), { prices: [], services: 0, income: World.dollars(0) });
      yield* operation(Products.remove(id));
      assert.strictEqual((yield* Effect.flip(inquiry(ProductSales.view(id))))._tag, "NotFound");
    }),
  );
});
