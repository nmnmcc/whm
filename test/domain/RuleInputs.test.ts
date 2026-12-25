import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";

import { inputOf } from "#domain/RuleInputs";
import { RuleName } from "#domain/SettingsVersions";
import { decodeSettings } from "#server/Operation";

describe("What changes a rule that stands alone", () => {
  it("follows from its schema", () => {
    assert.deepStrictEqual(inputOf("applyCredit"), Option.some({ _tag: "Flag" }));
    assert.deepStrictEqual(
      inputOf("networkReaders"),
      Option.some({ _tag: "Choice", choices: ["everyone", "customers", "nobody"] }),
    );
    assert.deepStrictEqual(inputOf("suspendAfter"), Option.some({ _tag: "Count", unit: "days", isOptional: true }));
    assert.deepStrictEqual(inputOf("minimumPayout"), Option.some({ _tag: "Count", unit: "money", isOptional: false }));
    assert.deepStrictEqual(inputOf("passwordLength"), Option.some({ _tag: "Count", unit: "named", isOptional: false }));
    // These take a form of their own.
    for (const rule of ["companyName", "lateFee", "pageHeader", "untaxedCategory", "taskLimits"] as const) {
      assert.isTrue(Option.isNone(inputOf(rule)), rule);
    }
  });

  it.effect("is there for every number but an hour of the day, which is chosen from a list", () =>
    Effect.gen(function* () {
      const settings = yield* decodeSettings([]);
      assert.deepStrictEqual(
        Array.filter(RuleName.literals, (rule) => typeof settings[rule] === "number" && Option.isNone(inputOf(rule))),
        ["dailyHour"],
      );
    }),
  );
});
