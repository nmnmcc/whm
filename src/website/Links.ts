/** Follows every link of the finished site. One that leads nowhere ends the build. */
import { Array, Effect, FileSystem, HashMap, HashSet, Option, Path, pipe, Schema, String } from "effect";

import { repository, site } from "./Project.ts";

export class DeadLinks extends Schema.TaggedError<DeadLinks, { readonly brand: unique symbol }>()("DeadLinks", {
  links: Schema.Array(Schema.Struct({ page: Schema.String, link: Schema.String })),
}) {
  override get message(): string {
    return Array.join(
      Array.map(this.links, ({ link, page }) => `${page} links to ${link}, where nothing is`),
      "\n",
    );
  }
}

const values = (attribute: RegExp, html: string): ReadonlyArray<string> =>
  Array.dedupe(
    Array.map(Array.fromIterable(String.matchAll(attribute)(html)), ([, value = ""]) =>
      String.replaceAll("&amp;", "&")(value),
    ),
  );

/** Where a page leads, what it is made of, and the picture that stands for it elsewhere. */
const links = / (?:href|src|property="og:image" content)="([^"]*)"/g;

const source = `${repository}/blob/main/`;

export const check = Effect.fn("Links.check")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const all = yield* fs.readDirectory(directory, { recursive: true });
  const files = HashSet.fromIterable(all);
  // The demo is a program, whose pages the browser makes.
  const pages = Array.filter(all, (file) => String.endsWith(".html")(file) && !String.startsWith("demo/")(file));
  const texts = HashMap.fromIterable(
    yield* Effect.forEach(
      pages,
      (page) => Effect.map(fs.readFileString(path.join(directory, page)), (html) => [page, html] as const),
      { concurrency: 16 },
    ),
  );
  const places = HashMap.map(texts, (html) => HashSet.fromIterable(values(/ id="([^"]*)"/g, html)));

  const isThere = (page: string, link: string) => {
    const { hash, href, origin, pathname } = new URL(link, new URL(page, site));
    if (String.startsWith(source)(href)) return fs.exists(String.slice(source.length)(`${origin}${pathname}`));
    if (!String.startsWith(site.href)(href)) return Effect.succeed(true);
    const target = decodeURIComponent(String.slice(site.pathname.length)(pathname));
    const file = target === "" || String.endsWith("/")(target) ? `${target}index.html` : target;
    return Effect.succeed(
      HashSet.has(files, file) &&
        (hash === "" ||
          pipe(HashMap.get(places, file), Option.exists(HashSet.has(decodeURIComponent(String.slice(1)(hash)))))),
    );
  };

  const dead = yield* Effect.filter(
    Array.flatMap(HashMap.toEntries(texts), ([page, html]) =>
      Array.map(values(links, html), (link) => ({ page, link })),
    ),
    ({ link, page }) => Effect.map(isThere(page, link), (isAlive) => !isAlive),
    { concurrency: 16 },
  );
  yield* Effect.when(Effect.fail(new DeadLinks({ links: dead })), Effect.succeed(Array.isArrayNonEmpty(dead)));
});
