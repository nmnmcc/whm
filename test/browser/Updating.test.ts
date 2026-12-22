/** What whoever runs wsctl sees of it in a browser: how it is set up, and what becomes of an open page after an update. */
import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Deferred, Effect, FileSystem, Layer, Option, Path, Stream, String } from "effect";

import { buildHeader } from "#domain/Build";

import * as TestDatabase from "../support/database.ts";
import { administrator, build, type Environment, release, run, serving, start, untouched } from "../support/program.ts";
import { asked, browsers, listenTo, obstacles, opened, visitor, wide } from "./person.ts";

const settled = Layer.mergeAll(NodeServices.layer, NodeHttpClient.layerFetch, TestDatabase.copying);

/** Serves what nobody has set up yet, and comes back with the link that it writes for that. */
const servingNew = Effect.fnUntraced(function* (env: Environment, directory: string) {
  const running = yield* start(["serve"], env, directory);
  const link = yield* Deferred.make<string>();
  yield* Effect.forkScoped(
    running.stdout.pipe(
      Stream.decodeText,
      Stream.splitLines,
      Stream.runForEach((line) =>
        Option.match(Array.findFirst(String.split(line, " "), String.includes("/admin/installation/")), {
          onNone: () => Effect.void,
          onSome: (found) => Deferred.succeed(link, found),
        }),
      ),
    ),
  );
  return { link: yield* Deferred.await(link), end: running.exitCode };
});

// Processes and browsers take real time.
layer(settled, { excludeTestServices: true })("A browser", (it) => {
  it.effect(
    "sets wsctl up by its link, goes on after an update, and gets the next page from the new version",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const old = yield* release("1.0.0");
        const next = yield* release("1.1.0", {
          migrations: { "29990101000000_nicknames": "alter table admins add column nickname text;" },
          source: { "src/components/Page.ts": "\nglobalThis.isNext = true;\n" },
        });
        yield* build(old);
        yield* build(next);
        const { WSCTL_VITE_URL: _, ...installed } = yield* untouched;
        const env = { ...installed, WSCTL_URL: `http://localhost:${installed.WSCTL_PORT}` };
        assert.strictEqual((yield* run(["migrate"], env, old)).code, 0);
        const { end, link } = yield* servingNew(env, old);

        const browser = yield* browsers;
        const page = yield* opened(yield* visitor(browser, { viewport: wide, locale: "en" }));
        yield* asked(() => page.goto(link));
        assert.isEmpty(yield* obstacles(page));
        yield* asked(() => page.setViewportSize(wide));
        const heard = listenTo(page);
        const version = asked(() => page.locator(`meta[name="${buildHeader}"]`).getAttribute("content"));
        yield* asked(() => page.goto(link));
        const fill = (name: string, value: string) => asked(() => page.locator(`main [name="${name}"]`).fill(value));
        yield* fill("companyName", "Example Hosting");
        yield* asked(() => page.getByRole("combobox", { name: "Country or region" }).click());
        yield* asked(() => page.getByRole("option", { name: "Germany" }).click());
        yield* fill("companyAddress.lines", "Unter den Linden 1");
        yield* fill("companyAddress.postcode", "10117");
        yield* fill("companyAddress.locality", "Berlin");
        yield* fill("currency", "eur");
        yield* fill("admin.name", "Ada");
        yield* fill("admin.email", administrator.email);
        yield* fill("admin.password", administrator.password);
        yield* asked(() => page.getByRole("button", { name: "Set up" }).click());
        yield* asked(() => page.getByRole("heading", { level: 1, name: "First steps" }).waitFor());
        // Nobody can do that twice.
        const late = yield* opened(yield* visitor(browser, { viewport: wide, locale: "en" }));
        yield* asked(() => late.goto(link));
        yield* asked(() => late.getByText("This link has expired or was already used.").waitFor());
        const first = yield* version;

        assert.strictEqual((yield* run(["migrate"], env, next)).code, 0);
        assert.strictEqual(yield* end, 78);
        yield* serving(env, next);

        // The new version has none of the scripts for this page under the name by which the old one asks for them.
        const scriptsOf = (directory: string) =>
          Effect.map(files.readDirectory(path.join(directory, "dist", "client", "assets")), (names) =>
            Array.filter(names, (name) => /^Customers-.*\.js$/.test(name)),
          );
        assert.isEmpty(Array.intersection(yield* scriptsOf(old), yield* scriptsOf(next)));
        const got = Array.empty<string>();
        page.on("response", (response) => got.push(path.basename(new URL(response.url()).pathname)));
        yield* asked(() => page.getByRole("link", { name: "Customers", exact: true }).first().click());
        yield* asked(() => page.getByRole("heading", { level: 1, name: "Customers" }).waitFor());
        assert.includeMembers(got, yield* scriptsOf(old));
        assert.strictEqual(yield* version, first);

        yield* asked(() => page.getByRole("link", { name: "Sales", exact: true }).first().click());
        yield* asked(() => page.getByRole("heading", { level: 1, name: "Orders" }).waitFor());
        assert.notStrictEqual(yield* version, first);
        assert.isEmpty(heard);
        assert.strictEqual((yield* files.readDirectory(path.join(env.WSCTL_DATA_DIR, "builds"))).length, 2);
      }),
    300_000,
  );
});
