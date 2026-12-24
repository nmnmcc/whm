/** A page of the manual, whatever it was made from. */
import { Array, Option, pipe, Schema, String } from "effect";
import type { Markdown } from "effect/ui/html";

import { textOf } from "#domain/Markdown";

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
