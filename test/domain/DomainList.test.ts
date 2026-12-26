import { assert, describe, it } from "@effect/vitest";

import { namesIn, withoutNames } from "#domain/DomainList";
import { Extension } from "#domain/Text";

const com = Extension.make(".com");

describe("A list of domains", () => {
  it("has a name in each line, which gets an extension if it has none", () => {
    assert.deepStrictEqual<unknown>(
      namesIn(" weber \r\nweber.de\n\nhttps://www.weber-berlin.de/contact\nTokyo Ramen Shop\nbücher", com),
      {
        names: ["weber.com", "weber.de", "weber-berlin.de", "tokyoramenshop.com", "xn--bcher-kva.com"],
        others: [],
      },
    );
  });

  it("can come from a table", () => {
    assert.deepStrictEqual<unknown>(namesIn("ada.com, ada.org;grace\tlinus.net", com).names, [
      "ada.com",
      "ada.org",
      "grace.com",
      "linus.net",
    ]);
  });

  it("has each name once, and tells what is none", () => {
    assert.deepStrictEqual<unknown>(namesIn("ada\nADA.com\n!?\n---", com), {
      names: ["ada.com"],
      others: ["!?", "---"],
    });
  });

  it("goes on without some of its names as it was written", () => {
    const { names } = namesIn("ada", com);
    assert.strictEqual(withoutNames("Grace\nAda\nada.com\nada.org", com, names), "Grace\nada.org");
  });
});
