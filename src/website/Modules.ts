/** The pages of the manual about the source, as `docgen` has read it: each module with what it exports. */
import { Array, Effect, FileSystem, Option, Order, Path, pipe, Schema, String } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { Markdown } from "effect/ui/html";

import { textOf } from "#domain/Markdown";

import { beginningOf, type Page } from "./Page.ts";
import { fileAt } from "./Project.ts";
import { read } from "./Reading.ts";

/** Where `docgen` writes, by `docgen.json`. */
const directory = "dist/docgen/modules";

const Front = Schema.Struct({
  title: Schema.String,
  nav_order: Schema.String,
  parent: Schema.optionalKey(Schema.String),
});

const isNamed = (block: Markdown.Block | undefined, name: RegExp): boolean =>
  block?._tag === "Heading" && name.test(textOf(block.content));

/**
 * Leaves out what the page shows in its own way, which is the list of exports,
 * and what no module here has, which are categories. `docgen` links to files
 * by their names alone, and the whole path is put in.
 */
const tidied = (module: string, { blocks }: Markdown.Document): Markdown.Document => ({
  blocks: pipe(
    blocks,
    Array.filter((block, index) => {
      const before = blocks[index - 1];
      return !(
        block._tag === "ThematicBreak" ||
        (block._tag === "Heading" && block.level === 1) ||
        isNamed(block, / overview$|^Exports Grouped by Category$/) ||
        isNamed(before, /^Exports Grouped by Category$/) ||
        (block._tag === "Paragraph" && textOf(block.content) === "Signature")
      );
    }),
    Array.map((block) => {
      if (block._tag !== "Paragraph") return block;
      const [link] = block.content;
      if (link?._tag !== "Link" || textOf(link.content) !== "Source") return block;
      const line = Option.getOrElse(String.match(/#.*$/)(link.url), () => [""])[0];
      return { ...block, content: [{ ...link, url: fileAt(`src/${module}${line}`) }] };
    }),
  ),
});

/** A comment or an example of the source is wrong. `docgen` has said which. */
export class NotDocumented extends Schema.TaggedError<NotDocumented, { readonly brand: unique symbol }>()(
  "NotDocumented",
  { code: Schema.Int },
) {}

/** Reads the comments of the source, and runs the examples in them. */
const docgen = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const command = ChildProcess.make("pnpm", ["exec", "docgen"], { stdout: "inherit", stderr: "inherit" });
  const code = yield* spawner.exitCode(command);
  yield* Effect.when(Effect.fail(new NotDocumented({ code })), Effect.succeed(code !== 0));
});

export const modules = Effect.gen(function* () {
  yield* docgen;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = Array.filter(yield* fs.readDirectory(directory, { recursive: true }), String.endsWith(".ts.md"));
  return yield* Effect.forEach(Array.sort(files, Order.String), (name) =>
    Effect.gen(function* () {
      const file = path.join(directory, name);
      const module = String.replace(/\.md$/, "")(name);
      const { document } = yield* read(file, yield* fs.readFileString(file), Front);
      const title = String.replace(/\.ts$/, "")(module);
      const tidy = tidied(module, document);
      return {
        part: "modules",
        group: path.dirname(title),
        file,
        path: `docs/modules/${title}/`,
        title,
        description: beginningOf(tidy),
        document: tidy,
      } satisfies Page;
    }),
  );
});
