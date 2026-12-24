/** The pages of the manual about the source, as `docgen` has read it: each module with what it exports. */
import { Array, Effect, FileSystem, Option, Order, Path, Schema, String } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { Markdown } from "effect/ui/html";
import { format } from "oxfmt";

import { textOf } from "#domain/Markdown";

import { beginningOf, type Page } from "./Page.ts";
import * as Reading from "./Reading.ts";

/** Where `source.ts` writes. */
const directory = "dist/modules";

/** Where the examples are tried: inside of the project, so that they can import what they show. */
const trials = "dist/examples";

const isNamed = (block: Markdown.Block | undefined, name: RegExp): boolean =>
  block?._tag === "Heading" && name.test(textOf(block.content));

/** Types and examples. */
const isProgram = (block: Markdown.Block): block is Extract<Markdown.Block, { readonly _tag: "CodeBlock" }> =>
  block._tag === "CodeBlock" && Option.contains(block.language, "ts");

/** What `docgen` writes before the type of an export. */
const isSignature = (block: Markdown.Block | undefined): boolean =>
  block?._tag === "Paragraph" && textOf(block.content) === "Signature";

/**
 * Breaks code into lines, as the compiler writes a type on one, however long it is. What stands for a member of a class
 * is no program by itself, and stays as it is.
 */
const formatted = (block: Markdown.Block): Effect.Effect<Markdown.Block> =>
  isProgram(block)
    ? Effect.map(
        Effect.promise(() => format("code.ts", block.value, { semi: false, trailingComma: "none", printWidth: 120 })),
        ({ code, errors }) => (Array.isReadonlyArrayEmpty(errors) ? { ...block, value: String.trimEnd(code) } : block),
      )
    : Effect.succeed(block);

/** Leaves out what the page shows in its own way, and what no module here has, which are categories. */
const tidied = Effect.fnUntraced(function* ({ blocks }: Markdown.Document) {
  const shown = Array.filter(
    blocks,
    (block) => !((block._tag === "Heading" && block.level === 1) || isNamed(block, / overview$/) || isSignature(block)),
  );
  return { blocks: yield* Effect.forEach(shown, formatted, { concurrency: "unbounded" }) };
});

/** A comment or an example of the source is wrong. What was run has said which. */
export class NotDocumented extends Schema.TaggedError<NotDocumented, { readonly brand: unique symbol }>()(
  "NotDocumented",
  { code: Schema.Int },
) {}

const run = Effect.fnUntraced(function* (program: string, ...args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(ChildProcess.make(program, args, { stdout: "inherit", stderr: "inherit" }));
  yield* Effect.when(Effect.fail(new NotDocumented({ code })), Effect.succeed(code !== 0));
});

/** A program in a comment, which checks by itself that what it shows is true. */
interface Example {
  readonly name: string;
  readonly code: string;
}

const examplesIn = (module: string, { blocks }: Markdown.Document): ReadonlyArray<Example> =>
  Array.map(
    Array.flatMap(blocks, (block, index) => (isProgram(block) && !isSignature(blocks[index - 1]) ? [block.value] : [])),
    (code, index) => ({ name: `${String.replaceAll("/", "-")(module)}-${index + 1}.ts`, code }),
  );

/** Compiles the examples as strictly as the source, and runs them. */
export const tryOut = Effect.fn("Modules.tryOut")(function* (examples: ReadonlyArray<Example>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const all = Array.map(examples, ({ name }) => `import "./${name}";`);
  yield* fs.remove(trials, { recursive: true, force: true });
  yield* fs.makeDirectory(trials, { recursive: true });
  yield* Effect.forEach(
    [
      ...examples,
      { name: "index.ts", code: Array.join(all, "\n") },
      { name: "tsconfig.json", code: `{ "extends": "../../tsconfig.json", "include": ["*.ts"] }` },
    ],
    ({ code, name }) => fs.writeFileString(path.join(trials, name), code),
    { concurrency: "unbounded", discard: true },
  );
  yield* run("pnpm", "exec", "tsc", "--project", trials);
  yield* run("node", path.join(trials, "index.ts"));
});

/** Has the source read, and answers with the page of each module and with all examples. */
export const modules = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* run("node", yield* path.fromFileUrl(new URL("source.ts", import.meta.url)), directory);
  const files = Array.filter(yield* fs.readDirectory(directory, { recursive: true }), String.endsWith(".md"));
  const read = yield* Effect.forEach(Array.sort(files, Order.String), (name) =>
    Effect.gen(function* () {
      const file = path.join(directory, name);
      const module = String.replace(/\.md$/, "")(name);
      const { document } = yield* Reading.read(file, yield* fs.readFileString(file), Schema.Struct({}));
      const title = String.replace(/\.ts$/, "")(module);
      const tidy = yield* tidied(document);
      const page: Page = {
        part: "modules",
        group: path.dirname(title),
        file,
        path: `docs/modules/${title}/`,
        title,
        description: beginningOf(tidy),
        document: tidy,
      };
      return { page, examples: examplesIn(module, document) };
    }),
  );
  return {
    pages: Array.map(read, ({ page }) => page),
    examples: Array.flatMap(read, ({ examples }) => examples),
  };
});
