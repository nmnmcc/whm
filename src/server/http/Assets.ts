/**
 * The scripts and styles of the pages. A build has them all in `dist/client`,
 * under names that change with their content, and a manifest that tells which
 * source became which file. While wsctl is developed they come from Vite, whose
 * address is in `WSCTL_VITE_URL`.
 */
import { Array, Context, Effect, FileSystem, HashSet, Layer, Option, Path, pipe, Record, Schema, String } from "effect";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
  HttpStaticServer,
} from "effect/http";

import { Site } from "../Site.ts";
import * as Variables from "../Variables.ts";

const Chunk = Schema.Struct({
  file: Schema.String,
  css: Schema.optionalKey(Schema.Array(Schema.String)),
  imports: Schema.optionalKey(Schema.Array(Schema.String)),
});
export const Manifest = Schema.fromJsonString(Schema.Record(Schema.String, Chunk));
type Manifest = typeof Manifest.Type;

const tag = {
  module: (url: string) => `<script type="module" src="${url}"></script>`,
  preload: (url: string) => `<link rel="modulepreload" href="${url}">`,
  style: (url: string) => `<link rel="stylesheet" href="${url}">`,
};

const fromVite = (vite: URL) => {
  const at = (path: string) => new URL(path, vite).href;
  return (entry: string): string =>
    Array.join(
      [tag.style(at("src/style/index.css")), tag.module(at("@vite/client")), tag.module(at(`src/${entry}`))],
      "",
    );
};

/** The names of chunks together with those of all that they import. */
const closure = (manifest: Manifest, names: ReadonlyArray<string>): HashSet.HashSet<string> => {
  const visit = (found: HashSet.HashSet<string>, name: string): HashSet.HashSet<string> =>
    HashSet.has(found, name) ? found : Array.reduce(manifest[name]?.imports ?? [], HashSet.add(found, name), visit);
  return Array.reduce(names, HashSet.empty<string>(), visit);
};

/** The tags for a build whose files are below an address. */
export const fromBuild = (manifest: Manifest, { pathname }: URL) => {
  const sources = Record.keys(manifest);
  return (entry: string, isWanted: (source: string) => boolean): string => {
    const first = `src/${entry}`;
    const chunks = pipe(
      closure(manifest, [first, ...Array.filter(sources, isWanted)]),
      HashSet.remove(first),
      Array.fromIterable,
      Array.flatMap((name) => Array.fromOption(Record.get(manifest, name))),
    );
    const main = Array.fromOption(Record.get(manifest, first));
    const styles = Array.dedupe(Array.flatMap([...main, ...chunks], ({ css = [] }) => css));
    return Array.join(
      [
        ...Array.map(styles, (file) => tag.style(`${pathname}${file}`)),
        ...Array.map(main, ({ file }) => tag.module(`${pathname}${file}`)),
        ...Array.map(chunks, ({ file }) => tag.preload(`${pathname}${file}`)),
      ],
      "",
    );
  };
};

const directory = Effect.flatMap(Path.Path, (path) =>
  Effect.orDie(path.fromFileUrl(new URL("../../../dist/client/", import.meta.url))),
);

const manifestFile = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* directory, ".vite", "manifest.json");
});

/** Whether there is anything to load, be it built or from Vite. */
export const isBuilt = Effect.gen(function* () {
  if (Option.isSome(yield* Variables.viteUrl.config)) return true;
  const files = yield* FileSystem.FileSystem;
  return yield* Effect.orDie(files.exists(yield* manifestFile));
});

export class Assets extends Context.Service<
  Assets,
  {
    /**
     * The tags that load the script of a side of wsctl and its styles. The
     * modules that the page needs besides can be loaded along with it.
     */
    readonly tags: (entry: string, isWanted: (source: string) => boolean) => string;
    /** Where they come from, if it is not the site itself. */
    readonly vite: URL | null;
  }
>()("wsctl/server/http/Assets") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const vite = yield* Variables.viteUrl.config;
      if (Option.isSome(vite)) return Assets.of({ vite: vite.value, tags: fromVite(vite.value) });
      const files = yield* FileSystem.FileSystem;
      const text = yield* files.readFileString(yield* manifestFile);
      const { url } = yield* Site;
      return Assets.of({ vite: null, tags: fromBuild(yield* Schema.decodeEffect(Manifest)(text), url) });
    }),
  );
}

/** Whether who asks can read Brotli, as every browser can over a secure connection. */
const takesBrotli = (accepted = ""): boolean =>
  Array.some(
    String.split(",")(accepted),
    (coding) => /^\s*br\s*(;|$)/i.test(coding) && !/;\s*q=0(\.0*)?\s*$/i.test(coding),
  );

/**
 * Answers with the files of the build, and with those that it has compressed
 * for whoever takes them. A name never stands for another content, so browsers
 * need not ask twice.
 */
export const files = Layer.unwrap(
  Effect.gen(function* () {
    const { vite } = yield* Assets;
    if (vite !== null) return Layer.empty;
    const path = yield* Path.Path;
    const from = (folder: string) =>
      Effect.flatMap(directory, (build) =>
        HttpStaticServer.make({
          root: path.join(build, folder),
          index: undefined,
          cacheControl: "public, max-age=31536000, immutable",
        }),
      );
    const whole = yield* from("assets");
    const compressed = yield* from("br/assets");
    const answer = Effect.flatMap(HttpServerRequest.HttpServerRequest, ({ headers }) =>
      takesBrotli(headers["accept-encoding"])
        ? compressed.pipe(
            Effect.map(HttpServerResponse.setHeaders({ "content-encoding": "br", vary: "Accept-Encoding" })),
            Effect.catchTag("HttpServerError", () => whole),
          )
        : whole,
    );
    return HttpRouter.use((router) =>
      router.prefixed("/assets").add("GET", "/*", Effect.catch(answer, HttpServerRespondable.toResponse)),
    );
  }),
);
