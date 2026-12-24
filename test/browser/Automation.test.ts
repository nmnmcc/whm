/** What the daily work will do, and how staff put it off. */
import { assert, layer } from "@effect/vitest";
import { Effect, String } from "effect";

import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The automatic tasks", (it) => {
  it.effect("are planned for the next days, and staff postpone one of them or several", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const row = (name: string) => page.locator(".records tbody tr").filter({ hasText: name });
      const bar = page.getByRole("group", { name: "Selection" });
      const inFront = page.locator("dialog[open]");
      const save = (name: string) => asked(() => inFront.getByRole("button", { name, exact: true }).click());
      const dayOf = (name: string) =>
        asked(() => row(name).locator("td[data-name='Date']").innerText()).pipe(
          Effect.map(String.replace(/,.*$/u, "")),
        );
      const isGone = asked(() => inFront.waitFor({ state: "detached" }));
      /** Waits until a row has another day, or is not there any more. */
      const hasMoved = (name: string, from: string) =>
        asked(() => row(name).filter({ hasText: from }).waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at("/admin/automation?days=14&task=remind"), { waitUntil: "networkidle" }));
      const names = yield* asked(() => page.locator(".records tbody th a").allInnerTexts());
      const [first = "", second = "", third = ""] = names;
      assert.notStrictEqual(third, "");
      const before = yield* dayOf(first);

      // One of them, for which the form says what it is about.
      yield* asked(() =>
        row(first)
          .getByRole("link", { name: /^Postpone/u })
          .click(),
      );
      yield* asked(() => inFront.getByText(first).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.locator('[name="note"]').fill("On holiday"));
      yield* save("Postpone");
      yield* isGone;
      yield* hasMoved(first, before);
      yield* asked(() => row(first).waitFor());

      // Two at once, which are left out this time.
      const earlier = yield* dayOf(second);
      yield* asked(() => row(second).getByRole("checkbox").click());
      yield* asked(() => row(third).getByRole("checkbox").click());
      yield* asked(() => bar.getByRole("link", { name: "Postpone" }).click());
      yield* asked(() => inFront.getByText("2 entries").waitFor());
      yield* asked(() => inFront.getByRole("radio", { name: "Skip once" }).check());
      yield* asked(() => inFront.getByLabel("New date").waitFor({ state: "detached" }));
      yield* save("Skip once");
      yield* isGone;
      yield* hasMoved(second, earlier);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are switched off and on where all of them are listed", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/automation/tasks?topic=services"), { waitUntil: "networkidle" }));
      const row = page.locator("tbody tr").filter({ hasText: "Suspend overdue services" });
      const rule = row.locator("td[data-name='Condition']");
      const before = yield* asked(() => rule.innerText());
      assert.match(before, /after the due date/u);

      yield* asked(() => row.getByRole("switch").click());
      yield* asked(() => rule.filter({ hasNotText: "due date" }).waitFor());
      yield* asked(() => row.getByRole("switch").click());
      yield* asked(() => rule.filter({ hasText: before }).waitFor());

      yield* asked(() => row.getByRole("link").click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Suspend overdue services" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
