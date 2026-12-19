import { assert, describe, it } from "@effect/vitest";

import * as Links from "#domain/Links";

describe("Links", () => {
  it("finds the addresses in a text, without the signs of the sentence around them", () => {
    assert.deepStrictEqual(Links.split("See https://a.example/b?c=d, or (http://e.example/f). Not javascript:g"), [
      "See ",
      "https://a.example/b?c=d",
      ", or (",
      "http://e.example/f",
      "). Not javascript:g",
    ]);
  });

  it("begins with a part that is no address, even if there is nothing before the first one", () => {
    assert.deepStrictEqual(Links.split("https://a.example"), ["", "https://a.example", ""]);
    assert.deepStrictEqual(Links.split("<b>none</b>"), ["<b>none</b>"]);
  });
});
