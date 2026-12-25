/** People write numbers and banks write names in their own ways, and what they mean is found all the same. */
import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { isCalled, markOf, names } from "#server/bank/Recognising";

describe("The number of an invoice", () => {
  it("is found however its parts are separated, in capitals or not", () => {
    const written = ["INV-2036", "inv 2036", "Invoice INV2036, thank you", "RE.INV - 20 36", "INV-2035/INV-2036"];
    assert.deepStrictEqual(
      Array.filter(written, (text) => !names(text, "INV-2036")),
      [],
    );
    assert.isTrue(names("Rechnung2036", "2036"));
    assert.isTrue(names("账单2026-0036已付", "2026-0036"));
  });

  it("is not in a longer one", () => {
    const others = ["INV-20361", "INV-203", "12036", "2036", "XINV-2036", ""];
    assert.deepStrictEqual(
      Array.filter(others, (text) => names(text, "INV-2036")),
      [],
    );
    assert.isFalse(names("12036", "2036"));
    assert.isFalse(names("Thank you", ""));
  });
});

describe("Whoever paid", () => {
  it("is known by a name in capitals, without its marks, or with the last part first", () => {
    assert.isTrue(isCalled("MUELLER, JUERGEN", ["Jürgen Müller"]));
    assert.isTrue(isCalled("Muller Jurgen", ["Jürgen Müller"]));
    assert.isTrue(isCalled("LUKASZ GROSS", ["Łukasz Groß"]));
    assert.isTrue(isCalled("KANZLEI AYDIN", ["Selin Aydın", "Kanzlei Aydın"]));
    assert.isTrue(isCalled("山田花子", ["山田 花子", "山田花子"]));
  });

  it("is nobody with another name, and nobody if the bank does not say it", () => {
    assert.isFalse(isCalled("J Müller", ["Jürgen Müller"]));
    assert.isFalse(isCalled("", ["", "Jürgen Müller"]));
    assert.isFalse(isCalled("---", [""]));
  });

  it("is kept by their account, or by their name where the bank tells only that", () => {
    assert.strictEqual(markOf({ party: "Ada Lovelace", partyAccount: "GB33" }), "GB33");
    assert.strictEqual(markOf({ party: "LOVELACE, ADA", partyAccount: "" }), "ada lovelace");
    assert.strictEqual(markOf({ party: "", partyAccount: "" }), "");
  });
});
