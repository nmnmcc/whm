/** What whoever runs wsctl sees of it in a browser: how it is set up, and what becomes of an open page after an update. */
import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Deferred, Effect, FileSystem, Layer, Number, Option, Path, Ref, Stream, String } from "effect";
import type { Page } from "playwright-core";

import { buildHeader } from "#domain/Build";

import * as TestDatabase from "../support/database.ts";
import { administrator, build, type Environment, release, run, serving, start, untouched } from "../support/program.ts";
import * as Smtp from "../support/smtp.ts";
import { asked, browsers, giveDevice, listenTo, obstacles, opened, visitor, wide } from "./person.ts";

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

/**
 * Does what a new installation lacks until customers can come, all in front of one page. Comes back with how much has to
 * be pressed and filled in for that.
 */
const takeFirstSteps = Effect.fnUntraced(function* (page: Page, mailPort: number) {
  const pressed = yield* Ref.make(0);
  const filled = yield* Ref.make(0);
  const front = page.locator("dialog[open]");
  const within = page.getByRole("list", { name: "First steps" }).or(front);
  const press = (role: "button" | "link", name: string) =>
    Effect.andThen(
      asked(() => within.getByRole(role, { name }).click()),
      Ref.update(pressed, Number.increment),
    );
  const choose = (name: string, choice: string) =>
    Effect.andThen(
      asked(() => page.getByRole("combobox", { name }).selectOption(choice)),
      Ref.update(filled, Number.increment),
    );
  const fill = (name: string, value: string) =>
    Effect.andThen(
      asked(() => front.locator(`[name="${name}"]`).fill(value)),
      Ref.update(filled, Number.increment),
    );
  /** What the next step asks for is there by itself, and everybody can use it. */
  const comes = Effect.fnUntraced(function* (title: string) {
    yield* asked(() => front.getByRole("heading", { name: title, exact: true }).waitFor());
    // What was saved is said below the page for a while, where the buttons are on a small screen.
    yield* asked(() => page.getByText("Saved", { exact: true }).waitFor({ state: "hidden" }));
    assert.deepStrictEqual(yield* obstacles(page), []);
    yield* asked(() => page.setViewportSize(wide));
  });

  yield* press("link", "Company");
  yield* comes("Company");
  yield* fill("companyEmail", "office@example.com");
  yield* press("button", "Save");
  yield* comes("Mails");
  yield* fill("address", "billing@example.com");
  yield* fill("service.smtp.hostname", "127.0.0.1");
  yield* choose("Encryption", "None");
  yield* fill("service.smtp.port", `${mailPort}`);
  yield* fill("secret", "secret");
  yield* press("button", "Save");
  yield* comes("Payment methods");
  yield* press("link", "Bank transfer");
  yield* comes("Payment methods");
  yield* fill("settings.holder", "Example Hosting");
  yield* fill("settings.account", "DE89 3704 0044 0532 0130 00");
  yield* press("button", "Save");
  yield* comes("New product");
  yield* fill("name.en", "Starter");
  yield* fill("place.name.en", "Web hosting");
  yield* fill("price", "9.90");
  yield* press("button", "Put on sale");
  yield* asked(() => page.getByText("No required steps open").waitFor());
  assert.strictEqual(new URL(page.url()).pathname, "/admin/first-steps");
  return { pressed: yield* Ref.get(pressed), filled: yield* Ref.get(filled) };
});

