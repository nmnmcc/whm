/**
 * Turns text of any script into lines of a given width: which font draws each
 * character, where a line may end, and in which order the words of a line
 * stand when some of them run from right to left. Every document is in a
 * language that runs from left to right, but the names in it may not.
 */
import { Array, HashSet, Option, pipe, String } from "effect";

import type { Language } from "#domain/Language";

import type { Font, Han, Library } from "./Fonts.ts";

/** What a reader sees as one character, with the font that has it. */
interface Cluster {
  readonly text: string;
  readonly font: Font;
  /** Whether a line may begin with it. */
  readonly opens: boolean;
}
export type Text = ReadonlyArray<Cluster>;

/** A piece of a line that one font draws at once. */
export interface Run {
  readonly text: string;
  readonly font: Font;
}
export type Line = ReadonlyArray<Run>;

const space = /^[ \t\u2000-\u2006\u2008-\u200b\u3000]$/u;
const noBreak = /^[\u00a0\u2007\u202f\u2060\ufeff]/u;
const eastAsian = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u30ff\uff00-\uffef]/u;
/** Marks that East Asian fonts draw as wide as a character, and others do not. */
const ambiguous = /^[“”‘’…—·]$/u;

/** Scripts that put no spaces between words. */
const unspaced = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** What belongs to the text before it, and what to the text after it. */
const closing =
  /^[\p{Pe}\p{Pf}!,.:;?%¢°·‰′″℃‐–…‥、。々〻ー゛゜ゝゞヽヾぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰ-ㇿ・：；！？，．％〜～]/u;
