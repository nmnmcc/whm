import { assert, describe, it } from "@effect/vitest";
import { Array, BigDecimal } from "effect";

import { Amount } from "#domain/Amount";
import { endingWith, inCurrency, marginOf, Markup, mostUsed, type PriceRule, stepsOf } from "#domain/Costs";
import { overYears } from "#domain/Extensions";
import { OwnAmount } from "#domain/OwnAmount";
import { Rate } from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";

const quoted = (code: string, decimals: number, rate: number) => ({ code: CurrencyCode.make(code), decimals, rate });
const euro = quoted("EUR", 2, 1);
const dollar = quoted("USD", 2, 1.1);
const yen = quoted("JPY", 0, 160);
const dinar = quoted("KWD", 3, 0.33);

const cost = (amount: string) => ({ amount: BigDecimal.fromStringUnsafe(amount) });
const share = (rate: number) => Markup.cases.Share.make({ rate: Rate.make(rate) });

const rule = (rate: number): PriceRule => ({
  markup: share(rate),
  ending: null,
  years: 1,
  redemption: false,
  onlyRaises: false,
  isAutomatic: false,
});

describe("What a registrar asks for", () => {
  it("is never less in another currency", () => {
    assert.strictEqual(inCurrency(cost("8.88"), dollar, dollar), 888);
    assert.strictEqual(inCurrency(cost("8.8801"), dollar, dollar), 889);
    assert.strictEqual(inCurrency(cost("11"), dollar, euro), 1000);
    assert.strictEqual(inCurrency(cost("10"), dollar, euro), 910);
    assert.strictEqual(inCurrency(cost("1"), euro, yen), 160);
    assert.strictEqual(inCurrency(cost("1"), euro, dinar), 330);
  });

  it("becomes a price with a margin and an ending", () => {
    const priceIn = (to: typeof euro, amount: number, ending: number | null, markup: Markup) =>
      stepsOf(Amount.make(amount), { markup, ending }, { own: euro, to, contained: null }).price;
    assert.strictEqual(priceIn(euro, 1000, null, share(25_000)), 1250);
    assert.strictEqual(priceIn(euro, 1000, 95, share(250_000)), 3595);
    const fixed = Markup.cases.Fixed.make({ amount: OwnAmount.make(200) });
    assert.strictEqual(priceIn(dollar, 1000, 99, fixed), 1299);
    assert.strictEqual(priceIn(yen, 1600, 95, fixed), 1920);
    assert.strictEqual(priceIn(dinar, 1000, 95, share(0)), 1950);
  });

  it("is raised to the next price with the ending, and no further", () => {
    const raised = Array.map([0, 94, 95, 96, 195], (price) => endingWith(Amount.make(price), 95, 2));
    assert.deepStrictEqual<ReadonlyArray<number>>(raised, [95, 95, 95, 195, 195]);
    assert.strictEqual(endingWith(Amount.make(1201), 0, 2), 1300);
  });
});

describe("The prices for several years", () => {
  const first = { register: Amount.make(300), transfer: Amount.make(900), renew: Amount.make(1000) };

  it("are a registration and renewals for the other years", () => {
    assert.deepStrictEqual<unknown>(overYears(first, 3), [
      { years: 1, register: 300, transfer: 900, renew: 1000 },
      { years: 2, register: 1300, transfer: null, renew: 2000 },
      { years: 3, register: 2300, transfer: null, renew: 3000 },
    ]);
  });

  it("begin with the rule that most have", () => {
    assert.deepStrictEqual(mostUsed([rule(10_000), rule(30_000), rule(10_000)]), rule(10_000));
    assert.isFalse(mostUsed([]).isAutomatic);
  });

  it("leave what remains without taxes and costs", () => {
    const [price, asked] = [Amount.make(1200), Amount.make(700)];
    const vat = { name: { en: "VAT" }, rate: Rate.make(20_000), follows: false };
    const none = { name: {}, rate: Rate.make(0), follows: false };
    assert.strictEqual(marginOf(price, asked, null), 500);
    assert.strictEqual(marginOf(price, asked, { compound: false, tax1: vat, tax2: none }), 300);
  });

  it("are missing where a domain cannot be renewed", () => {
    assert.deepStrictEqual<unknown>(overYears({ ...first, renew: null }, 2), [
      { years: 1, register: 300, transfer: 900, renew: null },
      { years: 2, register: null, transfer: null, renew: null },
    ]);
  });
});
