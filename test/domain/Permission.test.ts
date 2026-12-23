import { assert, describe, it } from "@effect/vitest";

import { turned } from "#domain/Permission";

describe("Permissions", () => {
  it("bring what they include, and take what goes further along", () => {
    assert.deepStrictEqual(turned([], ["billing.disputes.answer"], true), [
      "billing",
      "billing.disputes",
      "billing.disputes.answer",
    ]);
    assert.deepStrictEqual(
      turned(["billing", "billing.disputes", "billing.disputes.answer"], ["billing.disputes"], false),
      ["billing"],
    );
    assert.deepStrictEqual(turned(["customers", "customers.change", "logs"], ["customers"], false), ["logs"]);
    // What was there without what it includes gets that at the next chance.
    assert.deepStrictEqual(turned(["orders.change"], ["orders.delete"], true), [
      "orders",
      "orders.change",
      "orders.delete",
    ]);
  });
});