const closingAfterSpace = /^[\p{Pe}\p{Pf}!?:;]/u;
const opening = /^[\p{Ps}\p{Pi}$£¥€#№￥＄￡＃＠]/u;

const isLineEnd = (before: string, after: string, isWordStart: boolean): boolean => {
  if (space.test(after) || noBreak.test(before) || noBreak.test(after)) return false;
  if (space.test(before)) return !closingAfterSpace.test(after);
  if (closing.test(after) || opening.test(before)) return false;
  if (unspaced.test(before) && unspaced.test(after)) return isWordStart;
  if (eastAsian.test(before) || eastAsian.test(after)) return true;
  return /^[-‐–—]$/u.test(before) && /^\p{L}/u.test(after);
};

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

const wordStarts = (text: string, language: Language): HashSet.HashSet<number> =>
  unspaced.test(text)
    ? HashSet.fromIterable(
        Array.map(
          Array.fromIterable(new Intl.Segmenter(language, { granularity: "word" }).segment(text)),
          ({ index }) => index,
        ),
      )
    : HashSet.empty();

const replacement = "\ufffd";

/** The characters of a cluster that leave a mark on paper. */
const visible = String.replace(/\p{Default_Ignorable_Code_Point}/gu, "");

export interface Reading {
  readonly language: Language;
  readonly han: Han;
}

/** Finds a font and the possible line ends for one line or paragraph of text. */
export const typeset =
  (library: Library) =>
  (given: string, { language, han }: Reading): Text => {
    const text = String.replace(/\p{Cc}/gu, " ")(given);
    const starts = wordStarts(text, language);
    const wide = library.eastAsian(han);
    const fonts = [library.base, wide, ...library.others];
    const segments = Array.fromIterable(graphemes.segment(text));
    const textAt = (index: number) => segments[index]?.segment ?? "";
    return Array.map(segments, ({ segment, index }, position) => {
      const before = textAt(position - 1);
      const opens = position > 0 && isLineEnd(before, segment, HashSet.has(starts, index));
      const isWide = ambiguous.test(segment) && (eastAsian.test(before) || eastAsian.test(textAt(position + 1)));
      const characters = Array.fromIterable(visible(segment));
      return pipe(
        Array.findFirst(isWide ? [wide] : fonts, ({ has }) => Array.every(characters, has)),
        Option.match({
          onNone: () => ({ text: replacement, font: library.base, opens }),
          onSome: (font) => ({ text: segment, font, opens }),
        }),
      );
    });
  };

/** The characters in a text that no font has. */
export const unknownIn = ({ base, eastAsian: wide, others }: Library) => {
  const fonts = [base, wide("sc"), ...others];
  return (text: string): ReadonlyArray<string> =>
    pipe(
      Array.dedupe(Array.fromIterable(visible(String.replace(/\p{Cc}/gu, "")(text)))),
      Array.filter((character) => !Array.some(fonts, ({ has }) => has(character))),
    );
};

/** Where a text goes: a letter has a direction, and other signs take that of their surroundings. */
type Flow = "left" | "neutral" | "number" | "right";

interface Word {
  readonly flow: Flow;
  readonly text: Text;
}

const fromRight = /^[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

const flowOf = ({ text }: Cluster): Flow =>
  /^\p{Nd}/u.test(text) ? "number" : !/^[\p{L}\p{M}]/u.test(text) ? "neutral" : fromRight.test(text) ? "right" : "left";

/** Splits a line into words of one direction. Signs within a number belong to it, and others stand alone. */
const wordsOf = (line: Text): ReadonlyArray<Word> => {
  const flows = Array.map(line, flowOf);
  const placed = Array.map(line, (cluster, index) => ({
    cluster,
    flow:
      /^[.,:/-]$/u.test(cluster.text) && flows[index - 1] === "number" && flows[index + 1] === "number"
        ? ("number" as const)
        : flowOf(cluster),
  }));
  return Array.isReadonlyArrayNonEmpty(placed)
    ? Array.map(
        Array.groupWith(placed, (self, that) => self.flow !== "neutral" && self.flow === that.flow),
        (group) => ({ flow: group[0].flow, text: Array.map(group, ({ cluster }) => cluster) }),
      )
    : [];
};

const brackets: Readonly<Record<string, string>> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "<": ">",
  ">": "<",
  "«": "»",
  "»": "«",
};

const mirrored = (word: Word): Word =>
  word.flow === "neutral"
    ? {
        ...word,
        text: Array.map(word.text, (cluster) => ({ ...cluster, text: brackets[cluster.text] ?? cluster.text })),
      }
    : word;

const count = (words: ReadonlyArray<Word>, sign: RegExp): number =>
  Array.filter(words, ({ text }) => Array.some(text, (cluster) => sign.test(cluster.text))).length;

/**
 * Turns the part of some words that runs to the left: from the first such word
 * up to the last one, with the numbers and signs between them and a bracket
 * that closes what was opened there.
 */
const turned = (words: ReadonlyArray<Word>): ReadonlyArray<Word> =>
  pipe(
    Option.all([
      Array.findFirstIndex(words, ({ flow }) => flow === "right"),
      Array.findLastIndex(words, ({ flow }) => flow !== "neutral"),
    ]),
    Option.match({
      onNone: () => words,
      onSome: ([from, last]) => {
        const next = words.slice(last + 1, last + 2);
        const inside = words.slice(from, last + 1);
        const isClosed = count(next, /^\p{Pe}$/u) === 1 && count(inside, /^\p{Ps}$/u) > count(inside, /^\p{Pe}$/u);
        const to = isClosed ? last + 2 : last + 1;
        return [
          ...Array.take(words, from),
          ...Array.map(Array.reverse(words.slice(from, to)), mirrored),
          ...Array.drop(words, to),
        ];
      },
    }),
  );

/** The words of a line in the order in which they stand on paper. */
const ordered = (line: Text): ReadonlyArray<Word> => {
  if (!Array.some(line, ({ text }) => fromRight.test(text))) return [{ flow: "left", text: line }];
  const words = wordsOf(line);
  return Array.isReadonlyArrayNonEmpty(words)
    ? Array.flatMap(
        Array.groupWith(words, (self, that) => self.flow !== "left" && that.flow !== "left"),
        turned,
      )
    : [];
};

/** The pieces of a line. A word that runs to the left is drawn by itself, as a font draws a piece in one direction. */
const lineOf = (text: Text): Line =>
  Array.flatMap(ordered(text), (word) =>
    Array.isReadonlyArrayNonEmpty(word.text)
      ? Array.map(
          Array.groupWith(word.text, (self, that) => self.font.name === that.font.name),
          (group) => ({
            font: group[0].font,
            text: Array.join(
              Array.map(group, (cluster) => cluster.text),
              "",
            ),
          }),
        )
      : [],
  );

const isSpace = ({ text }: Cluster): boolean => space.test(text);

/** How wide a line is when it is drawn. */
export type Measure = (line: Line) => number;

/** A text without the spaces at its end. */
const inked = (text: Text): Text =>
  Option.match(
    Array.findLastIndex(text, (cluster) => !isSpace(cluster)),
    { onNone: () => [], onSome: (index) => Array.take(text, index + 1) },
  );

/** Numbers the pieces of a text between which a line may end. */
const pieceOf = (text: Text) =>
  Array.mapAccum(text, 0, (last, cluster) => {
    const piece = cluster.opens ? last + 1 : last;
    return [piece, { piece, cluster }];
  })[1];

/** Breaks a paragraph into lines. What is too long for a line by itself is broken anywhere. */
export const wrap = (text: Text, width: number, measure: Measure): ReadonlyArray<Line> => {
  const widthOf = (piece: Text) => measure(lineOf(piece));
  const numbered = pieceOf(text);
  if (!Array.isReadonlyArrayNonEmpty(numbered)) return [];
  const pieces = pipe(
    Array.groupWith(numbered, (self, that) => self.piece === that.piece),
    Array.map(Array.map(({ cluster }) => cluster)),
    Array.flatMap((piece) => (widthOf(inked(piece)) > width ? Array.map(piece, Array.of) : [piece])),
  );
  const [, placed] = Array.mapAccum(pieces, { line: 0, used: 0 }, (state, piece) => {
    const fits = state.used === 0 || state.used + widthOf(inked(piece)) <= width;
    const next = fits
      ? { line: state.line, used: state.used + widthOf(piece) }
      : { line: state.line + 1, used: widthOf(piece) };
    return [next, { line: next.line, piece }];
  });
  return Array.isReadonlyArrayNonEmpty(placed)
    ? Array.map(
        Array.groupWith(placed, (self, that) => self.line === that.line),
        (line) => lineOf(inked(Array.flatMap(line, ({ piece }) => piece))),
      )
    : [];
};
