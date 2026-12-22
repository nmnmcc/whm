import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { Amount } from "#domain/Amount";
import type { Cycle } from "#domain/Cycle";
import { ProductId } from "#domain/Ids";
import { leastOf, type StoreGroup } from "#domain/Store";
import { Slug } from "#domain/Text";

const product = (cycle: Cycle, price: number, isSoldOut = false): StoreGroup["products"][number] => ({
  id: ProductId.make("0199a0b2-0000-7000-8000-000000000001"),
  slug: Slug.make("starter"),
  name: { text: "Starter", language: "en" },
  description: { text: "", language: "en" },
  payType: "recurring",
  offers: [{ cycle, price: Amount.make(price), setupFee: Amount.make(0) }],
  quantities: "one",
  isSoldOut,
  periods: null,
  termDays: null,
});

const least = (...products: StoreGroup["products"]) =>
  Option.getOrNull(Option.map(leastOf({ products }), ({ cycle, price }) => [cycle, price]));

describe("What a group of products costs at least", () => {
  it("is the price that comes to the least in a month", () => {
    assert.deepStrictEqual(least(product("monthly", 500), product("annually", 4800)), ["annually", 4800]);
    assert.deepStrictEqual(least(product("annually", 7200), product("monthly", 500)), ["monthly", 500]);
  });

  it("is paid once only where nothing is paid again and again", () => {
    assert.deepStrictEqual(least(product("onetime", 100), product("monthly", 500)), ["monthly", 500]);
    assert.deepStrictEqual(least(product("onetime", 900), product("onetime", 100)), ["onetime", 100]);
  });

  it("is not that of what is free or sold out", () => {
    assert.deepStrictEqual(least(product("free", 0), product("monthly", 300, true), product("monthly", 500)), [
      "monthly",
      500,
    ]);
    assert.isNull(least(product("free", 0)));
  });
});
