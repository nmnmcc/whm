import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Number, Option, pipe, Record, Result, String } from "effect";

import { limitsOf } from "#domain/Files";
import { texts } from "#localization/catalogs/en/staff/index";
import { labelOf } from "#server/Modules";
import { decodeSettings } from "#server/Operation";
import { bundled } from "#server/plugins/Bundled";
import { brought } from "#server/plugins/Loader";
import * as Navigation from "#staff/Navigation";

const all = { permissions: ["all"], needsSecondStep: false } as const;
const everything = { projects: true };

/** Where the menu leads, as the manual says it, such as "Operations → Servers", or "Operations → Records → Sent mails". */
const places: ReadonlyArray<string> = Array.flatMap(Navigation.sectionsFor(all, everything), ({ area, pages }) =>
  Array.flatMap(pages, ({ beside, group, tag }) => {
    const place = `${texts.frame.areas[area]} → ${group === undefined ? texts.titles[tag] : texts.frame.groups[group]}`;
    return [
      place,
      ...Array.map(beside, (other) => `${place} → ${texts.titles[other.tag]}`),
      // What each log has is a view of the page that has all of them.
      ...(tag === "Log" ? Array.map(Record.values(texts.logs.views), (view) => `${place} → ${view}`) : []),
    ];
  }),
);

/** What is set up. The manual goes on from there to what a page calls a choice of its own. */
const settings: ReadonlyArray<string> = Array.flatMap(Navigation.setupFor(all, everything), ({ places: set }) =>
  Array.map(set, (place) => `${texts.frame.areas.setup} → ${Navigation.placeName(texts, place)}`),
);

describe("The manual", () => {
  layer(NodeServices.layer)((it) => {
    it.effect("names every way to pay that comes with wsctl, and no other", () =>
      Effect.gen(function* () {
        const index = yield* FileSystem.FileSystem.use((files) => files.readFileString("docs/index.md"));
        const [, listed = ""] = /\*\*It comes with these ways to pay:\*\*([^.]*(?:\.net[^.]*)*)\./.exec(index) ?? [];
        assert.sameMembers(
          Array.map(String.split(String.replace(/\s+/g, " ")(listed), /, | and /), String.trim),
          Array.filterMap(brought(bundled), ({ kind, label, name }) =>
            kind === "gateway" ? Result.succeed(labelOf(label, name, "en")) : Result.failVoid,
          ),
        );
      }),
    );

    it.effect("lets through uploads as large as those that wsctl takes, wherever it shows a web server", () =>
      Effect.gen(function* () {
        const guide = yield* FileSystem.FileSystem.use((files) => files.readFileString("docs/installation.md"));
        const sizes = Array.map(
          Array.fromIterable(String.matchAll(/client_max_body_size (\d+)m;/g)(guide)),
          ([, size]) => Number.Number(size),
        );
        const { downloads, messages } = limitsOf(yield* decodeSettings([]));
        // The text around the files takes a little too.
        const needed = Math.max(downloads.megabytes, messages.megabytes * messages.most) + 1;
        assert.isNotEmpty(sizes);
        assert.deepStrictEqual(Array.filter(sizes, Number.isLessThan(needed)), []);
      }),
    );

    it.effect("leads only to places that are in the menu", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const guides = yield* files.readDirectory("docs");
        const lost = yield* Effect.forEach(guides, (guide) =>
          Effect.map(files.readFileString(`docs/${guide}`), (text) =>
            pipe(
              Array.fromIterable(String.matchAll(/\*\*([^*]+ →\s[^*]+)\*\*/g)(text)),
              Array.map(([, path]) =>
                Option.getOrElse(Option.map(Option.fromUndefinedOr(path), String.replace(/\s+/g, " ")), () => ""),
              ),
              Array.filter(
                (path) =>
                  !Array.contains(places, path) &&
                  !Array.some(settings, (place) => path === place || String.startsWith(`${place} → `)(path)),
              ),
              Array.map((path) => `${guide}: ${path}`),
            ),
          ),
        );
        assert.deepStrictEqual(Array.flatten(lost), []);
      }),
    );
  });
});
