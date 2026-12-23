import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Option, pipe, String } from "effect";

import { texts } from "#localization/catalogs/en/staff/index";
import * as Navigation from "#staff/Navigation";

const all = { permissions: ["all"], needsSecondStep: false } as const;
const everything = { projects: true };

/** Where the menu leads, as the manual says it, such as "Operations → Servers", or "Operations → Records → Sent mails". */
const places: ReadonlyArray<string> = Array.flatMap(Navigation.sectionsFor(all, everything), ({ area, pages }) =>
  Array.flatMap(pages, ({ beside, group, tag }) => {
    const place = `${texts.frame.areas[area]} → ${group === undefined ? texts.titles[tag] : texts.frame.groups[group]}`;
    return [place, ...Array.map(beside, (other) => `${place} → ${texts.titles[other.tag]}`)];
  }),
);

/** What is set up. The manual goes on from there to what a page calls a choice of its own. */
const settings: ReadonlyArray<string> = Array.flatMap(Navigation.setupFor(all, everything), ({ places: set }) =>
  Array.map(set, (place) => `${texts.frame.areas.setup} → ${Navigation.placeName(texts, place)}`),
);

describe("The manual", () => {
  layer(NodeServices.layer)((it) => {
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
