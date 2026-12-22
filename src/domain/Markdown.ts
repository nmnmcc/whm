/**
 * Texts with the marks of Markdown. They are read into a tree, and only that
 * is ever drawn. HTML in them stays the text that it is.
 */
import { Array, Match, pipe, String } from "effect";
import type { Markdown } from "effect/ui/html";
import { parseMarkdownLenient } from "effect/ui/html/MarkdownParser";

/** Reads a text. What is no Markdown, or leads to where no page is, stays as it stands. */
export const read = (text: string): Markdown.Document =>
  parseMarkdownLenient(text, { islands: {}, inlineIslands: {} }).document;

/** What someone reads of a text, without its looks. */
export const textOf = (content: ReadonlyArray<Markdown.Inline>): string =>
  Array.join(
    Array.map(content, (inline) => ("content" in inline ? textOf(inline.content) : wordsOf(inline))),
    "",
  );

const wordsOf = (inline: Exclude<Markdown.Inline, { readonly content: unknown }>): string =>
  Match.valueTags(inline, {
    Text: ({ value }) => value,
    InlineCode: ({ value }) => value,
    HardBreak: () => " ",
    Image: ({ alt }) => alt,
  });

const textsIn = (block: Markdown.Block): ReadonlyArray<string> =>
  Match.valueTags(block, {
    Heading: ({ content }) => [textOf(content)],
    Paragraph: ({ content }) => [textOf(content)],
    CodeBlock: ({ value }) => [value],
    List: ({ items }) => Array.flatMap(items, ({ blocks }) => Array.flatMap(blocks, textsIn)),
    Blockquote: ({ blocks }) => Array.flatMap(blocks, textsIn),
    Island: ({ blocks }) => Array.flatMap(blocks, textsIn),
    Table: ({ bodyRows, headerRow }) =>
      Array.flatMap([headerRow, ...bodyRows], ({ cells }) => Array.map(cells, ({ content }) => textOf(content))),
    ThematicBreak: () => [],
  });

/** The beginning of a text in one line. */
export const lineOf = (text: string, longest: number): string => {
  const line = pipe(text, String.replaceAll(/\s+/g, " "), String.trim);
  if (line.length <= longest) return line;
  // A sign of two parts, such as an emoji, is not cut into them.
  return `${pipe(line, String.slice(0, longest - 1), String.replace(/\p{Cs}$/u, ""), String.trimEnd)}…`;
};

/**
 * The beginning of a text in one line and without its marks, for where only a
 * part of it is shown.
 *
 * **Example** (What stands under a title)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { beginningOf } from "#domain/Markdown";
 *
 * deepStrictEqual(beginningOf("# Mail\n\nUse **port 465** and your password.", 20), "Mail Use port 465 a…");
 * ```
 */
export const beginningOf = (text: string, longest: number): string =>
  lineOf(Array.join(Array.flatMap(read(text).blocks, textsIn), " "), longest);

/** What marks are made of, and what makes a link of an address that stands there by itself. */
const marks = /[\\`*_~[\]<>|#]|(?<=^\s*)[-+](?=\s)|(?<=^\s*\d+)[.)](?=\s)|(?<=https?|ftp|mailto):|(?<=www)\.|@/gim;

/** A text of somebody else, such that nothing in it means anything within a text with marks. */
export const escaped = (text: string): string => String.replaceAll(marks, "\\$&")(text);
