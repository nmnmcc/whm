/**
 * The scripts and styles of the pages. A build has them all in `dist/client`,
 * under names that change with their content, and a manifest that tells which
 * source became which file. While wsctl is developed they come from Vite, whose
 * address is in `WSCTL_VITE_URL`.
 *
 * Pages stay open while another version takes over, and ask for scripts of
 * their own version then. So each build is kept in `WSCTL_DATA_DIR/builds` for
 * those that come after it, and every answer names the build that it is from.
 */
import {
  Array,
  Context,
  DateTime,
  Effect,
  FileSystem,
  HashSet,
  Layer,
  Option,
  Order,
  Path,
  pipe,
  Record,
  Schema,
  String,
} from "effect";
import { Digest } from "effect/crypto";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
  HttpStaticServer,
} from "effect/http";

import { buildHeader } from "#domain/Build";
import type { Language } from "#domain/Language";

import { Site } from "../Site.ts";
import * as Variables from "../Variables.ts";

const Chunk = Schema.Struct({
  file: Schema.String,
  css: Schema.optionalKey(Schema.Array(Schema.String)),
  imports: Schema.optionalKey(Schema.Array(Schema.String)),
});
export const Manifest = Schema.fromJsonString(Schema.Record(Schema.String, Chunk));
type Manifest = typeof Manifest.Type;

/** What a page runs before it shows anything. */
const early = "src/components/Early.ts";

const tag = {
  early: (url: string) => `<script src="${url}"></script>`,
  module: (url: string) => `<script type="module" src="${url}"></script>`,
  preload: (url: string) => `<link rel="modulepreload" href="${url}">`,
  style: (url: string) => `<link rel="stylesheet" href="${url}">`,
};

interface Tags {
  /** The tags that load the script of a side of wsctl and its styles, and along with them what a page needs besides. */
  readonly tags: (wanted: Wanted) => string;
  /** Those that load the styles alone, for a page on which nothing runs. */
  readonly styles: (wanted: Wanted) => string;
}

const fromVite = (vite: URL): Tags => {
  const at = (path: string) => new URL(path, vite).href;
  const style = tag.style(at("src/style/index.css"));
  return {
    tags: ({ side }) =>
      Array.join(
        [
          // Vite makes a module of every script, and those run in their order.
          tag.module(at(early)),
          style,
          tag.module(at("@vite/client")),
          tag.module(at(`src/${side}/main.ts`)),
        ],
        "",
      ),
    styles: () => style,
  };
};

/** The names of chunks together with those of all that they import. */
const closure = (manifest: Manifest, names: ReadonlyArray<string>): HashSet.HashSet<string> => {
  const visit = (found: HashSet.HashSet<string>, name: string): HashSet.HashSet<string> =>
    HashSet.has(found, name) ? found : Array.reduce(manifest[name]?.imports ?? [], HashSet.add(found, name), visit);
  return Array.reduce(names, HashSet.empty<string>(), visit);
};

/** A page that somebody is about to see: of which side, which one, and in which language. */
export interface Wanted {
  readonly side: "customer" | "staff";
  readonly page: string;
  readonly language: Language;
}

/**
 * Whether a module is one that only this page needs: its own, which is the one of its side that has its name, or the
 * texts of its side in its language.
 */
const isOfPage =
  ({ language, page, side }: Wanted) =>
  (source: string): boolean =>
    (String.startsWith(`src/${side}/pages/`)(source) && String.endsWith(`/${page}.ts`)(source)) ||
    String.endsWith(`/${language}/${side}/index.ts`)(source);

