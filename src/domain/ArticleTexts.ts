/**
 * The texts of an article in its languages. Each translation keeps the original that it was made from. So what is
 * outdated in it is found by comparing, and nobody has to remember it.
 */
import { Array, HashSet, Option, pipe, Schema, String } from "effect";

import { Language } from "./Language.ts";
import { compared } from "./Passages.ts";
import { Body, Line, Notes, OptionalLine } from "./Text.ts";
import type { TranslationState } from "./Translations.ts";

/** The original of a translation, each paragraph as it was when it was translated. */
export const ArticleSource = Schema.Struct({ language: Language, title: OptionalLine, body: Notes });
export type ArticleSource = typeof ArticleSource.Type;

/** An article in one language. */
export const ArticleText = Schema.Struct({
  title: Line,
  body: Body,
  /** What it was translated from. The original has none. */
  source: Schema.NullOr(ArticleSource),
});
export type ArticleText = typeof ArticleText.Type;

/** What staff write of an article in one language. */
export const ArticleTextInput = Schema.Struct({
  title: Line,
  /** Markdown, with an empty line between two paragraphs. */
  body: Body,
  /**
   * What of the original a translation has. Paragraph by paragraph it stands beside the translation, and what the original
   * says differently by now is outdated in it. Without it, the translation is one of the original as it is now. For the
   * original itself it means nothing.
   */
  basis: Schema.optionalKey(Schema.Struct({ title: OptionalLine, body: Notes })),
});
export type ArticleTextInput = typeof ArticleTextInput.Type;

/** Where code begins or ends that stands in lines of its own. */
const fence = /^ {0,3}(?<mark>`{3,}|~{3,})/u;
const indented = /^\s/u;

interface Place {
  readonly paragraph: number;
  /** What ends the code that the line is in. */
  readonly mark: string | null;
  readonly isAfterBlank: boolean;
}

/**
 * The paragraphs of a text with the marks of Markdown. Code keeps its empty lines, and what is indented belongs to what
 * stands before it, such as to a point of a list.
 *
 * **Example** (A text with code)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { paragraphsOf } from "#domain/ArticleTexts";
 *
 * deepStrictEqual(paragraphsOf("One\ntwo\n\n\n~~~\na\n\nb\n~~~\n"), ["One\ntwo", "~~~\na\n\nb\n~~~"]);
 * ```
 */
export const paragraphsOf = (text: string): ReadonlyArray<string> => {
  const begin: Place = { paragraph: 0, mark: null, isAfterBlank: true };
  const [, lines] = Array.mapAccum(Array.fromIterable(String.linesIterator(text)), begin, (place, line) => {
    const { isAfterBlank, mark, paragraph } = place;
    const found = fence.exec(line)?.groups?.["mark"] ?? null;
    if (mark !== null) {
      const isOver = found !== null && String.startsWith(mark)(found);
      return [{ ...place, mark: isOver ? null : mark }, Option.some({ paragraph, line })];
    }
    if (String.isEmpty(String.trim(line))) return [{ ...place, isAfterBlank: true }, Option.none()];
    const goesOn = isAfterBlank && paragraph > 0 && indented.test(line);
    const next = isAfterBlank && !goesOn ? paragraph + 1 : paragraph;
    return [
      { paragraph: next, mark: found, isAfterBlank: false },
      Option.some({ paragraph: next, line: goesOn ? `\n${line}` : line }),
    ];
  });
  return pipe(
    Array.getSomes(lines),
    Array.match({
      onEmpty: () => [],
      onNonEmpty: Array.groupWith((one, other) => one.paragraph === other.paragraph),
    }),
    Array.map((paragraph) =>
      Array.join(
        Array.map(paragraph, ({ line }) => line),
        "\n",
      ),
    ),
  );
};

const joined = (paragraphs: ReadonlyArray<string>) => Array.join(paragraphs, "\n\n");

/** The same text with one empty line between its paragraphs, so that two that say the same are the same. */
export const inParagraphs = (text: string): string => joined(paragraphsOf(text));

/** A paragraph of the original beside its translation. */
export const Counterpart = Schema.Struct({
  /** As the original has it now. What was taken out there has none. */
  original: Schema.NullOr(Schema.String),
  /** As it was when it was translated. What nobody has translated yet has none. */
  source: Schema.NullOr(Schema.String),
  text: Notes,
});
export type Counterpart = typeof Counterpart.Type;

/** Every paragraph of the original beside its translation, and those that it has not any more. */
export const counterpartsOf = (
  { body, source }: { readonly body: string; readonly source: string },
  original: string,
): ReadonlyArray<Counterpart> => {
  const known = paragraphsOf(source);
  // A translation of nobody knows what stands beside the original all the same.
  const sources = Array.isReadonlyArrayEmpty(known) ? [""] : known;
  const written = paragraphsOf(body);
  // Whoever has made more paragraphs of the last one than the original has finds them all in it.
  const last = sources.length - 1;
  const texts = [...Array.take(written, last), joined(Array.drop(written, last))];
  const [, rows] = Array.mapAccum(compared(sources, paragraphsOf(original)), 0, (at, { ours, theirs }) => [
    at + ours.length,
    Array.makeBy(Math.max(ours.length, theirs.length), (place): Counterpart => ({
      original: theirs[place] ?? null,
      source: ours[place] === "" ? null : (ours[place] ?? null),
      text: place < ours.length ? (texts[at + place] ?? "") : "",
    })),
  ]);
  // What the original has not any more and nobody has translated is nothing.
  return Array.filter(Array.flatten(rows), (row) => row.original !== null || String.isNonEmpty(row.text));
};

/** Whether the original says something else by now than when a paragraph was translated, or nothing any more. */
export const isOutdated = ({ original, source }: Counterpart): boolean => source !== null && source !== original;

/** Whether a paragraph is translated as the original has it now. */
export const isCurrent = ({ original, source, text }: Counterpart): boolean =>
  original === source && String.isNonEmpty(String.trim(text));

/**
 * The translation that such paragraphs make, and what of the original it has. One without a text is in neither, and what
 * is one paragraph in the original stays one.
 */
export const translationOf = (
  counterparts: ReadonlyArray<Counterpart>,
): { readonly body: string; readonly source: string } => {
  const written = Array.filter(counterparts, ({ text }) => String.isNonEmpty(String.trim(text)));
  return {
    body: joined(Array.map(written, ({ text }) => Array.join(paragraphsOf(text), "\n"))),
    source: joined(Array.map(written, ({ original, source }) => source ?? original ?? "")),
  };
};

/** How far a translation has come, and how many paragraphs of the original it has as they are now. */
export const progressOf = (
  source: Pick<ArticleSource, "body" | "title">,
  original: Pick<ArticleSource, "body" | "title">,
): { readonly state: TranslationState; readonly current: number; readonly all: number } => {
  const now = paragraphsOf(original.body);
  const then = paragraphsOf(source.body);
  const translated = HashSet.fromIterable(then);
  const known = HashSet.fromIterable(now);
  const current = Array.filter(now, (paragraph) => HashSet.has(translated, paragraph)).length;
  const all = now.length;
  const isSame = source.title === original.title && joined(then) === joined(now);
  // What the original has besides is only missing. What it says differently, or in another order, is outdated.
  const isShort =
    source.title === original.title && current < all && Array.every(then, (paragraph) => HashSet.has(known, paragraph));
  return { state: isSame ? "current" : isShort ? "incomplete" : "outdated", current, all };
};
