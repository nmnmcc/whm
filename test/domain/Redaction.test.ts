import { assert, describe, it } from "@effect/vitest";
import { Array, Schema, String } from "effect";

import { block, placesOf, redacted, Redaction, wordsIn } from "#domain/Redaction";

const isTaken = (...words: ReadonlyArray<string>) => Schema.is(Redaction)({ words });

describe("Words to black out", () => {
  it("are taken line by line from what was selected, without what is black already", () => {
    assert.deepStrictEqual(wordsIn(`  first line \n\n second\r\n${block} and first line\nsecond`), [
      "first line",
      "second",
      "and first line",
    ]);
    assert.deepStrictEqual(wordsIn(` \n${block}`), []);
  });

  it("vanish wherever they stand, and nothing else does", () => {
    assert.strictEqual(redacted("sesame, open sesame!", ["sesame"]), `${block}, open ${block}!`);
    assert.strictEqual(redacted("Nothing here", ["sesame"]), "Nothing here");
    // What means something in a pattern is only a letter here.
    assert.strictEqual(redacted("a.c abc a$&c", ["a.c", "a$&c"]), `${block} abc ${block}`);
  });

  it("leave nothing over where two of them overlap or touch", () => {
    assert.strictEqual(redacted("my secret word is out", ["my secret", "secret word"]), `${block} is out`);
    assert.strictEqual(redacted("ananas", ["ana"]), `${block}s`);
    assert.strictEqual(redacted("ab", ["a", "b"]), block);
    assert.lengthOf(placesOf("one two one", ["one"]), 2);
  });

  it("do not tell how long they were", () => {
    const lengths = Array.map(["x", "a much longer secret"], (word) => String.length(redacted(word, [word])));
    assert.deepStrictEqual(lengths, [block.length, block.length]);
  });

  it("are only taken as they stand in a text", () => {
    assert.isTrue(isTaken("two words"));
    // Without a word it would do nothing, and with a blank it would take what is between all words.
    assert.isFalse(isTaken());
    assert.isFalse(isTaken(" "));
    assert.isFalse(isTaken("word "));
    assert.isFalse(isTaken("first\nsecond"));
    assert.isFalse(isTaken("same", "same"));
  });
});
