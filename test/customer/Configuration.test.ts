import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Struct } from "effect";

import { pricedOf, usual } from "#customer/pages/store/Configuration";
import * as Amount from "#domain/Amount";
import { ProductId, StockWaitId } from "#domain/Ids";
import type { Quantities } from "#domain/Vocabulary";

const which = {
  productId: ProductId.make("0198f000-0000-7000-8000-000000000001"),
  waitId: StockWaitId.make("0198f000-0000-7000-8000-000000000002"),
};

const server = (quantities: Quantities): Parameters<typeof usual>[0] => ({
  addons: [],
  naming: "hostname",
  offers: [{ cycle: "monthly", price: Amount.Amount.make(990), setupFee: Amount.zero }],
  options: [],
  quantities,
  sources: [],
  takesKey: true,
});

/** How many are ordered of each entry that somebody finds in the form who has waited for so many. */
const orderedOf = (quantities: Quantities, quantity: number) =>
  Option.map(pricedOf(usual(server(quantities), {}, { choices: [], quantity }), which), ({ products }) =>
    Array.map(products, Struct.get("quantity")),
  );

describe("What was waited for", () => {
  it("is as many servers with a name each, and not as many for each name", () => {
    assert.deepStrictEqual(orderedOf("several", 3), Option.some([1, 1, 1]));
  });

  it("is one server where one has a quantity of its own", () => {
    assert.deepStrictEqual(orderedOf("scaling", 3), Option.some([3]));
  });
});
