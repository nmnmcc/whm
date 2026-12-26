import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Record, String, Struct } from "effect";

import { load } from "#customer/Texts";
import { Language } from "#domain/Language";
import { placesIn } from "#domain/OwnWords";
import { inOwnWords, textsIn } from "#localization/OwnWords";
import { categories } from "#localization/Plural";

const catalog = {
  hello: "Hello",
  deep: { by: (name: string, day: string) => `By ${name} on ${day}`, left: "Left alone" },
  years: (count: { value: number; text: string }) => (count.value === 1 ? `${count.text} year` : `${count.text} years`),
  wrong: () => ({ Missing: () => "Missing" }),
};
const years = (value: number) => ({ value, text: `${value}` });

describe("Texts in the words of the operator", () => {
  it("have a key for each text, and one for each form of a number", () => {
    assert.deepStrictEqual(textsIn("en", catalog), [
      { id: "hello", usual: "Hello" },
      { id: "deep.by", usual: "By {{1}} on {{2}}" },
      { id: "deep.left", usual: "Left alone" },
      { id: "years#one", usual: "{{1}} year" },
      { id: "years", usual: "{{1}} years" },
    ]);
    assert.deepStrictEqual(placesIn("{{2}} and {{1}}, {{2}}"), ["{{1}}", "{{2}}"]);
  });

  it("stand where those of wsctl were, and nowhere else", () => {
    const own = { "pages.hello": "Hi", "pages.deep.by": "{{2}}: {{1}}", "pages.years": "{{1}} y" };
    const said = inOwnWords("en", own, catalog, "pages");
    assert.strictEqual(said.hello, "Hi");
    assert.strictEqual(said.deep.by("Ada", "Monday {{1}}"), "Monday {{1}}: Ada");
    assert.strictEqual(said.deep.by("{{2}} $&", "Monday"), "Monday: {{2}} $&");
    assert.strictEqual(said.deep.left, "Left alone");
    assert.strictEqual(said.years(years(2)), "2 y");
    assert.strictEqual(said.years(years(1)), "1 year");
    assert.strictEqual(said.wrong().Missing(), "Missing");
    assert.strictEqual(inOwnWords("en", own, catalog, "other"), catalog);
    assert.strictEqual(inOwnWords("en", undefined, catalog), catalog);
  });

  it.effect("can be written for the same texts in every language, all with the same places", () =>
    Effect.gen(function* () {
      const found = yield* Effect.forEach(Language.literals, (language) =>
        Effect.map(Effect.promise(load[language]), ({ shared, texts }) => ({
          language,
          texts: textsIn(language, {
            pages: texts,
            common: shared.common,
            document: Struct.omit(shared.document, ["addressed"]),
          }),
        })),
      );
      const placesOf = (texts: (typeof found)[number]["texts"]) =>
        Record.fromEntries(
          Array.map(
            Array.filter(texts, ({ id }) => !String.includes("#")(id)),
            ({ id, usual }) => [id, placesIn(usual)],
          ),
        );
      const [{ texts: english }] = Array.isArrayNonEmpty(found) ? found : yield* Effect.die("There is no language.");
      assert.isAbove(english.length, 400);
      for (const { language, texts } of found) {
        assert.deepStrictEqual(placesOf(texts), placesOf(english), language);
        const forms = Array.map(
          Array.filter(texts, ({ id }) => String.includes("#")(id)),
          ({ id }) => String.replace(/^.*#/, "")(id),
        );
        assert.includeMembers([...categories[language]], forms, language);
      }
    }),
  );
});
