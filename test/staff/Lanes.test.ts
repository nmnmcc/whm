import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { laned } from "../../src/staff/pages/planning/Lanes.ts";

/** Which lane each stretch has, of how many, by its name. */
const lanesOf = (...all: ReadonlyArray<readonly [name: string, from: number, until: number]>) =>
  Array.map(
    laned(Array.map(all, ([name, from, until]) => ({ name, from, until }))),
    ({ lane, lanes, name }) => `${name} ${lane + 1}/${lanes}`,
  );

describe("The lanes of a day", () => {
  it("are one for what follows each other", () => {
    assert.deepStrictEqual(lanesOf(["later", 60, 120], ["first", 0, 60]), ["first 1/1", "later 1/1"]);
  });

  it("are as many as there is at once, and a free one is used again", () => {
    assert.deepStrictEqual(lanesOf(["long", 0, 180], ["short", 30, 60], ["next", 60, 90], ["after", 180, 200]), [
      "long 1/2",
      "short 2/2",
      "next 2/2",
      "after 1/1",
    ]);
  });

  it("are the same for all that overlap one with the next", () => {
    assert.deepStrictEqual(lanesOf(["a", 0, 100], ["b", 50, 150], ["c", 120, 200], ["d", 130, 140]), [
      "a 1/3",
      "b 2/3",
      "c 1/3",
      "d 3/3",
    ]);
  });

  it("are none for nothing", () => {
    assert.isEmpty(lanesOf());
  });
});
