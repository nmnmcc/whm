/** Reads the Markdown of the manual. */
import { Effect, Option, Result, Schema } from "effect";
import { MarkdownParser } from "effect/ui/html";

/** A file has something in it that a page cannot show. */
export class Unreadable extends Schema.TaggedError<Unreadable, { readonly brand: unique symbol }>()("Unreadable", {
  file: Schema.String,
  line: Schema.Int,
  message: Schema.String,
}) {}

/** What a comment of the source says. */
export const saidIn = (words: string) => Result.map(MarkdownParser.parseMarkdown(words), ({ blocks }) => blocks);

/** The document in a file, and what stands before it in `fields`. */
export const read = Effect.fn("Reading.read")(function* <
  Fields extends { readonly [name: string]: Schema.Codec<unknown, string | undefined> },
>(file: string, text: string, fields: Schema.Struct<Fields>, islands: MarkdownParser.Options["islands"] = {}) {
  const { document, frontmatter } = yield* Effect.fromResult(
    Result.mapError(
      MarkdownParser.parseMarkdownWithFrontmatter(text, { frontmatter: fields, islands }),
      ({ line, message }) => new Unreadable({ file, line, message }),
    ),
  );
  // A file without such a block has none of the fields, which is enough only where none is asked for.
  const before = yield* Option.match(frontmatter, {
    onNone: () => Schema.decodeUnknownEffect(fields)({}),
    onSome: Effect.succeed,
  });
  return { ...before, document };
});
