import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, String } from "effect";

import { beginningOf, boxesOf, chaptersOf, linksOf, plainOf, read, ticked } from "#domain/Markdown";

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

describe("The boxes of a text", () => {
  const text = `1. [ ] 5 disks
   - [X] Ask for a price
   - No box

~~~
- [ ] Only code
~~~

> * [ ] The *data centre*
>
> + [ ] Both`;

  it("are found in lists, also in those within others", () => {
    assert.deepStrictEqual(boxesOf(text), [
      { title: "5 disks", isTicked: false },
      { title: "Ask for a price", isTicked: true },
      { title: "The data centre", isTicked: false },
      { title: "Both", isTicked: false },
    ]);
  });

  it("are ticked where they stand, and nothing else changes", () => {
    const next = Option.map(ticked(text, { box: 2, title: "The data centre", isTicked: true }), (all) =>
      ticked(all, { box: 1, title: "Ask for a price", isTicked: false }),
    );
    assert.deepStrictEqual(
      Option.flatten(next),
      Option.some(pipe(text, String.replace("[X] Ask", "[ ] Ask"), String.replace("[ ] The", "[x] The"))),
    );
  });

  it("are left alone if something else stands there by now", () => {
    assert.deepStrictEqual(ticked(text, { box: 0, title: "Both", isTicked: true }), Option.none());
    assert.deepStrictEqual(ticked(text, { box: 4, title: "Only code", isTicked: true }), Option.none());
  });
});

describe("A text for paper", () => {
  it("keeps its paragraphs, its lists and where its links lead", () => {
    const text = Array.join(
      [
        "**Two** ways, see [example.com](https://www.example.com) or https://example.com:",
        "- one\n- two",
        "3. three\n4. four",
        "> Is it\n> down?",
        "```\nping *\n```",
      ],
      "\n\n",
    );
    assert.strictEqual(
      plainOf(text),
      Array.join(
        [
          "Two ways, see example.com (https://www.example.com) or https://example.com:",
          "• one\n• two",
          "3. three\n4. four",
          "> Is it\n> down?",
          "ping *",
        ],
        "\n\n",
      ),
    );
  });
});

describe("The headings of a text", () => {
  it("have names for links, also in other scripts and if two are the same", () => {
    const found = chaptersOf(read("# Mail\n\nText\n\n## On *a* phone!\n\n## 手机\n\n# Mail"));
    assert.deepStrictEqual(
      Array.map(Array.fromIterable(found.values()), ({ id, level, text }) => [id, level, text]),
      [
        ["mail", 1, "Mail"],
        ["on-a-phone", 2, "On a phone!"],
        ["手机", 2, "手机"],
        ["mail-1", 1, "Mail"],
      ],
    );
  });
});

describe("The settings for mail in an article", () => {
  it("are not told where only the beginning of it is shown", () => {
    assert.strictEqual(beginningOf("Enter these:\n\n::MailSettings\n\nThen save.", 99), "Enter these: Then save.");
  });
});
