/** The site as a directory of files. Any host can serve them, below any path. */
import { Array, Effect, FileSystem, Path, Schema } from "effect";
import { OpenApi } from "effect/http-api";

import * as Demo from "#demo/Demo";
import { Api } from "#domain/api/Api";
import { drawn } from "#server/look/Monogram";
import { sheetOf, usual } from "#style/Colors";

import * as Colours from "./Colours.ts";
import * as Comparison from "./Comparison.ts";
import { guides } from "./Guides.ts";
import { Host } from "./Host.ts";
import { indices } from "./Indices.ts";
import { landings, missingPage } from "./Landing.ts";
import { check } from "./Links.ts";
import { manual } from "./Manual.ts";
import { modules } from "./Modules.ts";
import * as Pictures from "./Pictures.ts";
import { site } from "./Project.ts";
import * as Reference from "./Reference.ts";
import { index } from "./Search.ts";
import { fileOf, missing, render, type Sheet } from "./Sheet.ts";
import { classesOf, style } from "./Style.ts";

const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Tells search engines what there is. */
const sitemap = (sheets: ReadonlyArray<Sheet>): string =>
  Array.join(
    [
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
      ...Array.map(
        Array.filter(sheets, ({ path }) => path !== missing),
        ({ path }) => `<url><loc>${new URL(path, site).href}</loc></url>`,
      ),
      `</urlset>`,
    ],
    "",
  );

/** Everything but the demo and the pictures of it. */
export const pages = Effect.fn("Website.pages")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const results = yield* Comparison.latest;
  const own = [...(yield* guides), ...Reference.reference, ...(yield* modules)];
  const sheets = [
    ...landings(results),
    missingPage,
    ...manual([...own, ...indices(own)], yield* Colours.paint, {
      ...Comparison.views<never>(results),
      ...Reference.views<never>(),
    }),
  ];
  const files = yield* Effect.forEach(sheets, (sheet) =>
    Effect.map(render(sheet), (html) => ({ name: fileOf(sheet.path), html })),
  );

  const write = Effect.fnUntraced(function* (name: string, content: string) {
    const file = path.join(directory, name);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, content);
  });
  yield* Effect.forEach(files, ({ html, name }) => write(name, html), { concurrency: "unbounded", discard: true });
  yield* style(directory, classesOf(Array.map(files, ({ html }) => html)));
  yield* write("colors.css", sheetOf(usual));
  yield* write("icon.svg", drawn("wsctl"));
  yield* write("sitemap.xml", sitemap(sheets));
  yield* write("docs/api/openapi.json", yield* encode(OpenApi.fromApi(Api)));
  yield* index(directory);
});

export const make = Effect.fn("Website.make")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* pages(directory);
  yield* Demo.make(path.join(directory, "demo"));
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Where the files are is known only here, and the host is gone before anyone else needs it.
  yield* Effect.provide(Pictures.take(directory), Host.layer(directory, "/wsctl"));
  yield* check(directory);
});