// Processes and browsers take real time.
layer(settled, { excludeTestServices: true })("A browser", (it) => {
  it.effect(
    "sets wsctl up by its link, sells something after the first steps, and goes on after an update with the next page from the new version",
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
        const env = {
          ...installed,
          WSCTL_URL: `http://localhost:${installed.WSCTL_PORT}`,
          WSCTL_REACHABLE_NETWORKS: "127.0.0.1/32",
        };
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
        const press = (name: string) => asked(() => page.getByRole("button", { name }).click());
        /** Every step can be used by everybody, on a small screen as well. */
        const isUsable = Effect.gen(function* () {
          assert.isEmpty(yield* obstacles(page));
          yield* asked(() => page.setViewportSize(wide));
        });
        yield* giveDevice(page);
        yield* fill("administrator.name", "Ada");
        yield* fill("administrator.email", administrator.email);
        yield* press("Continue");
        yield* asked(() => page.locator('main [name="companyName"]').waitFor());
        yield* isUsable;
        yield* fill("companyName", "Example Hosting");
        yield* asked(() => page.getByRole("combobox", { name: "Country or region" }).selectOption("Germany"));
        yield* fill("companyAddress.lines", "Unter den Linden 1");
        yield* fill("companyAddress.postcode", "10117");
        yield* fill("companyAddress.locality", "Berlin");
        // The country says with what one pays there. What was entered is still there for whoever has gone back meanwhile.
        const currency = page.getByRole("combobox", { name: "Currency" });
        assert.strictEqual(yield* asked(() => currency.inputValue()), "EUR");
        yield* press("Back");
        yield* asked(() => page.locator('main [name="administrator.name"]').fill("Ada Lovelace"));
        yield* press("Continue");
        assert.strictEqual(
          yield* asked(() => page.locator('main [name="companyName"]').inputValue()),
          "Example Hosting",
        );
        yield* fill("vatRate", "19");
        yield* press("Set up");
        yield* asked(() => page.locator("main li code").first().waitFor());
        yield* isUsable;
        yield* asked(() => page.getByRole("checkbox", { name: "Saved" }).check());
        yield* press("Done");
        yield* asked(() => page.getByRole("heading", { level: 1, name: "First steps" }).waitFor());
        // Nobody can do that twice.
        const late = yield* opened(yield* visitor(browser, { viewport: wide, locale: "en" }));
        yield* asked(() => late.goto(link));
        yield* asked(() => late.getByText("wsctl is set up").waitFor());

        // Nothing leads to the first steps by force.
        yield* Effect.forEach(["/admin/customers", "/admin/settings/company", "/admin/invoices"], (address) =>
          Effect.gen(function* () {
            yield* asked(() => page.goto(`${env.WSCTL_URL}${address}`, { waitUntil: "networkidle" }));
            yield* asked(() => page.locator("h1").waitFor());
            assert.strictEqual(new URL(page.url()).pathname, address);
          }),
        );
        yield* asked(() => page.goto(`${env.WSCTL_URL}/admin/first-steps`));
        const post = yield* Smtp.start();
        const { filled, pressed } = yield* takeFirstSteps(page, post.port);
        assert.isAtMost(filled, 12);
        // Two of them are there because no mail server on this machine speaks TLS.
        assert.isAtMost(pressed - 2, 8);
        assert.lengthOf(yield* post.proofs, 1);
        yield* asked(() => late.goto(`${env.WSCTL_URL}/store`));
        yield* asked(() => late.getByRole("link", { name: "Web hosting" }).first().click());
        yield* asked(() => late.getByRole("link", { name: "Starter" }).first().click());
        yield* asked(() => late.getByRole("button", { name: "Add to cart" }).waitFor());
        // Whoever sells no domains does not offer to register one either.
        assert.strictEqual(yield* asked(() => late.getByRole("radio").count()), 0);
        assert.strictEqual(yield* asked(() => late.getByRole("link", { name: "Find a domain" }).count()), 0);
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
        // It learns from the first answer of the API that there is a new version, so the list has to be there.
        yield* asked(() => page.locator("main .empty").waitFor());
        assert.includeMembers(got, yield* scriptsOf(old));
        assert.strictEqual(yield* version, first);

        yield* asked(() => page.getByRole("link", { name: "Sales", exact: true }).first().click());
        yield* asked(() => page.getByRole("heading", { level: 1, name: "Orders" }).waitFor());
        // The old version may still show that page for a moment, before the new one takes its place.
        yield* asked(() =>
          page.locator(`meta[name="${buildHeader}"]:not([content="${first}"])`).waitFor({ state: "attached" }),
        );
        assert.isEmpty(heard);
        assert.strictEqual((yield* files.readDirectory(path.join(env.WSCTL_DATA_DIR, "builds"))).length, 2);
      }),
    300_000,
  );
});
