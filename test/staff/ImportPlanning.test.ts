/** The plan of an import in its form: it stays what it says, and has a place for what nobody knows. */
import { assert, describe, it } from "@effect/vitest";
import { Result, Schema } from "effect";

import { ImportPlan } from "#domain/Imports";
import { freeFor, PlanInput, type PlanValues, withUnknown } from "#staff/pages/setup/ImportPlanning";

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a plan.
const planOf = Schema.decodeSync(ImportPlan);

const plan = planOf({
  source: "old-system",
  days: "dmy",
  decimal: ",",
  timeZone: "Europe/Berlin",
  columns: { customers: { taxId: "VAT number" } },
  values: { services: { product: { "Basic 5 GB": "Starter", constructor: "Business" } } },
});

const held: PlanValues = {
  source: "old-system",
  days: "dmy",
  decimal: ",",
  timeZone: "Europe/Berlin",
  columns: [{ file: "customers", there: "VAT number", here: "taxId" }],
  values: [
    { file: "services", column: "product", there: "Basic 5 GB", here: "Starter" },
    { file: "services", column: "product", there: "constructor", here: "Business" },
  ],
};

describe("The plan of an import", () => {
  it("is in its form what it is in its file", () => {
    assert.deepStrictEqual(Schema.encodeResult(PlanInput)(plan), Result.succeed(held));
    assert.deepStrictEqual(Schema.decodeResult(PlanInput)(held), Result.succeed(plan));
  });

  it("has a place for what a trial has found, and says nothing of it until somebody does", () => {
    const next = withUnknown(held, {
      ignored: [
        { file: "customers", column: "Kind" },
        { file: "customers", column: "VAT number" },
      ],
      unassigned: [
        { file: "services", column: "product", value: "Basic 5 GB" },
        { file: "services", column: "product", value: "Gold" },
        { file: "services", column: "cycle", value: "Monthly" },
      ],
    });
    assert.deepStrictEqual(next.columns, [...held.columns, { file: "customers", there: "Kind", here: null }]);
    assert.deepStrictEqual(next.values, [
      ...held.values,
      { file: "services", column: "product", there: "Gold", here: null },
      // It is one of the words, but for its capital.
      { file: "services", column: "cycle", there: "Monthly", here: "monthly" },
    ]);
    const { columns, values } = Result.getOrThrow(Schema.decodeResult(PlanInput)(next));
    assert.deepStrictEqual(columns, plan.columns);
    assert.deepStrictEqual(values["services"], { ...plan.values["services"], cycle: { Monthly: "monthly" } });
  });

  it("gives a name to one column of a file only", () => {
    const all = ["taxId", "notes"];
    assert.deepStrictEqual(freeFor(held, { file: "customers", there: "Kind" }, all), ["notes"]);
    assert.deepStrictEqual(freeFor(held, { file: "customers", there: "VAT number" }, all), all);
    assert.deepStrictEqual(freeFor(held, { file: "contacts", there: "Kind" }, all), all);
  });
});
