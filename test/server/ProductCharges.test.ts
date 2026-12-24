import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { Price } from "#domain/Amount";
import type { ProductId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CountryCode, CurrencyCode } from "#domain/Text";
import { inquiry, operation } from "#server/Operation";
import * as ProductCharges from "#server/ProductCharges";
import * as Products from "#server/Products";
import * as TaxRules from "#server/TaxRules";

import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const addRule = (country: string, rate: number) =>
  operation(
    TaxRules.add({
      level: 1,
      name: { en: "VAT" },
      country: CountryCode.make(country),
      area: null,
      rate: Rate.make(rate),
      follows: false,
    }),
  );

/** Whoever pays, where they are, the rates of their taxes, and how much it is in all. */
const paid = Effect.fnUntraced(function* (id: ProductId) {
  const { cycles } = yield* inquiry(ProductCharges.view(id, undefined));
  return Array.map(cycles, ({ charges, cycle }) => [
    cycle,
    ...Array.map(charges, ({ customer, taxes, total }) => [
      customer._tag === "Member" ? customer.group : `${customer._tag} ${customer.country}`,
      Array.map(taxes, ({ rate }) => rate),
      total,
    ]),
  ]);
});

layer(World.layer, { buildPerTest: true })("What customers pay for a product", (test) => {
  test.effect("has the taxes of their country and the discount of their group", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true });
      yield* addRule("DE", 19_000);
      yield* addRule("FR", 20_000);
      yield* World.addGroup("Friends", { discount: Rate.make(10_000) });
      yield* World.addGroup("Others", {});
      const id = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      assert.deepStrictEqual(yield* paid(id), [
        [
          "monthly",
          ["Person DE", [19_000], 1190],
          ["Person FR", [20_000], 1200],
          ["Company FR", [0], 1000],
          ["Person JP", [], 1000],
          ["Friends", [19_000], 1071],
        ],
        [
          "annually",
          ["Person DE", [19_000], 11_900],
          ["Person FR", [20_000], 12_000],
          ["Company FR", [0], 10_000],
          ["Person JP", [], 10_000],
          ["Friends", [19_000], 10_710],
        ],
      ]);
    }),
  );

  test.effect("is less without the tax that prices contain", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true, taxInclusive: true });
      yield* addRule("DE", 19_000);
      const id = yield* World.addProduct({ prices: { monthly: 1190 } });
      assert.deepStrictEqual(yield* paid(id), [
        [
          "monthly",
          ["Person DE", [19_000], 1190],
          ["Person FR", [], 1000],
          ["Company FR", [0], 1000],
          ["Person JP", [], 1000],
        ],
      ]);
    }),
  );

  test.effect("follows the prices that wait, and is in a currency on offer", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { onetime: 1000 }, values: { payType: "onetime" } });
      const { payment } = yield* inquiry(Products.view(id));
      assert(payment._tag === "Onetime");
      const [price] = payment.prices;
      assert(price !== undefined);
      yield* operation(
        Products.draft(id, {
          payment: { ...payment, prices: [{ ...price, price: Price.make(1500) }] },
          taxable: false,
        }),
      );
      const { currency, cycles } = yield* inquiry(ProductCharges.view(id, CurrencyCode.make("CHF")));
      assert.strictEqual(currency.code, World.usd);
      assert.deepStrictEqual(
        Array.map(cycles, ({ charges, cycle }) => [cycle, Array.map(charges, ({ total }) => total)]),
        [["onetime", [1500, 1500]]],
      );
    }),
  );
});