/** The tags for a build whose files are below an address. */
export const fromBuild = (manifest: Manifest, { pathname }: URL): Tags => {
  const sources = Record.keys(manifest);
  const partsOf = (wanted: Wanted) => {
    const first = `src/${wanted.side}/main.ts`;
    const chunks = pipe(
      closure(manifest, [first, ...Array.filter(sources, isOfPage(wanted))]),
      HashSet.remove(first),
      Array.fromIterable,
      Array.flatMap((name) => Array.fromOption(Record.get(manifest, name))),
    );
    const main = Array.fromOption(Record.get(manifest, first));
    const css = Array.dedupe(Array.flatMap([...main, ...chunks], ({ css: own = [] }) => own));
    return { main, chunks, styles: Array.map(css, (file) => tag.style(`${pathname}${file}`)) };
  };
  return {
    tags: (wanted) => {
      const { chunks, main, styles } = partsOf(wanted);
      return Array.join(
        [
          // It would wait for the styles if they came first.
          ...Array.map(Array.fromOption(Record.get(manifest, early)), ({ file }) => tag.early(`${pathname}${file}`)),
          ...styles,
          ...Array.map(main, ({ file }) => tag.module(`${pathname}${file}`)),
          ...Array.map(chunks, ({ file }) => tag.preload(`${pathname}${file}`)),
        ],
        "",
      );
    },
    styles: (wanted) => Array.join(partsOf(wanted).styles, ""),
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
  Tags & {
    /** What tells this build from others, if there is one. */
    readonly build: string | null;
    /** Where they come from, if it is not the site itself. */
    readonly vite: URL | null;
  }
>()("wsctl/server/http/Assets") {
  /** For whoever only reads what a page says. */
  static readonly none = Layer.succeed(this, { vite: null, build: null, tags: () => "", styles: () => "" });
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const vite = yield* Variables.viteUrl.config;
      if (Option.isSome(vite)) return Assets.of({ vite: vite.value, build: null, ...fromVite(vite.value) });
      const files = yield* FileSystem.FileSystem;
      const text = yield* files.readFileString(yield* manifestFile);
      const { url } = yield* Site;
      const { styles, tags } = fromBuild(yield* Schema.decodeEffect(Manifest)(text), url);
      // Every file has a name of its content, and the manifest has all of them.
      const digest = yield* Digest.Digest;
      const build = String.slice(0, 16)(yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(text)));
      return Assets.of({
        vite: null,
        build,
        styles,
        tags: (wanted) => `<meta name="${buildHeader}" content="${build}">${tags(wanted)}`,
      });
    }),
  );
}

/** Whether who asks can read Brotli, as every browser can over a secure connection. */
const takesBrotli = (accepted = ""): boolean =>
  Array.some(
    String.split(",")(accepted),
    (coding) => /^\s*br\s*(;|$)/i.test(coding) && !/;\s*q=0(\.0*)?\s*$/i.test(coding),
  );

const buildsDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* Variables.dataDirectory.config, "builds");
});

/** So many builds are kept, with the one that is served. */
const mostKept = 4;

/** Puts the build where those that come after it find it, and removes the oldest ones. */
const keep = Effect.fnUntraced(function* (build: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [own, builds, now] = yield* Effect.all([directory, buildsDirectory, DateTime.now]);
  const place = path.join(builds, build);
  if (!(yield* files.exists(place))) {
    yield* files.makeDirectory(builds, { recursive: true, mode: 0o700 });
    // It is there as a whole or not at all.
    const unfinished = yield* files.makeTempDirectoryScoped({ directory: builds, prefix: "." });
    const copy = path.join(unfinished, build);
    yield* files.copy(own, copy);
    yield* files.rename(copy, place);
  }
  const { epochMilliseconds } = now;
  yield* files.utimes(place, epochMilliseconds / 1000, epochMilliseconds / 1000);
  const kept = yield* Effect.forEach(yield* files.readDirectory(builds), (name) =>
    Effect.map(files.stat(path.join(builds, name)), ({ mtime }) => ({
      name,
      servedAt: Option.match(mtime, { onNone: () => 0, onSome: (date) => date.getTime() }),
    })),
  );
  const oldest = Array.drop(
    Array.sort(
      kept,
      Order.mapInput(Order.flip(Order.Number), ({ servedAt }: { readonly servedAt: number }) => servedAt),
    ),
    mostKept,
  );
  yield* Effect.forEach(oldest, ({ name }) => files.remove(path.join(builds, name), { recursive: true, force: true }), {
    discard: true,
  });
}, Effect.scoped);

/**
 * Answers with the files of the build, and with those that it has compressed
 * for whoever takes them. A name never stands for another content, so browsers
 * need not ask twice. What another build had is looked for among those that
 * are kept.
 */
export const files = Layer.unwrap(
  Effect.gen(function* () {
    const { build } = yield* Assets;
    if (build === null) return Layer.empty;
    const system = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const [own, builds] = yield* Effect.all([directory, buildsDirectory]);
    yield* keep(build).pipe(
      // Pages of this version may have to be loaded anew after the next update then, and nothing worse.
      Effect.catchTag("PlatformError", (error) => Effect.logWarning("The build could not be kept", error)),
    );
    const from = (place: string, folder: string) =>
      HttpStaticServer.make({
        root: path.join(place, folder),
        index: undefined,
        cacheControl: "public, max-age=31536000, immutable",
      });
    /** The first answer that there is in any build. Another version may have come or gone since the last time. */
    const found = (folder: string) =>
      Effect.map(
        from(own, folder),
        Effect.catchTag("HttpServerError", (missing) =>
          Effect.orElseSucceed(system.readDirectory(builds), () => []).pipe(
            Effect.flatMap((names) =>
              Effect.firstSuccessOf([
                ...Array.map(names, (name) => Effect.flatten(from(path.join(builds, name), folder))),
                Effect.fail(missing),
              ]),
            ),
            Effect.mapError(() => missing),
          ),
        ),
      );
    const whole = yield* found("assets");
    const compressed = yield* found("br/assets");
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
