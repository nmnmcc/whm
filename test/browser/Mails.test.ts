/** What people see of a mail whose program shows its styles, on a small screen and in the dark as well. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";

import { Language } from "#domain/Language";
import { TemplateName } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";
import { inquiry } from "#server/Operation";
import * as Previews from "#server/Previews";

import * as World from "../support/world.ts";
import { asked, browsers, obstacles, opened, visitor, wide } from "./person.ts";

/** What a finger hits without looking twice. */
const finger = 44;

layer(World.layer, { timeout: "3 minutes" })("Mails", (it) => {
  it.effect(
    "can be read by everyone, and their button be pressed with a finger",
    () =>
      Effect.gen(function* () {
        const browser = yield* browsers;
        // Each stands for its kind in one language and one light, and all together for every one. Most of the time goes by
        // until a mail is still, so several are looked at side by side.
        const found = yield* Effect.forEach(
          TemplateName.literals,
          (purpose, index) =>
            Effect.gen(function* () {
              const language = Language.literals[index % Language.literals.length] ?? "en";
              const colorScheme = index % 2 === 0 ? "light" : "dark";
              const draft = catalogs[language].mail.draft[purpose];
              const { html } = yield* inquiry(Previews.preview({ purpose, language, draft, specimen: null }));
              const page = yield* opened(yield* visitor(browser, { viewport: wide, colorScheme }));
              yield* asked(() => page.setContent(html));
              const problems = yield* TestClock.withLive(obstacles(page, "mail"));
              const button = page.locator("a.button");
              const box = (yield* asked(() => button.count())) === 0 ? null : yield* asked(() => button.boundingBox());
              const isSmall = box !== null && (box.height < finger || box.width < finger);
              return Array.map(
                isSmall ? [...problems, "has a button that is too small"] : problems,
                (problem) => `${purpose} in ${language}, ${colorScheme}: ${problem}`,
              );
            }).pipe(Effect.scoped),
          { concurrency: 6 },
        );
        assert.deepStrictEqual(Array.flatten(found), []);
      }),
    { timeout: 180_000 },
  );
});
