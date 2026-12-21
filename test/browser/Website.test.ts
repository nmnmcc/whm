/** The website without the demo, which has a test of its own. `docgen` runs the examples in the comments for it. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, FileSystem, Layer, String } from "effect";

import { Host } from "#website/Host";
import * as Links from "#website/Links";
import { site } from "#website/Project";
import * as Website from "#website/Website";

import { asked, browsers, listenTo, obstacles, opened, visitor, wide } from "./person.ts";

/** The folder that the pages are written to. */
class Pages extends Context.Service<Pages, string>()("Pages") {}

const host = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    yield* Website.pages(root);
    return Layer.merge(Host.layer(root, "/wsctl"), Layer.succeed(Pages, root));
  }),
).pipe(Layer.provideMerge(NodeServices.layer));

/** The demo and the pictures taken of it are made by the test of the demo. */
const isMadeElsewhere = ({ link, page }: { readonly link: string; readonly page: string }) => {
  const { pathname } = new URL(link, new URL(page, site));
  return Array.some(["demo/", "pictures/"], (folder) => String.startsWith(`${site.pathname}${folder}`)(pathname));
};

/** One page of each kind, and the first page in scripts and lengths of words that differ. */
const places = [
  "",
  "de/",
  "ja/",
  "docs/",
  "docs/billing/",
  "docs/performance/",
  "docs/api/reference/",
  "docs/api/reference/staff/staffQuotes/",
  "docs/modules/",
  "docs/modules/domain/Amount/",
  "404.html",
];

/** The pictures are made from the demo, which is not here. */
const blank = { contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg"/>` };

// The pages are made from every guide and every module, whose examples run, so their making grows with wsctl.
layer(host, { timeout: "10 minutes", excludeTestServices: true })("The website", (it) => {
  it.effect("can be read by everyone, on every screen, in light and in darkness", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const browser = yield* browsers;
      const found = yield* Effect.forEach(places, (place, index) =>
        Effect.gen(function* () {
          const colorScheme = index % 2 === 0 ? "light" : "dark";
          const page = yield* opened(yield* visitor(browser, { viewport: wide, colorScheme }));
          const problems = listenTo(page);
          yield* asked(() => page.route("**/pictures/**", (route) => route.fulfill(blank)));
          yield* asked(() => page.goto(`${url}/${place}`, { waitUntil: "networkidle" }));
          return [...problems, ...(yield* obstacles(page))];
        }).pipe(Effect.scoped, Effect.map(Array.map((problem) => `${place}: ${problem}`))),
      );
      assert.deepStrictEqual(Array.flatten(found), []);
    }),
  );

  it.effect("leads somewhere with every link", () =>
    Effect.gen(function* () {
      const dead = yield* Links.check(yield* Pages).pipe(
        Effect.as(Array.empty<Links.DeadLinks["links"][number]>()),
        Effect.catchTag("DeadLinks", ({ links }) => Effect.succeed(links)),
      );
      assert.deepStrictEqual(
        Array.filter(dead, (link) => !isMadeElsewhere(link)),
        [],
      );
    }),
  );

  it.effect("finds what someone looks for", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { viewport: wide }));
      // Below others, as the search has to find its own files from everywhere.
      yield* asked(() => page.goto(`${url}/docs/api/reference/`));
      yield* asked(() => page.getByRole("button", { name: /Search/u }).click());
      yield* asked(() => page.getByRole("searchbox").fill("late fee"));
      yield* asked(() => page.getByRole("dialog").getByRole("link", { name: "Billing" }).first().click());
      yield* asked(() => page.waitForURL(/\/wsctl\/docs\/billing\//u));
      assert.strictEqual(yield* asked(() => page.getByRole("heading", { level: 1 }).textContent()), "Billing");
    }),
  );
});
