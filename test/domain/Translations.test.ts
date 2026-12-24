import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Record, Struct } from "effect";

import type { Translated } from "#domain/Translated";
import { type Edition, translationsOf } from "#domain/Translations";

const at = (day: number, name: Translated, description: Translated = {}): Edition => ({
  changedAt: DateTime.makeUnsafe({ year: 2025, month: 1, day }),
  admin: `Person of day ${day}`,
  texts: { name, description },
});
const viewsOf = (...editions: Array.NonEmptyReadonlyArray<Edition>) =>
  Record.fromEntries(Array.map(translationsOf(editions, "en"), (view) => [view.language, view]));
const statesOf = (...editions: Array.NonEmptyReadonlyArray<Edition>) =>
  Record.map(viewsOf(...editions), Struct.get("state"));

describe("A translation", () => {
  it("is there, in part or not at all", () => {
    const { de, en, fr, ja } = statesOf(
      at(1, { en: "Small", de: "Klein", fr: "Petit" }, { en: "For one site", de: "Für eine Website" }),
    );
    assert.deepStrictEqual({ de, en, fr, ja }, { de: "current", en: "original", fr: "incomplete", ja: "missing" });
  });

  it("is outdated until it is changed after the original", () => {
    const first = at(1, { en: "Small", de: "Klein" });
    const second = at(2, { en: "Tiny", de: "Klein" });
    assert.strictEqual(statesOf(first, second)["de"], "outdated");
    assert.strictEqual(statesOf(first, second, at(3, { en: "Tiny", de: "Winzig" }))["de"], "current");
    assert.strictEqual(statesOf(first, at(2, { en: "Tiny", de: "Winzig" }))["de"], "current");
  });

  it("is not outdated because of a text that it does not translate", () => {
    const first = at(1, { en: "Small", de: "Klein" });
    assert.strictEqual(statesOf(first, at(2, { en: "Small", de: "Klein" }, { en: "New" }))["de"], "incomplete");
  });

  it("knows who changed it last, and when", () => {
    const { de, fr } = viewsOf(
      at(1, { en: "Small", de: "Klein" }),
      at(2, { en: "Small", de: "Winzig" }),
      at(3, { en: "Tiny", de: "Winzig" }),
    );
    assert.strictEqual(de?.admin, "Person of day 2");
    assert.deepStrictEqual([fr?.changedAt, fr?.admin], [null, null]);
  });
});
