import { assert, describe, test } from "@effect/vitest";

import { highest, isWithin, type Range, rangeFrom } from "#domain/Options";

const disk: Range = { minimum: 10, maximum: 95, step: 20 };

describe("A quantity", () => {
  test("goes in steps from its minimum to its maximum", () => {
    for (const quantity of [10, 30, 90]) assert.isTrue(isWithin(disk, quantity), `${quantity}`);
    for (const quantity of [0, 9, 20, 95, 110]) assert.isFalse(isWithin(disk, quantity), `${quantity}`);
    assert.strictEqual(highest(disk), 90);
    assert.isTrue(isWithin({ ...disk, maximum: null }, 1010));
    assert.isNull(highest({ ...disk, maximum: null }));
  });

  test("that can only grow begins with what is there", () => {
    assert.deepStrictEqual(rangeFrom({ ...disk, onlyMore: false }, 50), disk);
    assert.deepStrictEqual(rangeFrom({ ...disk, onlyMore: true }, 50), { ...disk, minimum: 50 });
    assert.deepStrictEqual(rangeFrom({ ...disk, onlyMore: true }, 0), disk);
    // Somebody has more than there can be by now, and keeps it.
    assert.deepStrictEqual(rangeFrom({ ...disk, onlyMore: true }, 200), { minimum: 200, maximum: 200, step: 20 });
  });
});
