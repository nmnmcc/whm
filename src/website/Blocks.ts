/** Parts of a document that no one has written as Markdown. */
import { Array, Option } from "effect";
import type { Markdown } from "effect/ui/html";

export const text = (value: string): Markdown.Inline => ({ _tag: "Text", value });
export const name = (value: string): Markdown.Inline => ({ _tag: "InlineCode", value });
export const strong = (value: string): Markdown.Inline => ({ _tag: "Strong", content: [text(value)] });

export const link = (url: string, ...content: ReadonlyArray<Markdown.Inline>): Markdown.Inline => ({
  _tag: "Link",
  url,
  title: Option.none(),
  content,
});

export const paragraph = (...content: ReadonlyArray<Markdown.Inline>): Markdown.Block => ({
  _tag: "Paragraph",
  content,
});

export const heading = (level: 2 | 3, ...content: ReadonlyArray<Markdown.Inline>): Markdown.Block => ({
  _tag: "Heading",
  level,
  content,
});

export const code = (language: string, value: string): Markdown.Block => ({
  _tag: "CodeBlock",
  language: Option.some(language),
  meta: Option.none(),
  value,
});

/** Something with a form of its own, around other blocks. */
export const island = (
  kind: string,
  attributes: Readonly<Record<string, string>>,
  ...blocks: ReadonlyArray<Markdown.Block>
): Markdown.Block => ({ _tag: "Island", name: kind, attributes, blocks });

/** A table of two columns, for something and what is to be said of it. */
export const table = (
  [first, second]: readonly [string, string],
  rows: ReadonlyArray<readonly [Markdown.Inline, Markdown.Inline]>,
): Markdown.Block => ({
  _tag: "Table",
  alignments: ["None", "None"],
  headerRow: row(text(first), text(second)),
  bodyRows: Array.map(rows, ([one, other]) => row(one, other)),
});

const row = (...cells: ReadonlyArray<Markdown.Inline>): Markdown.TableRow => ({
  _tag: "TableRow",
  cells: Array.map(cells, (cell) => ({ _tag: "TableCell", content: [cell] })),
});
