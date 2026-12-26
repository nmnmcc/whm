import { assert, describe, it } from "@effect/vitest";
import { Effect, pipe, String } from "effect";

import { PictureRoute } from "#components/Pictures";
import { beginningOf, escaped } from "#domain/Markdown";
import type { ReplyAuthor } from "#domain/Vocabulary";
import { Passage, passageOf } from "#server/mail/Passage";
import { Site } from "#server/Site";

/** What somebody has written, as a page or a mail shows it. */
const drawn = (message: string, author: ReplyAuthor = "staff") =>
  Effect.map(passageOf({ author, message, notation: "markdown" }), (passage) => {
    assert.instanceOf(passage, Passage);
    return pipe(passage.html, String.replace(/^<div class="prose">/, ""), String.replace(/<\/div>$/, ""));
  }).pipe(
    Effect.provideService(Site, { url: new URL("https://host.example/my/"), source: new URL("https://a.example") }),
  );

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

  it.effect("draws a table and boxes as every page does", () =>
    Effect.gen(function* () {
      const table = yield* drawn("| Who | When |\n| --- | --: |\n| **Ada** | 9 |");
      // In a narrow window the first cell names its row, and each other one is called as its column.
      assert.match(table, /<th[^>]*scope="row"[^>]*data-name="Who"[^>]*><strong>Ada<\/strong><\/th>/);
      assert.match(table, /<td[^>]*class="cell-beside"[^>]*data-name="When"[^>]*>9<\/td>/);
      const boxes = yield* drawn("- [x] Order **disks**\n- [ ] Call");
      assert.match(boxes, /^<ul>(?:<li class="with-box">.*?<\/li>){2}<\/ul>$/);
      assert.match(boxes, /<input[^>]*aria-label="Order disks"[^>]*>/);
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

  it.effect("shows no picture in a mail, but a link to it if the operator has put it there", () =>
    Effect.gen(function* () {
      const id = "0199aaaa-bbbb-7ccc-8ddd-eeeeeeeeeeee";
      const at = `https://host.example/my/api/pictures/${id}`;
      const text = `![The panel](pictures/${id}) ![other](https://b.example/x.png) ![odd](pictures/../x)`;
      const other = '<a href="https://b.example/x.png">other</a> <span>odd (pictures/../x)</span>';
      PictureRoute.setBase("/my/");
      assert.strictEqual(yield* drawn(text), p(`<a href="${at}">The panel</a> ${other}`));
      PictureRoute.setBase("");
      assert.notMatch(yield* drawn(text, "customer"), /href|<img/);
    }),
  );

  it.effect("shows what means something in an article alone as it was typed, with all that is in it", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* drawn("::MailSettings"), `<div>${p("::MailSettings")}</div>`);
      assert.strictEqual(
        yield* drawn(":::MailSettings\nin it\n:::", "guest"),
        `<div>${p("::MailSettings")}${p("in it")}</div>`,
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
          p(pipe(name, String.replaceAll("<", "&lt;"), String.replaceAll(">", "&gt;"))),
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
