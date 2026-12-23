/** The rules of the operator on the pages: they wait in a draft, are published as a version, and can be restored. */
import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { SettingsForm } from "#domain/Settings";

import { asked, listenTo, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The settings", (it) => {
  it.effect("hold once they are published, and as before once that is taken back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const now = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/settings")));
        return yield* Schema.decodeUnknownEffect(SettingsForm)(yield* asked(() => response.json()));
      });
      const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
      // What a version is about stands in the list, and at the version itself.
      const seen = (text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());

      yield* asked(() => page.goto(at("/admin/settings/services"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByLabel("Length of new passwords").fill("24"));
      yield* press("Save");
      // Three rules of the sample wait already.
      yield* asked(() => page.getByRole("link", { name: "Publish 4 changes" }).click());
      assert.strictEqual((yield* now).panelPasswordLength, 20);

      // Who gets in is chosen by hand.
      const box = (rule: string) => page.getByRole("checkbox", { name: `Select ${rule}` });
      assert.isFalse(yield* asked(() => box("Minimum length of passwords").isChecked()));
      yield* asked(() => box("Suspend unpaid services").click());
      yield* asked(() => page.getByLabel("Note").fill("Longer passwords"));
      yield* press("Publish 2 changes");
      yield* seen("Version 4 published");
      yield* asked(() => page.getByRole("link", { name: "Version\u00A04" }).waitFor());
      yield* seen("Longer passwords");
      const published = yield* now;
      assert.deepStrictEqual(
        [published.panelPasswordLength, published.suspendAfter, published.terminateAfter],
        [24, 3, 60],
      );

      yield* press("Undo");
      yield* seen("Version 5 published");
      const restored = yield* now;
      assert.deepStrictEqual([restored.panelPasswordLength, restored.terminateAfter], [20, null]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say in the draft which of them do not fit, and leave those there", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/setup/draft"), { waitUntil: "networkidle" }));
      yield* asked(() =>
        office.request.put(at("/api/staff/settings/draft"), {
          headers: { "sec-fetch-site": "same-origin" },
          data: { terminateAfter: 2 },
        }),
      );
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      const box = page.getByRole("checkbox", { name: "Select Terminate unpaid services" });
      assert.isTrue(yield* asked(() => box.isDisabled()));
      yield* asked(() => page.getByRole("link", { name: "Errors" }).click());
      yield* asked(() => page.getByRole("button", { name: "Undo", exact: true }).click());
      yield* asked(() => box.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show on a line when an unpaid invoice is pursued, and what the draft would change of it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/settings/flow"), { waitUntil: "networkidle" }));
      const on = (day: string) => page.getByRole("listitem").filter({ hasText: day });
      const notices = page.getByLabel("Overdue notice", { exact: true });
      const before = yield* asked(() => notices.count());

      // The line follows what is typed, before anything is saved.
      yield* asked(() => page.getByRole("button", { name: "Add overdue notice" }).click());
      yield* asked(() => notices.last().fill("21"));
      yield* asked(() => on("+21 days").getByText("Overdue notice").waitFor());
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Saved", { exact: true }).waitFor());

      yield* asked(() => page.getByRole("link", { name: "Simulation" }).click());
      yield* asked(() => page.getByRole("link", { name: "By date" }).click());
      const rows = page.getByRole("row");
      const cells = (day: string) => asked(() => rows.filter({ hasText: day }).getByRole("cell").allInnerTexts());
      // The day has nothing yet by the rules that hold.
      assert.deepStrictEqual(yield* cells("+21 days"), ["+21 days", "", "Overdue notice"]);
      yield* asked(() => page.getByLabel("Outcome of charges").selectOption({ label: "Successful" }));
      yield* asked(() => rows.filter({ hasText: "+21 days" }).waitFor({ state: "detached" }));

      yield* asked(() => page.goto(at("/admin/settings/flow"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => notices.count()), before + 1);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
