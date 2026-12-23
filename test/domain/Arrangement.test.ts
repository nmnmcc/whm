import { assert, describe, it } from "@effect/vitest";
import { Array, Schema, Struct } from "effect";

import { Arrangement, completed, looking, moved, Part, visibleWith } from "#domain/Arrangement";

const names = (all: Arrangement) => Array.map(all, Struct.get("part"));
const open = (...parts: ReadonlyArray<Part>): Arrangement => Array.map(parts, (part) => ({ part, look: "open" }));

describe("An arrangement of the first page", () => {
  it("has each part once, as the first has it that names it", () => {
    const own: Arrangement = [{ part: "board", look: "folded" }];
    const role: Arrangement = [
      { part: "board", look: "hidden" },
      { part: "servers", look: "hidden" },
    ];
    const all = completed(own, role);
    assert.deepStrictEqual(all.slice(0, 3), [
      { part: "board", look: "folded" },
      { part: "servers", look: "hidden" },
      { part: "waiting", look: "open" },
    ]);
    assert.sameMembers(names(all), [...Part.literals]);
    assert.isTrue(Schema.is(Arrangement)(all));
    assert.isFalse(Schema.is(Arrangement)([...own, ...role]));
  });

  it("moves a part by one place among those that are shown", () => {
    const all = looking(open("waiting", "you", "board", "running"), "you", "hidden");
    assert.deepStrictEqual(names(moved(all, "board", "earlier")), ["board", "you", "waiting", "running"]);
    assert.deepStrictEqual(names(moved(all, "waiting", "later")), ["board", "you", "waiting", "running"]);
    assert.deepStrictEqual(moved(all, "waiting", "earlier"), all);
    assert.deepStrictEqual(moved(all, "running", "later"), all);
    // What is not shown has no place among them.
    assert.deepStrictEqual(moved(all, "you", "later"), all);
  });

  it("has only what somebody may see", () => {
    const all = open("waiting", "income", "servers");
    assert.deepStrictEqual(names(visibleWith(["reports.income"], all)), ["waiting", "income"]);
    assert.deepStrictEqual(names(visibleWith(["all"], all)), ["waiting", "income", "servers"]);
  });
});
