/** How staff write the help: an article from its draft to its translations, and the sections that it stands in. */
import { assert, layer } from "@effect/vitest";
import { Effect, String } from "effect";
import type { Page } from "playwright-core";

import { Installation } from "./installation.ts";
import { asked, browsers, cutOff, listenTo, narrow, obstacles, opened, visitor, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

/** Nothing stands in anybody's way and nothing is cut off, on a phone and on a large screen. */
const looks = Effect.fnUntraced(function* (page: Page, problems: ReadonlyArray<string>) {
  for (const viewport of [narrow, wide]) {
    yield* asked(() => page.setViewportSize(viewport));
    assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], [], page.url());
  }
});

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The help", (it) => {
  it.effect("is a draft until it is published, and says which paragraphs of a translation are outdated", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const looksRight = looks(page, problems);
      const main = page.getByRole("main");
      const press = (name: string) => asked(() => main.getByRole("button", { name, exact: true }).first().click());
      const fill = (label: string, text: string) =>
        asked(() => main.getByRole("textbox", { name: label, exact: true }).first().fill(text));
      const figure = (text: string) => asked(() => main.locator(".figures").getByText(text, { exact: true }).waitFor());
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at("/admin/articles/new"), { waitUntil: "networkidle" }));
      yield* looksRight;
      yield* asked(() => main.getByLabel("Category").selectOption({ label: "Mail" }));
      yield* fill("Title", "How to print a mail");
      yield* fill("Text", "Open the mail.\n\nPress **Print**.");
      yield* press("Save");
      yield* asked(() => page.waitForURL(/articles\/[0-9a-f-]{36}$/u));
      yield* asked(() => main.getByText("Draft", { exact: true }).waitFor());
      const address = page.url();
      const id = yield* Effect.fromNullishOr(String.split("/")(address).at(-1));

      // Nobody reads it yet, so its translation needs no publishing either.
      yield* asked(() => page.goto(`${address}?language=de`, { waitUntil: "networkidle" }));
      yield* figure("0 of 2");
      yield* fill("Title", "Eine Mail drucken");
      yield* fill("Paragraph: 1", "Öffnen Sie die Mail.");
      yield* press("Save");
      yield* figure("1 of 2");
      yield* fill("Paragraph: 2", "Drücken Sie **Drucken**.");
      yield* press("Save");
      yield* figure("2 of 2");
      yield* looksRight;
      yield* press("Publish");
      yield* asked(() => main.getByText("Published", { exact: true }).first().waitFor());

      // From now on what is written waits until it is published.
      yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
      yield* fill("Text", "Open the mail.\n\nPress **Print** at the top.");
      yield* press("Save");
      yield* asked(() => main.getByText("Unpublished", { exact: true }).waitFor());
      yield* looksRight;
      const { url } = yield* Installation;
      const guest = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problemsOfGuest = listenTo(guest);
      const read = asked(() => guest.goto(at(`/help/${id}`), { waitUntil: "networkidle" })).pipe(
        Effect.andThen(asked(() => guest.getByText("Open the mail.").waitFor())),
        Effect.andThen(asked(() => guest.getByRole("main").innerText())),
      );
      assert.notInclude(yield* read, "at the top");
      yield* press("Publish");
      yield* asked(() => main.getByText("Unpublished", { exact: true }).waitFor({ state: "detached" }));
      assert.include(yield* read, "at the top");
      assert.deepStrictEqual(problemsOfGuest, []);

      // The translation lacks that, until somebody says that it fits or changes it.
      yield* asked(() => page.goto(at("/admin/articles?state=outdated"), { waitUntil: "networkidle" }));
      yield* looksRight;
      yield* asked(() => main.getByRole("link", { name: "How to print a mail" }).click());
      yield* asked(() =>
        main
          .getByRole("link", { name: /^Deutsch/u })
          .first()
          .click(),
      );
      yield* figure("1 of 2");
      yield* looksRight;
      yield* press("Mark as up to date");
      yield* press("Undo");
      yield* asked(() => main.getByRole("button", { name: "Mark as up to date" }).waitFor());
      yield* fill("Paragraph: 2", "Drücken Sie oben **Drucken**.");
      yield* press("Save");
      yield* figure("2 of 2");
      yield* press("Publish");
      yield* asked(() => main.getByText("Unpublished", { exact: true }).waitFor({ state: "detached" }));
      yield* figure("Up to date");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("has sections that are put in order beside the articles, and give away what is in them when they go", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const looksRight = looks(page, problems);
      const main = page.getByRole("main");
      const front = page.locator("dialog[open]");
      const shelf = main.locator(".rubrics");
      const names = asked(() => shelf.locator(".sorting > li").allInnerTexts());
      const closed = asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/articles"), { waitUntil: "networkidle" }));

      yield* asked(() => main.getByRole("link", { name: "New category" }).click());
      yield* asked(() => front.getByRole("textbox", { name: "Name" }).first().fill("For staff"));
      yield* asked(() => front.getByLabel("Only staff").check());
      yield* looksRight;
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* closed;
      // It comes after those that are there.
      yield* asked(() => shelf.locator(".sorting > li").last().getByText("For staff", { exact: true }).waitFor());
      const before = yield* names;

      // Moving it is done with the keyboard as well.
      const grip = shelf.locator(".sorting > li").last().getByRole("button").first();
      yield* asked(() => grip.focus());
      for (const key of ["Space", "ArrowUp", "ArrowUp", "ArrowUp", "Space"])
        yield* asked(() => page.keyboard.press(key));
      yield* asked(() => shelf.locator(".sorting > li").first().getByText("For staff", { exact: true }).waitFor());

      // Whoever deletes one with something in it says where that goes, and sees for whom that changes something.
      yield* asked(() => main.getByRole("link", { name: "Edit category: Mail", exact: true }).click());
      yield* asked(() => front.getByRole("link", { name: "Delete" }).click());
      yield* asked(() => front.getByLabel("Contents go to").waitFor());
      yield* asked(() => front.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => front.getByText("Required").waitFor());
      yield* asked(() => front.getByLabel("Contents go to").selectOption({ label: "For staff" }));
      yield* asked(() => front.getByText("Effects").waitFor());
      yield* looksRight;
      yield* asked(() => front.getByRole("button", { name: "Delete" }).click());
      yield* closed;
      yield* asked(() =>
        main.getByRole("link", { name: "Edit category: Mail", exact: true }).waitFor({ state: "detached" }),
      );
      assert.lengthOf(yield* names, before.length - 1);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
