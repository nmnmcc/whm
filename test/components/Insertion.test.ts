import { assert, describe, it } from "@effect/vitest";
import { String } from "effect";

import { around, asCode, before, inserted, quoted } from "#components/Insertion";

/** A text in which brackets stand around what is selected. */
const selected = ({ end, start, text }: { readonly text: string; readonly start: number; readonly end: number }) =>
  `${String.slice(0, start)(text)}[${String.slice(start, end)(text)}]${String.slice(end)(text)}`;

describe("Insertion", () => {
  it("puts a text where the cursor is, and what comes after it behind", () => {
    assert.strictEqual(
      selected(inserted("Dear Lena, bye", "thank you. ", { start: 11, end: 11 })),
      "Dear Lena, thank you. []bye",
    );
  });

  it("replaces what is selected", () => {
    assert.strictEqual(selected(inserted("one two three", "2", { start: 4, end: 7 })), "one 2[] three");
  });

  it("begins a paragraph below what is there if nobody has been in the field", () => {
    assert.strictEqual(selected(inserted("Draft", "Text", null)), "Draft\n\nText[]");
    assert.strictEqual(selected(inserted("", "Text", null)), "Text[]");
  });

  it("stays within the text when that is shorter by now", () => {
    assert.strictEqual(selected(inserted("ab", "c", { start: 9, end: 9 })), "abc[]");
  });

  it("sets marks around what is selected, or where the cursor is", () => {
    assert.strictEqual(selected(around("**")("not now", { start: 4, end: 7 })), "not **[now]**");
    assert.strictEqual(selected(around("[", "](https://)")("", null)), "[[]](https://)");
  });

  it("gives lines of code a block of their own", () => {
    assert.strictEqual(selected(asCode("run ls", { start: 4, end: 6 })), "run `[ls]`");
    assert.strictEqual(selected(asCode("a\nb", { start: 0, end: 3 })), "```\n[a\nb]\n```");
  });

  it("begins every line that is selected with a mark, in a paragraph of its own", () => {
    assert.strictEqual(
      selected(before("- ")("Try:\none\ntwo\nthen", { start: 5, end: 12 })),
      "Try:\n\n- one\n- two[]\nthen",
    );
    assert.strictEqual(selected(before("> ")("", null)), "> []");
  });

  it("quotes what somebody has said", () => {
    assert.strictEqual(quoted("Hello\n\nIt fails.\n"), "> Hello\n>\n> It fails.\n\n");
  });
});
