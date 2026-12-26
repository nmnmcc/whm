/** What the operator says in place of the texts of wsctl, in each language. */
import { Array, Record, Schema, String, Struct } from "effect";

import { Language } from "./Language.ts";
import { Notes } from "./Text.ts";
import { inEach } from "./Translated.ts";

/** What is said instead, and what wsctl said there when that was written, unless nobody noted it. */
export const OwnWord = Schema.Struct({ text: Schema.String, usual: Schema.NullOr(Schema.String) });
export type OwnWord = typeof OwnWord.Type;

/** By the key of the text, which says where it stands in the catalogs. */
export const OwnWords = Schema.Record(Schema.String, OwnWord);
export type OwnWords = typeof OwnWords.Type;

/** The same as the pages need it, which only say it. */
export const WordsInUse = Schema.Record(Schema.String, Schema.String);
export type WordsInUse = typeof WordsInUse.Type;

export const inUse = (own: OwnWords | undefined): WordsInUse => Record.map(own ?? {}, Struct.get("text"));

const place = /\{\{(\d+)\}\}/g;

/** The places in a text for what changes in it, such as `{{1}}`, each once. */
export const placesIn = (text: string): ReadonlyArray<string> =>
  Array.sort(
    Array.dedupe(Array.map(Array.fromIterable(String.matchAll(place)(text)), ([found]) => found)),
    String.Order,
  );

/** Whether a text can stand for another one: what changes in it has to have a place in both. */
export const fits = (own: string, usual: string): boolean =>
  Array.join(placesIn(own), " ") === Array.join(placesIn(usual), " ");

/** The parts of the pages for customers, so that nobody has to know where a text stands in the catalogs. */
export const TextArea = Schema.Literals([
  "start",
  "store",
  "services",
  "domains",
  "billing",
  "support",
  "account",
  "everywhere",
]);
export type TextArea = typeof TextArea.Type;

/**
 * How it stands with a text in a language: it is that of wsctl, or that of the operator, which can be older than what wsctl
 * says today, or have other places than it needs.
 */
export const WordState = Schema.Literals(["usual", "own", "outdated", "wrong"]);
export type WordState = typeof WordState.Type;

export const Word = Schema.Struct({
  language: Language,
  usual: Schema.String,
  own: Schema.NullOr(Schema.String),
  state: WordState,
});
export type Word = typeof Word.Type;

/** A text that can be said differently. What changes in it stands there as `{{1}}`, `{{2}}` and so on. */
export const UsualText = Schema.Struct({
  id: Schema.String,
  area: TextArea,
  /** In the languages that were asked for, as far as they have it: some have other forms for numbers. */
  words: Schema.Array(Word),
});
export type UsualText = typeof UsualText.Type;

/** As many as one can look through. Who wants another one searches for it. */
export const mostTexts = 100;

/** Those with words of the operator, those that lack them in a language, and those with something to look at. */
export const TextView = Schema.Literals(["own", "missing", "outdated", "wrong", "all"]);
export type TextView = typeof TextView.Type;

export const TextSearch = Schema.Struct({
  /** The languages beside each other. */
  languages: Schema.Array(Language).check(Schema.isMinLength(1)),
  view: Schema.optionalKey(TextView),
  area: Schema.optionalKey(TextArea),
  search: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
});

export const TextsFound = Schema.Struct({
  texts: Schema.Array(UsualText),
  /** How many there are in each view with the same search and area. */
  counts: Schema.Record(TextView, Schema.Int),
});
export type TextsFound = typeof TextsFound.Type;

/** An empty text brings back the one of wsctl. A language that is left out stays as it is. */
export const OwnTextInput = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(200)),
  words: inEach(Notes.check(Schema.isMaxLength(5000))),
});
export type OwnTextInput = typeof OwnTextInput.Type;
