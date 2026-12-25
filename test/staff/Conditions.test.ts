import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { TicketCondition } from "#domain/TicketConditions";
import { conditionOf, ConditionRow, rowOf } from "#staff/pages/support/Conditions";

const isNot = false;

/** What the page shows of a condition, and what it sends again if nobody changes that. */
const through = Effect.fnUntraced(function* (condition: TicketCondition) {
  const row = yield* Schema.encodeEffect(TicketCondition)(condition).pipe(
    Effect.map(rowOf),
    Effect.flatMap(Schema.decodeEffect(ConditionRow)),
  );
  assert.deepStrictEqual<TicketCondition>(conditionOf(row), condition);
  return row;
});

describe("The conditions of a rule", () => {
  it.effect("say a time in the largest unit that it fills, and mean the same minutes again", () =>
    Effect.gen(function* () {
      const said = yield* Effect.forEach(
        [
          { minutes: 45, inWorkTime: false },
          { minutes: 240, inWorkTime: false },
          { minutes: 2880, inWorkTime: false },
          { minutes: 90, inWorkTime: true },
          // A day has no length in the hours of the staff.
          { minutes: 1440, inWorkTime: true },
        ],
        (time) => through({ _tag: "Silence", isNot, ...time }),
      );
      assert.deepStrictEqual<unknown>(said, [
        { _tag: "Silence", isNot, amount: 45, unit: "minutes" },
        { _tag: "Silence", isNot, amount: 4, unit: "hours" },
        { _tag: "Silence", isNot, amount: 2, unit: "days" },
        { _tag: "Silence", isNot, amount: 90, unit: "workMinutes" },
        { _tag: "Silence", isNot, amount: 24, unit: "workHours" },
      ]);
    }),
  );

  it.effect("stay as they are if they are about anything else", () =>
    Effect.gen(function* () {
      const condition: TicketCondition = { _tag: "Words", isNot: true, words: ["auth code", "transfer"] };
      assert.deepStrictEqual<unknown>(yield* through(condition), condition);
    }),
  );
});
