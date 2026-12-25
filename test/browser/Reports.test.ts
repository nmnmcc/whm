/** What staff do with reports and exports: put a table together, and have both go out by themselves. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { asked, entryIn, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Reports and exports", (it) => {
  it.effect("go out regularly to whom staff choose, until they pause that or end it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const row = page.locator("main tr", { hasText: "bookkeeper@example.net" });
      const menu = (entry: string) =>
        Effect.andThen(
          asked(() => row.getByRole("button", { name: "Taxes" }).click()),
          asked(() => entryIn(page, entry).click()),
        );
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/reports/taxes"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Send regularly" }).click());
      yield* asked(() => inFront.getByText("Money · 1").waitFor());
      // Another rhythm is about the time since the last mail.
      yield* asked(() => inFront.getByLabel("Frequency").selectOption({ label: "Weekly" }));
      yield* asked(() => inFront.getByLabel("Weekday").selectOption({ label: "Thursday" }));
      const period = yield* asked(() => inFront.getByLabel("Period").evaluate((field) => field.textContent));
      assert.include(period, "Last 7 days");
      assert.strictEqual(yield* asked(() => inFront.getByLabel("Period").inputValue()), "seven_days");
      yield* asked(() => inFront.getByLabel("Other addresses").fill("bookkeeper@example.net"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());

      yield* asked(() => page.waitForURL("**/admin/reports"));
      yield* asked(() => row.getByText("Every Thursday, 8:00 am").waitFor());
      yield* menu("Pause");
      yield* asked(() => row.getByText("Paused", { exact: true }).waitFor());
      yield* menu("Resume");
      yield* asked(() => row.getByText("Paused", { exact: true }).waitFor({ state: "detached" }));
      yield* menu("Delete");
      yield* asked(() => inFront.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show the first rows while an export is put together, with its columns in the order that is wanted", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const heads = page.locator("main thead th");
      const seen = (...names: ReadonlyArray<string>) =>
        asked(() =>
          page.waitForFunction(
            (wanted) =>
              // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
              [...document.querySelectorAll("main thead th")].map((head) => head.textContent).join() === wanted,
            Array.join(names, ","),
          ),
        );
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/exports/new"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByLabel("Name").fill("Who pays in euros"));
      for (const column of ["Company", "Phone", "Country", "Language", "Customer group", "VAT number", "Status"]) {
        yield* asked(() => page.getByRole("checkbox", { name: column, exact: true }).uncheck());
      }
      for (const column of ["Currency", "Credit", "Wants news and offers", "Registered on", "Last sign-in"]) {
        yield* asked(() => page.getByRole("checkbox", { name: column, exact: true }).uncheck());
      }
      yield* seen("Customer", "Email");
      const rows = yield* asked(() => page.locator("main tbody tr").count());
      assert.isAbove(rows, 1);

      yield* asked(() => page.getByRole("button", { name: "Add filter" }).click());
      yield* asked(() => page.getByText("Preview once every filter has a value").waitFor());
      yield* asked(() => page.getByLabel("contains").fill("Lena"));
      yield* asked(() => page.locator("main tbody tr").nth(1).waitFor({ state: "detached" }));
      yield* asked(() => page.locator("main tbody").getByText("lena@example.com").waitFor());

      // The grip works with the keys.
      const grip = page.getByRole("button", { name: /Email/u });
      yield* asked(() => grip.focus());
      for (const key of ["Space", "ArrowUp", "Space"]) yield* asked(() => page.keyboard.press(key));
      yield* seen("Email", "Customer");
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByRole("heading", { name: "Who pays in euros" }).waitFor());
      yield* seen("Email", "Customer");
      assert.strictEqual(yield* asked(() => heads.count()), 2);

      yield* asked(() => page.goto(at("/admin/exports"), { waitUntil: "networkidle" }));
      const row = page.locator("main tr", { hasText: "Who pays in euros" });
      yield* asked(() => row.getByText("Customer contains Lena").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
