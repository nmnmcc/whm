import { assert, describe, it } from "@effect/vitest";
import { Array, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { ProductId } from "#domain/Ids";
import type { SellableProduct } from "#domain/Selling";
import { soFar, usual, type Written } from "#staff/pages/sales/OrderInput";
import { blankDomain } from "#staff/pages/sales/SoldFields";

import { euro } from "../support/reader.ts";

const product = (id: string, values: Partial<SellableProduct> = {}): SellableProduct => ({
  id: ProductId.make(`0199a0b2-0000-7000-8000-${String.padStart(12, "0")(id)}`),
  name: {},
  group: null,
  isHidden: false,
  payType: "recurring",
  quantities: "one",
  requireDomain: false,
  offers: [],
  ...values,
});

const money = (amount: number) => ({ amount: Amount.make(amount), currency: euro });
const named = (name: string) => ({ ...blankDomain, name });

const free = { offers: [], payType: "free" } as const;
const machine = product("1", free);
const hosting = product("2", { ...free, requireDomain: true });
const unpriced = product("3");
const products = [machine, hosting, unpriced];

const nothing: Written = {
  products: [],
  domains: [],
  reduction: null,
  registrant: null,
  gateway: null,
  notes: "",
  isAccepted: true,
  isConfirmed: true,
  invoicing: "sent",
};
const read = (written: Partial<Written>) => soFar({ ...nothing, ...written }, products);

describe("What an order comes to while it is written", () => {
  it("is nothing as long as nothing is chosen", () => {
    assert.deepStrictEqual(read({}), { cart: null, openItems: [], openNames: [], isReductionOpen: false });
  });

  it("is known for what is filled in, and says of the rest what it lacks", () => {
    const { cart, openItems } = read({ products: [usual(machine), usual(hosting), usual(unpriced)] });
    assert.deepStrictEqual(Array.map(cart?.products ?? [], Struct.get("productId")), [machine.id]);
    assert.deepStrictEqual(
      Array.map(openItems, ({ item, lacks }) => [item.productId, lacks]),
      [
        [hosting.id, "domain"],
        [unpriced.id, "rest"],
      ],
    );
    const whole = read({ products: [{ ...usual(hosting), domain: "ada.example" }] });
    assert.lengthOf(whole.openItems, 0);
    assert.strictEqual(whole.cart?.products[0]?.domain, "ada.example");
  });

  it("has a domain once, though it was entered twice, and none that is not a name yet", () => {
    const { cart, openNames } = read({ domains: [named("ada.example"), named("ada.example"), named("ada")] });
    assert.deepStrictEqual(Array.map(cart?.domains ?? [], Struct.get("name")), ["ada.example"]);
    assert.deepStrictEqual(openNames, ["ada"]);
  });

  it("is without a discount until that is filled in", () => {
    const { cart, isReductionOpen } = read({ products: [usual(machine)], reduction: { _tag: "Code", code: "" } });
    assert.isTrue(isReductionOpen);
    assert.isNull(cart?.reduction);
  });

  it("begins in the first cycle that has a price, and asks for one if there is none", () => {
    const offered = product("4", { offers: [{ cycle: "quarterly", price: money(300), setup: money(0) }] });
    assert.deepInclude(usual(offered), { cycle: "quarterly", fees: null });
    assert.isNotNull(usual(unpriced).fees);
    assert.isNull(usual(machine).fees);
  });
});
