import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { sharedOut } from "#domain/Payments";

/** What each invoice is still to be paid, and how much of the money somebody has named for it. */
const owed = (...shares: ReadonlyArray<readonly [balance: number, named?: number]>) =>
  Array.map(shares, ([balance, named]) => ({
    balance: Amount.make(balance),
    amount: named === undefined ? null : Positive.make(named),
  }));

interface Shared {
  readonly rest: number;
  readonly parts: ReadonlyArray<number>;
}

const share = (money: number, shares: ReturnType<typeof owed>): Shared => {
  const [rest, parts] = sharedOut(Amount.make(money), shares);
  return { rest, parts };
};

describe("Money for several invoices", () => {
  it("pays them one after the other, until it is used up", () => {
    assert.deepStrictEqual(share(2500, owed([1000], [2000], [500])), { rest: 0, parts: [1000, 1500, 0] });
    assert.deepStrictEqual(share(4000, owed([1000], [2000])), { rest: 1000, parts: [1000, 2000] });
    assert.deepStrictEqual(share(700, owed()), { rest: 700, parts: [] });
  });

  it("gives first what is named, wherever that stands", () => {
    assert.deepStrictEqual(share(2500, owed([1000], [2000, 1800], [500])), { rest: 0, parts: [700, 1800, 0] });
    assert.deepStrictEqual(share(2500, owed([1000, 100], [500])), { rest: 1900, parts: [100, 500] });
  });

  it("says how much is missing if more is named than there is", () => {
    assert.deepStrictEqual(share(1000, owed([1000], [2000, 1200])), { rest: -200, parts: [0, 1200] });
  });
});
