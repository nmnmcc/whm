/** In a list beside what is open of it, somebody goes on to the next one, also when the one that was open has left it. */
import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { nextAfter, turnedBy } from "#components/Panes";

const entries = [{ id: "a" }, { id: "b" }, { id: "c" }];
const nobody = Option.none();

describe("A list beside what is open of it", () => {
  it("leads to the next one and back, and stops at its ends", () => {
    assert.deepStrictEqual(turnedBy(entries, "a", 1), Option.some({ id: "b" }));
    assert.deepStrictEqual(turnedBy(entries, "c", -1), Option.some({ id: "b" }));
    assert.deepStrictEqual(turnedBy(entries, "c", 1), nobody);
    assert.deepStrictEqual(turnedBy(entries, "a", -1), nobody);
  });

  it("begins at the top once the one that was open is not in it any more", () => {
    assert.deepStrictEqual(turnedBy(entries, "gone", 1), Option.some({ id: "a" }));
    assert.deepStrictEqual(turnedBy([], "gone", 1), nobody);
  });

  it("knows with which one to go on: the one after it, or before the last one", () => {
    assert.deepStrictEqual(nextAfter(entries, "a"), Option.some({ id: "b" }));
    assert.deepStrictEqual(nextAfter(entries, "c"), Option.some({ id: "b" }));
    assert.deepStrictEqual(nextAfter([{ id: "a" }], "a"), nobody);
    assert.deepStrictEqual(nextAfter(entries, undefined), nobody);
  });
});
