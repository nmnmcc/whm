/** What the operator says in place of the texts of wsctl, in several languages beside each other. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import type { TextSearch, TextView } from "#domain/OwnWords";
import { inquiry, operation } from "#server/Operation";
import * as OwnWords from "#server/OwnWords";

import * as World from "../support/world.ts";

const id = "pages.titles.ProductGroup";
const languages = ["en", "de"] as const;

const found = (search: Partial<typeof TextSearch.Type> = {}) => inquiry(OwnWords.list({ languages, ...search }));
const idsIn = (view: TextView) => Effect.map(found({ view }), ({ texts }) => Array.map(texts, (text) => text.id));

layer(World.layer, { buildPerTest: true })("Texts of the pages", (test) => {
  test.effect("are written in some languages at once, and say in which one they are missing", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual((yield* found()).texts, []);
      yield* operation(OwnWords.save({ id, words: { en: "Our offers" } }));
      assert.deepStrictEqual(yield* idsIn("own"), [id]);
      assert.deepStrictEqual(yield* idsIn("missing"), [id]);
      yield* operation(OwnWords.save({ id, words: { de: "Unsere Angebote" } }));
      assert.deepStrictEqual(yield* idsIn("missing"), []);
      const { counts, texts } = yield* found();
      World.isWith(counts, { own: 1, missing: 0, outdated: 0, wrong: 0 });
      assert.isAbove(counts.all, 400);
      assert.deepStrictEqual(
        Array.flatMap(texts, ({ words }) => Array.map(words, ({ language, own }) => [language, own])),
        [
          ["en", "Our offers"],
          ["de", "Unsere Angebote"],
        ],
      );
      // What is empty is said as wsctl does again, and the other language stays.
      yield* operation(OwnWords.save({ id, words: { en: "" } }));
      assert.deepStrictEqual(yield* idsIn("missing"), [id]);
      World.isWith((yield* found()).texts[0]?.words[0] ?? {}, { language: "en", own: null, state: "usual" });
    }),
  );

  test.effect("are told apart if wsctl says something else since, or has other places", () =>
    Effect.gen(function* () {
      const about = "pages.home.about";
      yield* World.setRules({
        ownWords: {
          en: {
            [id]: { text: "Our offers", usual: "What it said once" },
            "pages.titles.Home": { text: "Begin", usual: null },
            [about]: { text: "Everything", usual: null },
          },
        },
      });
      assert.deepStrictEqual(yield* idsIn("outdated"), [id]);
      assert.deepStrictEqual(yield* idsIn("wrong"), [about]);
      World.isWith((yield* found()).counts, { own: 3, outdated: 1, wrong: 1 });
      assert.deepStrictEqual(
        Array.map((yield* found({ area: "billing" })).texts, (text) => text.id),
        [],
      );
    }),
  );
});
