import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, pipe, Stream } from "effect";
import { Xml } from "effect/encoding";

import * as Content from "#server/Content";
import * as Feeds from "#server/Feeds";
import { inquiry, operation } from "#server/Operation";

import * as World from "../support/world.ts";

/** What a feed reader finds at a place of the feed. */
const read = (feed: string, ...path: ReadonlyArray<string>) =>
  pipe(
    Stream.make(feed),
    Stream.pipeThroughChannel(Xml.decodeString()),
    Stream.pipeThroughChannel(Xml.elements(["feed", ...path])),
    Stream.runCollect,
  );

const textOf = (element: Xml.Element): string =>
  Array.join(
    Array.map(element.children, (child) => (typeof child === "string" ? child : textOf(child))),
    "",
  );

layer(World.layer, { buildPerTest: true })("Feeds", (test) => {
  test.effect("tells feed readers what is new, in the language that there is", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      yield* World.setRules({ companyName: "Aoi & Söhne" });
      const id = yield* operation(
        Content.addAnnouncement({
          title: { en: "<b>Osaka</b> & more", de: "Osaka" },
          body: { en: "**New**\u{1} <script>alert(1)</script>" },
          published: true,
          publishedAt: now,
        }),
      );
      yield* operation(
        Content.addAnnouncement({ title: { en: "Draft" }, body: { en: "Text" }, published: false, publishedAt: now }),
      );
      const feed = yield* inquiry(Feeds.news("fr"));
      const entries = yield* read(feed, "entry");
      assert.lengthOf(entries, 1);
      assert.deepStrictEqual(
        Array.map([...(yield* read(feed, "title")), ...(yield* read(feed, "entry", "title"))], textOf),
        ["Aoi & Söhne : actualités", "<b>Osaka</b> & more"],
      );
      const [content] = yield* read(feed, "entry", "content");
      assert.isDefined(content);
      assert.deepStrictEqual(content.attributes, { type: "html", "xml:lang": "en" });
      assert.strictEqual(
        textOf(content),
        '<div class="prose"><p class="written"><strong>New</strong> &lt;script&gt;alert(1)&lt;/script&gt;</p></div>',
      );
      assert.include(feed, `/news/${id}"`);
      assert.include(feed, "/api/feeds/news?language=fr");
      assert.include(yield* inquiry(Feeds.news("de")), ">Osaka</title>");
    }),
  );
});
