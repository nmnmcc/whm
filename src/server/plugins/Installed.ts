/**
 * The plugins that the operator installs: npm packages, which `wsctl plugins
 * install` puts into `$WSCTL_DATA_DIR/plugins`, and directories, both named in
 * `WSCTL_PLUGINS`. Starting never downloads anything.
 */
import { findPackageJSON, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

import {
  Array,
  Config,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Predicate,
  Result,
  Schema,
  SemVer,
  SemVerRange,
  String,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import packageJson from "../../../package.json" with { type: "json" };
import * as Undici from "../modules/Undici.ts";
import * as Variables from "../Variables.ts";
import { bundled } from "./Bundled.ts";
import * as Loader from "./Loader.ts";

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
export const named = Config.map(Variables.plugins.config, Array.map(parse));

const directory = Effect.map(Effect.all([Variables.dataDirectory.config, Path.Path]), ([data, path]) =>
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
  return Result.match(SemVerRange.parse(range), {
    onFailure: ({ message }) =>
      Option.some(`It names the versions of @nmnmcc/wsctl that it works with wrong: ${message}`),
    onSuccess: (wanted) =>
      SemVerRange.matches(wanted, SemVer.parseUnsafe(packageJson.version))
        ? Option.none()
        : Option.some(`It wants @nmnmcc/wsctl ${range}, and this is ${packageJson.version}.`),
  });
};

/** Whether a specifier names a package or something of it. */
const isOf = (specifier: string, peer: string) => specifier === peer || String.startsWith(specifier, `${peer}/`);

/**
 * Lets every plugin import Effect, Drizzle and the plugin API as wsctl has
 * them, wherever it lies, so that there is one of each in the process.
 */
const shared = Effect.sync(() =>
  registerHooks({
    resolve: (specifier, context, next) =>
      Array.some(["effect", "drizzle-orm", "@nmnmcc/wsctl/plugin"], (peer) => isOf(specifier, peer))
        ? next(specifier, { ...context, parentURL: import.meta.url })
        : next(specifier, context),
  }),
);

/** Reads a plugin from its directory, or says why it cannot be. */
const read = (origin: string, root: string, source: Loader.Candidate["source"]) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const manifest = yield* files.readFileString(path.join(root, "package.json")).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest))),
      Effect.mapError(() => `It is not installed at ${root}. Run wsctl plugins install.`),
    );
    const failed = (problem: string): Loader.Candidate => ({
      source,
      origin,
      version: manifest.version,
      directory: root,
      exported: Result.fail(problem),
    });
    const problem = unfit(manifest);
    if (Option.isSome(problem)) return failed(problem.value);
    const file = path.join(root, entryOf(manifest));
    return yield* Effect.tryPromise({ try: () => import(pathToFileURL(file).href), catch: Loader.told }).pipe(
      Effect.map((module: unknown): Loader.Candidate => ({
        source,
        origin,
        version: manifest.version,
        directory: root,
        exported: Result.succeed(Predicate.hasProperty(module, "default") ? module.default : module),
      })),
      Effect.catch((cause) => Effect.succeed(failed(`Importing ${file} failed: ${cause}`))),
    );
  }).pipe(
    Effect.catch((problem) =>
      Effect.succeed<Loader.Candidate>({
        source,
        origin,
        version: "",
        directory: root,
        exported: Result.fail(problem),
      }),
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

/** The plugins that come with wsctl, with where Node.js finds them. */
export const bundledHere = Effect.forEach(bundled, (candidate) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const manifest = findPackageJSON(candidate.origin, import.meta.url);
    return manifest === undefined
      ? yield* Effect.die(`${candidate.origin}, which comes with wsctl, is not installed.`)
      : { ...candidate, directory: path.dirname(manifest) };
  }),
);

/** Every plugin: those that come with wsctl first, and then those that are installed. */
export const all = Effect.map(
  Effect.all([bundledHere, installed]),
  ([own, others]): ReadonlyArray<Loader.Candidate> => [...own, ...others],
);

/**
 * All of them, loaded. Every command that touches the installation loads them,
 * as whatever it does is ordered to be told to those that wait for it. They
 * reach only what the guard admits, whatever client they take.
 */
export const layer = Loader.layer(all).pipe(Layer.provide(Undici.guarded));

/** What pnpm has to know where plugins are installed: their peers are not, as they get those of wsctl. */
const settings = `autoInstallPeers: false
peerDependencyRules:
  ignoreMissing: ["*"]
`;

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
  yield* files.writeFileString(path.join(into, "pnpm-workspace.yaml"), settings);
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
