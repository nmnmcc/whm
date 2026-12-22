/** Reads the Markdown of the manual. */
import { Effect, Option, Schema } from "effect";
import { type Markdown, MarkdownParser } from "effect/ui/html";

/** A file has something in it that a page cannot show. */
export class Unreadable extends Schema.TaggedError<Unreadable, { readonly brand: unique symbol }>()("Unreadable", {
  file: Schema.String,
  line: Schema.Int,
  message: Schema.String,
}) {}

/** What a comment of the source says. */
export const saidIn = (words: string): ReadonlyArray<Markdown.Block> => MarkdownParser.parseMarkdown(words).blocks;

/** The document in a file, and what stands before it in `fields`. */
export const read = Effect.fn("Reading.read")(function* <
  Fields extends { readonly [name: string]: Schema.Codec<unknown, string | undefined> },
>(file: string, text: string, fields: Schema.Struct<Fields>, islands: MarkdownParser.Options["islands"] = {}) {
  const parsed = yield* Effect.try({
    try: () => MarkdownParser.parseMarkdownWithFrontmatter(text, { frontmatter: fields, islands }),
    catch: (problem) =>
      problem instanceof MarkdownParser.ParseError
        ? new Unreadable({ file, line: problem.line, message: problem.message })
        : new Unreadable({ file, line: 1, message: globalThis.String(problem) }),
  });
  const before = yield* Schema.decodeUnknownEffect(fields)(Option.getOrElse(parsed.frontmatter, () => ({})));
  return { ...before, document: parsed.document };
});
