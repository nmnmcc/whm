/** Writes a plugin for someone to go on from: a package that compiles, passes its own tests, and loads. */
import { Effect, FileSystem, flow, Path, Record, Schema, String } from "effect";

import type { ModuleName } from "#domain/Modules";

import packageJson from "../../../package.json" with { type: "json" };

/** What a new plugin brings. There is a template for each. */
export const kinds = ["authority", "gateway", "panel", "registrar"] as const;
export type Kind = (typeof kinds)[number];

const Dependencies = Schema.Record(Schema.String, Schema.String);

const Needed = Schema.fromJsonString(Schema.Struct({ devDependencies: Dependencies, peerDependencies: Dependencies }));
/** All of a `package.json`, whose order stays as it is. */
const Manifest = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json), { space: 2 });

const Versioned = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

/**
 * Makes a plugin in a new folder of its name, and answers with where that is.
 * It is developed with the wsctl that made it and the packages of that, so
 * nothing has to be fetched, and there is one Effect in its tests.
 */
export const make = Effect.fn("Scaffold.make")(function* (name: ModuleName, kind: Kind, parent: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const own = path.join(import.meta.dirname, "../../..");
  const template = path.join(own, "plugins/templates", kind);
  const into = path.join(parent, name);

  const rooted = (dependency: string) =>
    dependency === packageJson.name ? own : path.join(own, "node_modules", dependency);
  const rangeOf = (dependency: string) =>
    files.readFileString(path.join(rooted(dependency), "package.json")).pipe(
      Effect.flatMap(Schema.decodeEffect(Versioned)),
      Effect.map(({ version }) => `^${version}`),
    );
  const withDependencies = Effect.fnUntraced(function* (text: string) {
    const { devDependencies, peerDependencies } = yield* Schema.decodeEffect(Needed)(text);
    return yield* Schema.encodeEffect(Manifest)({
      ...(yield* Schema.decodeEffect(Manifest)(text)),
      devDependencies: Record.map(devDependencies, (_, dependency) => `link:${rooted(dependency)}`),
      peerDependencies: yield* Effect.all(Record.map(peerDependencies, (_, dependency) => rangeOf(dependency))),
    });
  });
  const renamed = flow(
    String.replaceAll("acme", name),
    String.replaceAll("Acme", String.capitalize(String.replaceAll(name, "-", " "))),
  );

  yield* files.makeDirectory(into);
  yield* Effect.forEach(
    yield* files.glob(["*.json", "{src,test}/**/*.ts"], { root: template }),
    Effect.fnUntraced(function* (file) {
      const text = renamed(yield* files.readFileString(path.join(template, file)));
      const to = path.join(into, file);
      yield* files.makeDirectory(path.dirname(to), { recursive: true });
      yield* files.writeFileString(to, file === "package.json" ? `${yield* withDependencies(text)}\n` : text);
    }),
    { discard: true },
  );
  return into;
});
