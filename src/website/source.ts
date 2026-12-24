/**
 * Writes what the comments and the types of the source say as Markdown, a file for each module:
 * `node src/website/source.ts <directory>`. What was in the directory is gone then. To know the types takes about a
 * minute and some gigabytes, so a process of its own does it.
 */
import { Configuration, Domain, Parser, Printer } from "@effect/docgen";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Effect, FileSystem, Layer, Path, Schema, Stdio } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { fileAt, name, site } from "./Project.ts";

/** What another program can call. The rest is pages, words, the demo, this site, and what begins a process. */
const sources = [
  "src/**/*.ts",
  "!src/main.ts",
  "!src/{demo,website,components,customer,staff,entrance}/**",
  "!src/localization/catalogs/**",
  "!src/server/database/schema/**",
  "!src/server/documents/worker.ts",
  "!src/server/http/**",
];

const Project = Schema.fromJsonString(Schema.Struct({ compilerOptions: Schema.Record(Schema.String, Schema.Unknown) }));

/** How the compiler sees the source. */
const compilerOptions = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const shown = yield* spawner.string(ChildProcess.make("pnpm", ["exec", "tsc", "--showConfig"]));
  return (yield* Schema.decodeEffect(Project)(shown)).compilerOptions;
});

/** `docgen` wants to be told all of this. Of what is used of it here, only the options and the links make a difference. */
const configuration = Effect.map(compilerOptions, (parseCompilerOptions) =>
  Configuration.Configuration.of({
    projectName: name,
    projectHomepage: site.href,
    srcLink: fileAt("src/"),
    srcDir: "src",
    outDir: "",
    theme: Configuration.DEFAULT_THEME,
    enableSearch: false,
    enforceDescriptions: false,
    enforceExamples: false,
    enforceVersion: false,
    tscExecutable: "tsc",
    runExamples: false,
    exclude: [],
    parseCompilerOptions,
    examplesCompilerOptions: {},
  }),
);

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { args } = yield* Stdio.Stdio;
  const [directory] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  const usual = yield* configuration;
  const files = Array.map(yield* fs.glob(sources), (file) => new Domain.File(file, ""));
  const modules = yield* Effect.provideService(Parser.parseFiles(files), Configuration.Configuration, usual);
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* Effect.forEach(
    modules,
    Effect.fnUntraced(function* (module) {
      const file = path.join(...module.path);
      const written = path.join(directory, `${path.relative("src", file)}.md`);
      const words = yield* Effect.provideService(Printer.printModule(module), Configuration.Configuration, {
        ...usual,
        // It links to files by their names alone.
        srcLink: fileAt(`${path.dirname(file)}/`),
      });
      yield* fs.makeDirectory(path.dirname(written), { recursive: true });
      yield* fs.writeFileString(written, words);
    }),
    { discard: true },
  );
}).pipe(Effect.provide(Layer.merge(NodeServices.layer, Domain.Process.layer)), NodeRuntime.runMain);
