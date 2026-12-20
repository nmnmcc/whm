import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { Amount } from "#domain/Amount";
import { type LateTerm, stageAfter, usualPeriods } from "#domain/Extensions";

const stage = (terms: ReadonlyArray<LateTerm>, days: number) =>
  Option.getOrNull(Option.map(stageAfter(terms, days), (term) => term.stage));

describe("The periods after the expiry of a domain", () => {
  const late: ReadonlyArray<LateTerm> = [
    { stage: "grace", days: 30, fee: Amount.make(0) },
    { stage: "redemption", days: 5, fee: Amount.make(8000) },
  ];

  it("follow each other, each up to and with its last day", () => {
    assert.strictEqual(stage(late, 1), "grace");
    assert.strictEqual(stage(late, 30), "grace");
    assert.strictEqual(stage(late, 31), "redemption");
    assert.strictEqual(stage(late, 35), "redemption");
    assert.isNull(stage(late, 36));
    assert.isNull(stage([], 1));
  });

  it("are those of the country, and otherwise those of generic extensions", () => {
    assert.deepStrictEqual(usualPeriods(".com"), { graceDays: 30, redemptionDays: 30 });
    assert.deepStrictEqual(usualPeriods(".de"), { graceDays: 0, redemptionDays: 30 });
    assert.deepStrictEqual(usualPeriods(".co.uk"), {
      graceDays: 90,
      redemptionDays: 0,
      renewDaysBefore: 180,
    });
  });
});
