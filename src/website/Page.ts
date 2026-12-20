/** A page of the manual, whatever it was made from. */
import { Array, Option, pipe, Schema, String } from "effect";
import type { Markdown } from "effect/ui/html";

/** The three parts of the manual: written by hand, made from the contract of the API, and made from the source. */
export const Part = Schema.Literals(["guides", "api", "modules"]);
export type Part = typeof Part.Type;

export interface Page {
  readonly part: Part;
  /** What it stands with in the list of its part. */
  readonly group: string | null;
  /** The file that it is or comes from. Other pages name it by that in their links. */
  readonly file: string;
  /** Where it is below the site, such as `docs/billing/`. */
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly document: Markdown.Document;
}

/** A heading with the name by which a link finds it. */
export interface Section {
  readonly id: string;
  readonly level: number;
  readonly text: string;
}

/** What someone reads of a text, without its looks. */
export const textOf = (content: ReadonlyArray<Markdown.Inline>): string =>
  Array.join(
    Array.map(content, (inline) =>
      inline._tag === "Text" || inline._tag === "InlineCode"
        ? inline.value
        : "content" in inline
          ? textOf(inline.content)
          : "",
    ),
    "",
  );

/** The name of a heading in a link, as GitHub makes it. */
const slug = (text: string): string =>
  pipe(
    String.toLowerCase(text),
    String.replaceAll(/[^\p{L}\p{N}\s_-]/gu, ""),
    String.trim,
    String.replaceAll(/\s/g, "-"),
  );

/** The headings of a document in their order. The second one of a name is told from the first by a number. */
export const sectionsOf = ({ blocks }: Markdown.Document): ReadonlyMap<Markdown.Heading, Section> => {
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

/** The first words of a document, for lists and for search engines. */
export const beginningOf = ({ blocks }: Markdown.Document): string =>
  pipe(
    Array.findFirst(blocks, (block) => block._tag === "Paragraph"),
    Option.match({
      onNone: () => "",
      onSome: ({ content }) =>
        Option.match(String.match(/^.*?\.(?=\s|$)/su)(textOf(content)), {
          onNone: () => textOf(content),
          onSome: ([sentence]) => sentence,
        }),
    }),
    String.replaceAll(/\s+/g, " "),
  );
