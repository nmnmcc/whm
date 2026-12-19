import { assert, describe, it } from "@effect/vitest";

import { inserted } from "../../src/staff/pages/support/Insertion.ts";

describe("Insertion", () => {
  it("puts a text where the cursor is, and what comes after it behind", () => {
    assert.deepStrictEqual(inserted("Dear Lena, bye", "thank you. ", { start: 11, end: 11 }), {
      text: "Dear Lena, thank you. bye",
      end: 22,
    });
  });

  it("replaces what is selected", () => {
    assert.deepStrictEqual(inserted("one two three", "2", { start: 4, end: 7 }), { text: "one 2 three", end: 5 });
  });

  it("begins a paragraph below what is there if nobody has been in the field", () => {
    assert.deepStrictEqual(inserted("Draft", "Text", null), { text: "Draft\n\nText", end: 11 });
    assert.deepStrictEqual(inserted("", "Text", null), { text: "Text", end: 4 });
  });

  it("stays within the text when that is shorter by now", () => {
    assert.deepStrictEqual(inserted("ab", "c", { start: 9, end: 9 }), { text: "abc", end: 3 });
  });
});
