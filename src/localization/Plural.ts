/**
 * The forms a word has with a number. Each language has its own, and the types
 * demand all that the language of a message has.
 */
import type { Language } from "#domain/Language";

/** The plural categories of each language, as CLDR defines them. */
export const categories = {
  en: ["one", "other"],
  "zh-Hans": ["other"],
  "zh-Hant": ["other"],
  ja: ["other"],
  de: ["one", "other"],
  fr: ["one", "many", "other"],
  "pt-BR": ["one", "many", "other"],
} as const satisfies Record<Language, ReadonlyArray<Intl.LDMLPluralRule>>;

/** A number, and how the reader writes it. */
export interface Count {
  readonly value: number;
  readonly text: string;
}

type Category<L extends Language> = (typeof categories)[L][number];

export type Forms<L extends Language> = { readonly other: string } & Readonly<
  Record<Exclude<Category<L>, "other">, string>
>;

/**
 * Chooses the form of a language for a count: `plural(n, { one: "day", other: "days" })`.
 *
 * **Example** (French counts in three forms)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { pluralOf } from "#localization/Plural";
 *
 * const days = { one: "jour", many: "de jours", other: "jours" };
 * const plural = pluralOf("fr");
 *
 * deepStrictEqual(plural({ value: 0, text: "0" }, days), "jour");
 * deepStrictEqual(plural({ value: 2, text: "2" }, days), "jours");
 * deepStrictEqual(plural({ value: 1_000_000, text: "1 000 000" }, days), "de jours");
 * ```
 */
export const pluralOf = <L extends Language>(language: L) => {
  const rules = new Intl.PluralRules(language);
  return (count: Count, forms: Forms<L>): string => {
    const byCategory: Partial<Record<Intl.LDMLPluralRule, string>> = forms;
    return byCategory[rules.select(count.value)] ?? forms.other;
  };
};
