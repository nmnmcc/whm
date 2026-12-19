/** Text that the operator writes in as many languages as wanted, such as the name of a product. */
import { Array, Option, pipe, Predicate, Schema, Struct } from "effect";

import { Language } from "./Language.ts";
import { Line, Notes } from "./Text.ts";

const inEach = <S extends Schema.Top>(text: S) =>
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

/** One line in at least one language. */
export const TranslatedLine = inEach(Line).check(
  Schema.makeFilter((texts) => Struct.keys(texts).length > 0, { expected: "a text in at least one language" }),
);

/** Text of several lines in at least one language. */
export const TranslatedBody = TranslatedNotes.check(
  Schema.makeFilter((texts) => Struct.keys(texts).length > 0, { expected: "a text in at least one language" }),
);

export type Translated = typeof TranslatedNotes.Type;

/** A text together with its language, which a page declares where it is not the language of the page. */
export interface Found {
  readonly text: string;
  readonly language: Language;
}

/** The text in the first of the languages that has one, or else in any language. */
export const find = (self: Translated, preferred: ReadonlyArray<Language>): Found | undefined =>
  pipe(
    [...preferred, ...Language.literals],
    Array.map((language) => ({ language, text: self[language] })),
    Array.findFirst((found): found is Found => Predicate.isNotUndefined(found.text)),
    Option.getOrUndefined,
  );

export const resolve = (self: Translated, preferred: ReadonlyArray<Language>): string =>
  find(self, preferred)?.text ?? "";
