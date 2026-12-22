/** Text that the operator writes in as many languages as wanted, such as the name of a product. */
import { Array, Option, pipe, Predicate, Schema, Struct } from "effect";

import { Language } from "./Language.ts";
import { expects } from "./Problem.ts";
import { Line, Notes } from "./Text.ts";

/** Something in as many languages as wanted. */
export type InEach<A> = { readonly [L in Language]?: A };

export const inEach = <S extends Schema.Top>(text: S) =>
  Schema.Struct({
    en: Schema.optionalKey(text),
    "zh-Hans": Schema.optionalKey(text),
    "zh-Hant": Schema.optionalKey(text),
    ja: Schema.optionalKey(text),
    de: Schema.optionalKey(text),
    fr: Schema.optionalKey(text),
    "pt-BR": Schema.optionalKey(text),
  } satisfies Record<Language, unknown>);

/** Text of several lines, which may be missing in every language. */
export const TranslatedNotes = inEach(Notes);

export const inSomeLanguage = Schema.makeFilter(
  (texts: object) => Struct.keys(texts).length > 0,
  expects("some_language"),
);

/** One line in at least one language. */
export const TranslatedLine = inEach(Line).check(inSomeLanguage);

/** One line, which may be missing in every language. */
export const MaybeLine = inEach(Line);

/** Text of several lines in at least one language. */
export const TranslatedBody = TranslatedNotes.check(inSomeLanguage);

export type Translated = typeof TranslatedNotes.Type;

/** A text together with its language, which a page declares where it is not the language of the page. */
export interface Found<A = string> {
  readonly text: A;
  readonly language: Language;
}

export const FoundText = Schema.Struct({ text: Schema.String, language: Language });

/** The text in the first of the languages that has one, or else in any language. */
export const find = <A>(self: InEach<A>, preferred: ReadonlyArray<Language>): Found<A> | undefined =>
  pipe(
    [...preferred, ...Language.literals],
    Array.map((language) => ({ language, text: self[language] })),
    Array.findFirst((found): found is Found<A> => Predicate.isNotUndefined(found.text)),
    Option.getOrUndefined,
  );

/**
 * The text alone, or an empty one if there is none in any language.
 *
 * **Example** (A reader of French finds English before German)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { resolve } from "#domain/Translated";
 *
 * const name = { en: "Web hosting", de: "Webhosting" };
 *
 * deepStrictEqual(resolve(name, ["fr", "en"]), "Web hosting");
 * deepStrictEqual(resolve(name, ["de", "en"]), "Webhosting");
 * ```
 */
export const resolve = (self: Translated, preferred: ReadonlyArray<Language>): string =>
  find(self, preferred)?.text ?? "";
