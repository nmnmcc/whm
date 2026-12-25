/** How staff write news: from what it tells of to the day on which readers find it. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { Installation } from "./installation.ts";
import { asked, browsers, entryIn, listenTo, opened, visitor, wide } from "./person.ts";
import { at, looks, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The news", (it) => {
  it.effect("of a product begins on its page, and is published when it goes on sale", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const looksRight = looks(page, problems);
      const main = page.getByRole("main");
      const press = (name: string) => asked(() => main.getByRole("button", { name, exact: true }).first().click());
      const fill = (label: string, text: string) =>
        asked(() => main.getByRole("textbox", { name: label, exact: true }).first().fill(text));
      const menu = asked(() => main.getByRole("button", { name: "More actions" }).first().click());
      const state = (text: string) => asked(() => main.getByText(text, { exact: true }).first().waitFor());
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at("/admin/products"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Shop", exact: true }).first().click());
      yield* asked(() => page.waitForURL(/products\/[0-9a-f-]{36}$/u));
      const product = page.url();
      yield* menu;
      yield* asked(() => entryIn(page, "New announcement").click());
      yield* asked(() => page.waitForURL(/announcements\/new/u));
      const together = main.getByLabel("Publish when the product goes on sale");
      assert.isTrue(yield* asked(() => together.isChecked()));
      yield* looksRight;

      // What is written in one language stays while another one is written.
      yield* fill("Title", "A plan for online shops");
      yield* fill("Text", "It has a backup every hour.");
      yield* asked(() => main.getByRole("link", { name: "Deutsch" }).click());
      yield* fill("Title", "Ein Tarif für Onlineshops");
      yield* fill("Text", "Er hat stündlich eine Sicherung.");
      yield* press("Save");
      yield* asked(() => page.waitForURL(/announcements\/[0-9a-f-]{36}$/u));
      yield* state("Draft");
      yield* looksRight;
      const address = page.url();
      const { url } = yield* Installation;
      const guest = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const headlines = asked(() => guest.goto(at("/news"), { waitUntil: "networkidle" })).pipe(
        Effect.andThen(asked(() => guest.getByRole("main").innerText())),
      );
      assert.notInclude(yield* headlines, "A plan for online shops");

      yield* asked(() => page.goto(product, { waitUntil: "networkidle" }));
      yield* press("Put on sale");
      yield* asked(() => main.getByRole("button", { name: "Put on sale" }).waitFor({ state: "detached" }));
      assert.include(yield* headlines, "A plan for online shops");
      yield* asked(() => guest.getByRole("link", { name: "A plan for online shops" }).click());
      yield* asked(() => guest.getByText("It has a backup every hour.").waitFor());
      yield* asked(() => guest.waitForLoadState("networkidle"));

      yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
      yield* state("Published");
      assert.match(yield* asked(() => main.locator(".figures").innerText()), /Views\s+1/u);
      // What it tells of is out, so there is nothing left to wait for.
      assert.strictEqual(yield* asked(() => together.count()), 0);
      yield* looksRight;

      yield* menu;
      yield* asked(() => entryIn(page, "Make a draft").click());
      yield* state("Draft");
      assert.notInclude(yield* headlines, "A plan for online shops");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("for customers alone is on none of the pages for visitors", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.getByRole("main");
      const { url } = yield* Installation;
      const guest = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/announcements/new"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("textbox", { name: "Title", exact: true }).fill("Only for those who are here"));
      yield* asked(() => main.getByRole("textbox", { name: "Text", exact: true }).first().fill("Thank you."));
      yield* asked(() => main.getByLabel("Readers").selectOption({ label: "Signed-in customers" }));
      yield* asked(() => main.getByText("Only announcements for everyone").waitFor());
      yield* looks(page, problems);
      yield* asked(() => main.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.waitForURL(/announcements\/[0-9a-f-]{36}$/u));
      yield* asked(() => main.getByRole("button", { name: "Publish", exact: true }).click());
      yield* asked(() => main.getByText("Published", { exact: true }).first().waitFor());

      for (const place of ["/", "/news", "/api/feeds/news?language=en"]) {
        const answer = yield* asked(() => guest.request.get(at(place)));
        assert.notInclude(yield* asked(() => answer.text()), "Only for those who are here", place);
      }
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
