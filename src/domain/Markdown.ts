/**
 * Texts with the marks of Markdown. They are read into a tree, and only that
 * is ever drawn. HTML in them stays the text that it is.
 */
import { Array, Match, Option, pipe, Schema, String } from "effect";
import type { Markdown } from "effect/ui/html";
import { parseMarkdownLenient } from "effect/ui/html/MarkdownParser";

/** The line in an article in whose place readers find the settings for their mailbox. */
export const mailSettings = "::MailSettings";

/** Reads a text. What is no Markdown, or leads to where no page is, stays as it stands. */
export const read = (text: string): Markdown.Document =>
  parseMarkdownLenient(text, { islands: { MailSettings: Schema.Struct({}) }, inlineIslands: {} }).document;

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

/** What stands in a block, piece by piece. Code has no marks in it. */
const contentsIn = (block: Markdown.Block): ReadonlyArray<string | ReadonlyArray<Markdown.Inline>> =>
  Match.valueTags(block, {
    Heading: ({ content }) => [content],
    Paragraph: ({ content }) => [content],
    CodeBlock: ({ value }) => [value],
    List: ({ items }) => Array.flatMap(items, ({ blocks }) => Array.flatMap(blocks, contentsIn)),
    Blockquote: ({ blocks }) => Array.flatMap(blocks, contentsIn),
    Island: ({ blocks }) => Array.flatMap(blocks, contentsIn),
    Table: ({ bodyRows, headerRow }) =>
      Array.flatMap([headerRow, ...bodyRows], ({ cells }) => Array.map(cells, ({ content }) => content)),
    ThematicBreak: () => [],
  });

const textsIn = (block: Markdown.Block): ReadonlyArray<string> =>
  Array.map(contentsIn(block), (content) => (typeof content === "string" ? content : textOf(content)));

/** The same with the addresses of its links, where nobody can follow them. */
const spelled = (content: ReadonlyArray<Markdown.Inline>): string =>
  Array.join(
    Array.map(content, (inline) => {
      if (inline._tag === "HardBreak") return "\n";
      if (inline._tag !== "Link") return "content" in inline ? spelled(inline.content) : wordsOf(inline);
      const said = textOf(inline.content);
      return Array.contains([said, `mailto:${said}`], inline.url) ? said : `${said} (${inline.url})`;
    }),
    "",
  );

const plainIn = (blocks: ReadonlyArray<Markdown.Block>, between: string): string =>
  Array.join(Array.map(blocks, plainBlock), between);

const plainBlock = (block: Markdown.Block): string =>
  Match.valueTags(block, {
    Heading: ({ content }) => spelled(content),
    Paragraph: ({ content }) => spelled(content),
    CodeBlock: ({ value }) => value,
    List: ({ isOrdered, items, startNumber }) =>
      Array.join(
        Array.map(items, ({ blocks }, index) => {
          const mark = isOrdered ? `${Option.getOrElse(startNumber, () => 1) + index}.` : "•";
          return `${mark} ${plainIn(blocks, "\n")}`;
        }),
        "\n",
      ),
    Blockquote: ({ blocks }) =>
      Array.join(
        Array.map(Array.fromIterable(String.linesIterator(plainIn(blocks, "\n"))), (line) => `> ${line}`),
        "\n",
      ),
    Island: ({ blocks }) => plainIn(blocks, "\n"),
    Table: ({ bodyRows, headerRow }) =>
      Array.join(
        Array.map([headerRow, ...bodyRows], ({ cells }) =>
          Array.join(
            Array.map(cells, ({ content }) => spelled(content)),
            " | ",
          ),
        ),
        "\n",
      ),
    ThematicBreak: () => "",
  });

/**
 * A text for paper, where nothing is bold or can be clicked: its paragraphs, a line for each point of a list, and the
 * addresses of links.
 *
 * **Example** (An answer with a list and a link)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { plainOf } from "#domain/Markdown";
 *
 * deepStrictEqual(
 *   plainOf("**Two** steps:\n\n1. Log in\n2. Read [the guide](https://example.com/guide)"),
 *   "Two steps:\n\n1. Log in\n2. Read the guide (https://example.com/guide)",
 * );
 * ```
 */
export const plainOf = (text: string): string => plainIn(read(text).blocks, "\n\n");

/** A heading with the name by which a link finds it. */
export interface Chapter {
  readonly id: string;
  readonly level: number;
  readonly text: string;
}

/** The name of a heading in a link, as GitHub makes it. */
const slug = (text: string): string =>
  pipe(
    String.toLowerCase(text),
    String.replaceAll(/[^\p{L}\p{N}\s_-]/gu, ""),
    String.trim,
    String.replaceAll(/\s/g, "-"),
  );

/** The headings of a document in their order. The second one of a name is told from the first by a number. */
export const chaptersOf = ({ blocks }: Markdown.Document): ReadonlyMap<Markdown.Heading, Chapter> => {
  const headings = Array.filter(blocks, (block) => block._tag === "Heading");
  return new Map(
    Array.map(headings, (heading, index) => {
      const text = textOf(heading.content);
      const before = Array.filter(Array.take(headings, index), ({ content }) => slug(textOf(content)) === slug(text));
      const id = before.length === 0 ? slug(text) : `${slug(text)}-${before.length}`;
      return [heading, { id, level: heading.level, text }];
    }),
  );
};

const linksIn = (inline: Markdown.Inline): ReadonlyArray<string> =>
  inline._tag === "Link" ? [inline.url] : "content" in inline ? Array.flatMap(inline.content, linksIn) : [];

/**
 * Where the links of a text lead, each address once.
 *
 * **Example** (Addresses in an answer)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { linksOf } from "#domain/Markdown";
 *
 * deepStrictEqual(linksOf("- [Mail](https://example.com/mail)\n- **https://example.com**"), [
 *   "https://example.com/mail",
 *   "https://example.com",
 * ]);
 * ```
 */
export const linksOf = (text: string): ReadonlyArray<string> =>
  pipe(
    read(text).blocks,
    Array.flatMap(contentsIn),
    Array.flatMap((content) => (typeof content === "string" ? [] : Array.flatMap(content, linksIn))),
    Array.dedupe,
  );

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
