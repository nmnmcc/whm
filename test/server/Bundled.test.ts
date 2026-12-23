/** The plugins of others need to speak English only, but those that come with wsctl speak as it does. */
import { assert, it } from "@effect/vitest";
import { Array, Effect, Predicate, Record } from "effect";

import { Language } from "#domain/Language";
import { bundled } from "#server/plugins/Bundled";
import * as Loader from "#server/plugins/Loader";

/** Where there is a text, such as `panels.cpanel.label`. */
const placesIn = (texts: unknown): ReadonlyArray<string> =>
  Predicate.isReadonlyObject(texts)
    ? Array.flatMap(Record.toEntries<string, unknown>({ ...texts }), ([key, inner]) => {
        const below = placesIn(inner);
        return Array.isReadonlyArrayEmpty(below) ? [key] : Array.map(below, (place) => `${key}.${place}`);
      })
    : [];

it.effect("The plugins that come with wsctl say everything in every language", () =>
  Effect.gen(function* () {
    for (const { plugin } of yield* Loader.loadable(bundled)) {
      const wanted = placesIn(plugin.texts.en);
      assert.isAbove(wanted.length, 0, plugin.name);
      for (const language of Language.literals) {
        assert.sameMembers([...placesIn(plugin.texts[language])], [...wanted], `${plugin.name} in ${language}`);
      }
    }
  }),
);
