/** A page preloads what it runs, and nothing else: whatever a browser fetches for nothing, somebody waits for. */
import { NodeServices } from "@effect/platform-node";
import { assert, it, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, String } from "effect";

import { fromBuild } from "#server/http/Assets";

const sides = ["customer", "staff"] as const;

const chunk = (file: string, imports: ReadonlyArray<string> = []) => ({ file, imports });

it("loads the pages of its own side only, although both have pages of the same name", () => {
  const tags = fromBuild(
    {
      "src/customer/main.ts": chunk("main.js"),
      "src/customer/pages/entrance/SignIn.ts": chunk("theirs.js"),
      "src/staff/pages/entrance/SignIn.ts": chunk("staffs.js", ["src/staff/Records.ts"]),
      "src/staff/Records.ts": chunk("records.js"),
      "src/localization/catalogs/de/customer/index.ts": chunk("german.js"),
      "src/localization/catalogs/en/customer/index.ts": chunk("english.js"),
    },
    new URL("https://example.com/billing/"),
  ).tags({ side: "customer", page: "SignIn", language: "de" });
  const loaded = Array.map(Array.fromIterable(String.matchAll(/\w+\.js/gu)(tags)), ([file]) => file);
  assert.deepStrictEqual(Array.sort(loaded, String.Order), ["german.js", "main.js", "theirs.js"]);
});

layer(NodeServices.layer)("The page of a route", (test) => {
  test.effect.each(sides)("of the %s side is in the only file that has its name, so that it is found", (side) =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const root = `${import.meta.dirname}/../../src/${side}`;
      const pages = yield* files.readFileString(`${root}/Pages.ts`);
      const declared = Array.fromIterable(
        String.matchAll(/Component\.lazy\(\s*"(\w+)",\s*\(\)\s*=>\s*import\(\s*"\.\/(pages\/[\w/]+\.ts)"/gu)(pages),
      );
      assert.isAbove(declared.length, 50);
      const found = yield* files.readDirectory(`${root}/pages`, { recursive: true });
      assert.deepStrictEqual(
        Array.filter(
          Array.map(declared, ([, route, file]) => ({
            route,
            file,
            named: Array.filter(found, (other) => String.endsWith(`/${route}.ts`)(other)),
          })),
          ({ file, named }) => named.length !== 1 || `pages/${named[0]}` !== file,
        ),
        [],
      );
    }),
  );
});
