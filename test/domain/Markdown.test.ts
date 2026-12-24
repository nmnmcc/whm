import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { linksOf } from "#domain/Markdown";

describe("The links of a text", () => {
  it("are found wherever they stand, and each of them once", () => {
    const text = Array.join(
      [
        "# [Mail](https://example.com/mail)",
        "See https://example.com/dns, or **[there](https://example.com/dns)**.",
        "- one\n- [two](https://example.com/two)",
        "> [three](https://example.com/three)",
        "`https://example.com/code`",
      ],
      "\n\n",
    );
    assert.deepStrictEqual(linksOf(text), [
      "https://example.com/mail",
      "https://example.com/dns",
      "https://example.com/two",
      "https://example.com/three",
    ]);
  });
});
