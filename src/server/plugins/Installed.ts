/**
 * The plugins that the operator installs: npm packages, which `wsctl plugins
 * install` puts into `$WSCTL_DATA_DIR/plugins`, and directories, both named in
 * `WSCTL_PLUGINS`. Starting never downloads anything.
 */
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

import { Array, Config, Effect, FileSystem, Option, Path, Predicate, Result, Schema, String } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import semver from "semver";

import packageJson from "../../../package.json" with { type: "json" };
import { bundled } from "./Bundled.ts";
import { type Candidate, told } from "./Loader.ts";

/** A plugin as `WSCTL_PLUGINS` names it: a package with a version or range, or the absolute path of a directory. */
type Named =
  | { readonly _tag: "Package"; readonly name: string; readonly wanted: string }
  | { readonly _tag: "Directory"; readonly path: string };

const parse = (entry: string): Named =>
  String.startsWith(entry, "/")
    ? { _tag: "Directory", path: entry }
    : // A scope begins with @, so the version is after the last @ that is not the first letter.
      Option.match(
        Option.filter(String.lastIndexOf(entry, "@"), (at) => at > 0),
        {
          onNone: () => ({ _tag: "Package", name: entry, wanted: "latest" }),
          onSome: (at) => ({ _tag: "Package", name: String.slice(entry, 0, at), wanted: String.slice(entry, at + 1) }),
        },
      );

/** What the operator names, in that order. */
export const named = Config.String("WSCTL_PLUGINS").pipe(
  Config.withDefault(""),
  Config.map((list) =>
    Array.map(Array.filter(Array.map(String.split(list, ","), String.trim), String.isNonEmpty), parse),
  ),
);

const directory = Effect.map(Effect.all([Config.NonEmptyString("WSCTL_DATA_DIR"), Path.Path]), ([data, path]) =>
  path.join(data, "plugins"),
);

const Manifest = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  main: Schema.optionalKey(Schema.String),
  exports: Schema.optionalKey(Schema.Unknown),
  peerDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
type Manifest = typeof Manifest.Type;

/** The file that `import` of the package reads, from the field `exports` or else `main`. */
const entryOf = ({ exports, main }: Manifest): string => {
  const root = Predicate.isObject(exports) && "." in exports ? exports["."] : exports;
  if (Predicate.isString(root)) return root;
  if (Predicate.isObject(root)) {
    const chosen = "import" in root ? root["import"] : "default" in root ? root["default"] : undefined;
    if (Predicate.isString(chosen)) return chosen;
  }
  return main ?? "index.js";
};

/** Why the plugin does not fit this version of wsctl, if it does not. */
const unfit = ({ peerDependencies }: Manifest): Option.Option<string> => {
  const range = peerDependencies?.["@nmnmcc/wsctl"];
  if (range === undefined) return Option.some("It does not name @nmnmcc/wsctl among its peer dependencies.");
  return semver.satisfies(packageJson.version, range)
    ? Option.none()
    : Option.some(`It wants @nmnmcc/wsctl ${range}, and this is ${packageJson.version}.`);
};

/**
 * Lets every plugin import `effect` and the plugin API as wsctl has them,
 * wherever it lies, so that there is one Effect in the process.
 */
const shared = Effect.sync(() =>
  registerHooks({
    resolve: (specifier, context, next) =>
      specifier === "effect" ||
      String.startsWith(specifier, "effect/") ||
      String.startsWith(specifier, "@nmnmcc/wsctl/plugin")
        ? next(specifier, { ...context, parentURL: import.meta.url })
        : next(specifier, context),
  }),
);

/** Reads a plugin from its directory, or says why it cannot be. */
const read = (origin: string, root: string, source: Candidate["source"]) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const manifest = yield* files.readFileString(path.join(root, "package.json")).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest))),
      Effect.mapError(() => `It is not installed at ${root}. Run wsctl plugins install.`),
    );
    const failed = (problem: string): Candidate => ({
      source,
      origin,
      version: manifest.version,
      exported: Result.fail(problem),
    });
    const problem = unfit(manifest);
    if (Option.isSome(problem)) return failed(problem.value);
    const file = path.join(root, entryOf(manifest));
    return yield* Effect.tryPromise({ try: () => import(pathToFileURL(file).href), catch: told }).pipe(
      Effect.map((module: unknown): Candidate => ({
        source,
        origin,
        version: manifest.version,
        exported: Result.succeed(Predicate.hasProperty(module, "default") ? module.default : module),
      })),
      Effect.catch((cause) => Effect.succeed(failed(`Importing ${file} failed: ${cause}`))),
    );
  }).pipe(
    Effect.catch((problem) =>
      Effect.succeed<Candidate>({ source, origin, version: "", exported: Result.fail(problem) }),
    ),
  );

/** The plugins that are installed, in the order in which they are named. */
export const installed = Effect.gen(function* () {
  const wanted = yield* named;
  if (Array.isReadonlyArrayEmpty(wanted)) return [];
  yield* shared;
  const path = yield* Path.Path;
  const into = yield* directory;
  return yield* Effect.forEach(wanted, (plugin) =>
    plugin._tag === "Directory"
      ? read(plugin.path, plugin.path, "directory")
      : read(plugin.name, path.join(into, "node_modules", plugin.name), "npm"),
  );
});

/** Every plugin: those that come with wsctl first, and then those that are installed. */
export const all = Effect.map(installed, (others): ReadonlyArray<Candidate> => [...bundled, ...others]);

/**
 * Installs the npm packages that `WSCTL_PLUGINS` names, with a lockfile and
 * without running their scripts, and changes nothing else.
 */
export const install = Effect.gen(function* () {
  const packages = Array.filterMap(yield* named, (plugin) =>
    plugin._tag === "Package" ? Result.succeed(`${plugin.name}@${plugin.wanted}`) : Result.failVoid,
  );
  if (Array.isReadonlyArrayEmpty(packages)) return;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const into = yield* directory;
  yield* files.makeDirectory(into, { recursive: true });
  const manifest = path.join(into, "package.json");
  if (!(yield* files.exists(manifest))) {
    yield* files.writeFileString(manifest, `{ "private": true, "type": "module" }\n`);
  }
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* spawner
    .exitCode(
      ChildProcess.make("pnpm", ["add", "--ignore-scripts", "--dir", into, ...packages], {
        stdout: "inherit",
        stderr: "inherit",
      }),
    )
    .pipe(
      Effect.filterOrFail(
        (code) => code === 0,
        (code) => `pnpm ended with ${code}.`,
      ),
    );
});
