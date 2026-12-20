import { assert, describe, it } from "@effect/vitest";
import { Effect, pipe, String } from "effect";

import { beginningOf, escaped } from "#domain/Markdown";
import type { ReplyAuthor } from "#domain/Vocabulary";
import { Passage, passageOf } from "#server/mail/Passage";

/** What somebody has written, as a page or a mail shows it. */
const drawn = (message: string, author: ReplyAuthor = "staff") =>
  Effect.map(passageOf({ author, message, notation: "markdown" }), (passage) => {
    assert.instanceOf(passage, Passage);
    return pipe(passage.html, String.replace(/^<div class="prose">/, ""), String.replace(/<\/div>$/, ""));
  });

const p = (inner: string) => `<p class="written">${inner}</p>`;

describe("Prose", () => {
  it.effect("shows what the marks mean, and keeps the lines as they are", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* drawn("Use **port 465**\nand `TLS`.\n\n- one\n- two"),
        p("Use <strong>port 465</strong><span><br>and </span><code>TLS</code>.") +
          `<ul><li>${p("one")}</li><li>${p("two")}</li></ul>`,
      );
    }),
  );

  it.effect("never makes markup of a text", () =>
    Effect.gen(function* () {
      const texts = [
        "<script>alert(1)</script>",
        "<b onclick=x>hi</b>",
        "[x](javascript:alert(1))",
        "[x](data:text/html;base64,AAAA)",
        "![x](vbscript:x)",
        ":Island[x]{a=b}",
        "`</code><script>`",
        "```\n</pre><script>\n```",
      ];
      const all = yield* Effect.forEach(["staff", "guest"] as const, (author) =>
        Effect.forEach(texts, (text) => drawn(text, author)),
      );
      for (const html of all.flat()) assert.notMatch(html, /<script|<b |<img|<iframe|href/);
    }),
  );

  it.effect("has links only in what the operator says, and only to whole addresses", () =>
    Effect.gen(function* () {
      const text = "[Help](https://a.example/help) and https://b.example, not [here](/admin)";
      assert.strictEqual(
        yield* drawn(text),
        p(
          '<a href="https://a.example/help">Help</a> and <a href="https://b.example">https://b.example</a>, not <span>here (/admin)</span>',
        ),
      );
      assert.strictEqual(
        yield* drawn(text, "customer"),
        p(
          "<span>Help (https://a.example/help)</span> and <span>https://b.example</span>, not <span>here (/admin)</span>",
        ),
      );
    }),
  );

  it.effect("puts in a text of somebody else such that it means nothing", () =>
    Effect.gen(function* () {
      const names = [
        "*Ada* _Lovelace_ [x](https://evil.example)",
        "https://evil.example",
        "www.evil.example",
        "mallory@evil.example",
        "# Title",
        "- item",
        "1. one",
        "<https://evil.example>",
        "a | b",
        "```",
      ];
      for (const name of names)
        assert.strictEqual(
          yield* drawn(escaped(name)),
          p(pipe(name, String.replace("<", "&lt;"), String.replace(">", "&gt;"))),
        );
    }),
  );

  it("shows the beginning of a text without its marks", () => {
    assert.strictEqual(
      beginningOf("# Mail\n\n> Use **it**:\n\n```\na\nb\n```\n\n| x | y |\n|---|---|\n| 1 | 2 |", 99),
      "Mail Use it: a b x y 1 2",
    );
    assert.strictEqual(beginningOf("one two three", 8), "one two…");
  });
});
