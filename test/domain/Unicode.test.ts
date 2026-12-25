import { assert, describe, it } from "@effect/vitest";
import { Array, String } from "effect";

import { normalized } from "#domain/Unicode";

const forms = ["NFC", "NFD", "NFKC", "NFKD"] as const;

describe("Unicode", () => {
  it("writes what people type as Unicode does", () => {
    const texts = ["Zoe\u0308 Ångström", "ｶﾞｷﾞ ﾊﾟ", "ﬁ ① Ｗｉｄｅ", "각 한글", "הַלְלוּיָהּ", "ที่นี่ น้ำ", "e\u0323\u0301\u0302"];
    for (const form of forms) {
      assert.deepStrictEqual(
        Array.map(texts, normalized(form)),
        // oxlint-disable-next-line eslint/no-restricted-properties -- This is what it is compared with.
        Array.map(texts, String.normalize(form)),
      );
    }
  });

  it("takes no longer for a letter with marks without end", () => {
    // The second pair has a mark that is a letter until it is written in another form.
    const texts = Array.map(["\u0301\u0323", "\u0301\uFF9E"], (pair) => `a${String.repeat(50_000)(pair)}`);
    const times = Array.flatMap(forms, (form) =>
      Array.map(texts, (text) => {
        const before = performance.now();
        normalized(form)(text);
        return performance.now() - before;
      }),
    );
    assert.deepStrictEqual(
      Array.filter(times, (time) => time > 1000),
      [],
    );
  });
});
