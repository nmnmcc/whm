import { assert, describe, it } from "@effect/vitest";

import * as Links from "#domain/Links";

describe("Links", () => {
  it("finds the addresses in a text, without the signs of the sentence around them", () => {
    assert.deepStrictEqual(
      Links.addressesIn("See https://a.example/b?c=d, or (http://e.example/f). Not javascript:g"),
      ["https://a.example/b?c=d", "http://e.example/f"],
    );
  });
});
