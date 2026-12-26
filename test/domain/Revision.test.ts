import { assert, describe, it } from "@effect/vitest";
import { Array, Schema } from "effect";

import { changesIn } from "#domain/Revision";

const said = (before: string, after: string) =>
  Array.map(changesIn(before, after), ({ _tag, line }) => `${{ Kept: " ", Removed: "-", Added: "+" }[_tag]}${line}`);

const lines = (sign: string) =>
  Array.join(
    Array.makeBy(3000, (at) => `${sign}${at}`),
    "\n",
  );

const Text = Schema.Array(Schema.Literals(["", "a", "b", "c"]));

describe("What has changed in a text", () => {
  it("is told line by line, with as little as there is", () => {
    assert.deepStrictEqual(said("a\nb\nc\nd", "a\nc\nx\nd"), [" a", "-b", " c", "+x", " d"]);
    assert.deepStrictEqual(said("", "a"), ["-", "+a"]);
    assert.deepStrictEqual(said("a", "a"), [" a"]);
    assert.deepStrictEqual(said("a\nb", "b\na"), ["-a", " b", "+a"]);
  });

  it.prop("leads from the one text to the other", [Text, Text], ([one, other]) => {
    const [before, after] = [Array.join(one, "\n"), Array.join(other, "\n")];
    const changes = changesIn(before, after);
    const without = (left: string) =>
      Array.join(
        Array.flatMap(changes, ({ _tag, line }) => (_tag === left ? [] : [line])),
        "\n",
      );
    assert.strictEqual(without("Added"), before);
    assert.strictEqual(without("Removed"), after);
  });

  it("gives up on texts that have too much in them to compare", () => {
    assert.lengthOf(changesIn(lines("a"), lines("b")), 6000);
  });
});
