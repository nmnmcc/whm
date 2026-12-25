import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { merged, passagesOf } from "#domain/Passages";

const ours = "Hello\n\nPlease pay soon.\n\nBye";
const theirs = "Hello\n\nThe invoice is due on Friday.\nPlease pay soon.\n\nSee you";

describe("Two texts", () => {
  it("are compared line by line, with what is the same between what is not", () => {
    assert.deepStrictEqual(passagesOf(ours, theirs), [
      { isSame: true, ours: ["Hello", ""], theirs: ["Hello", ""] },
      { isSame: false, ours: [], theirs: ["The invoice is due on Friday."] },
      { isSame: true, ours: ["Please pay soon.", ""], theirs: ["Please pay soon.", ""] },
      { isSame: false, ours: ["Bye"], theirs: ["See you"] },
    ]);
    assert.deepStrictEqual(passagesOf(ours, ours), [
      {
        isSame: true,
        ours: ["Hello", "", "Please pay soon.", "", "Bye"],
        theirs: ["Hello", "", "Please pay soon.", "", "Bye"],
      },
    ]);
  });

  it("become one that has some passages from the other", () => {
    const passages = passagesOf(ours, theirs);
    assert.strictEqual(merged(passages, []), ours);
    assert.strictEqual(merged(passages, [1]), "Hello\n\nThe invoice is due on Friday.\nPlease pay soon.\n\nBye");
    assert.strictEqual(
      merged(
        passages,
        Array.makeBy(passages.length, (place) => place),
      ),
      theirs,
    );
  });
});
