/** When answers are due: what staff say of it on one page, and what the server holds then. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { ReplyTimesView } from "#domain/ReplyTimes";

import { asked, cutOff, listenTo, narrow, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Reply times", (it) => {
  it.effect("are said on one page, with the hours in which they pass, the rest days and the reminders", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const now = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/reply-times")));
        return yield* Schema.decodeUnknownEffect(ReplyTimesView)(yield* asked(() => response.json()));
      });
      const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
      const fill = (label: string, value: string) => asked(() => page.getByLabel(label).last().fill(value));
      const save = Effect.gen(function* () {
        yield* press("Save");
        yield* asked(() => page.locator(".unsaved").waitFor({ state: "detached" }));
      });
      const [department] = (yield* now).departments;
      const name = department?.name.en ?? "";

      yield* asked(() => page.goto(at("/admin/reply-times"), { waitUntil: "networkidle" }));
      yield* fill("All departments, High", "4");
      yield* fill("All departments, Later replies", "0:30");
      // What a department leaves open is as it is for all.
      assert.strictEqual(yield* asked(() => page.getByLabel(`${name}, High`).getAttribute("placeholder")), "4:00");
      yield* fill(`${name}, Medium`, "2");
      yield* asked(() => page.getByRole("switch", { name: "Sunday" }).check());
      yield* fill("Sunday, from", "10:00");
      yield* fill("Sunday, until", "12:30");
      yield* asked(() => page.getByText("2 hours and 30 minutes").waitFor());

      yield* press("New rest day");
      yield* asked(() => page.getByLabel("Day", { exact: true }).fill("2031-12-24"));
      yield* asked(() => page.getByLabel("Name", { exact: true }).fill("Christmas Eve"));
      yield* asked(() => page.getByLabel("Open for some hours").check());
      yield* press("New reminder");
      yield* asked(() => page.getByLabel("Working hours", { exact: true }).last().fill("1"));
      yield* press("New reminder");
      yield* asked(() => page.getByLabel("Working hours", { exact: true }).last().fill("8"));
      yield* asked(() =>
        page.getByLabel("Moment", { exact: true }).last().selectOption({ label: "After the due time" }),
      );
      yield* asked(() =>
        page.getByLabel("Recipient", { exact: true }).last().selectOption({ label: "Whole department" }),
      );
      yield* asked(() => page.getByRole("switch", { name: "Show due time" }).check());
      yield* save;

      const said = yield* now;
      assert.deepStrictEqual(said.targets, { high: 240, medium: null, low: null, next: 30 });
      assert.deepStrictEqual(said.departments[0]?.targets, { high: null, medium: 120, low: null, next: null });
      assert.deepStrictEqual<unknown>(said.week.sunday, { from: "10:00", until: "12:30" });
      assert.deepStrictEqual<unknown>(Array.takeRight(said.restDays, 1), [
        { day: "2031-12-24", name: { en: "Christmas Eve" }, shift: { from: "09:00", until: "13:00" } },
      ]);
      assert.deepStrictEqual<unknown>(said.reminders, [
        { minutes: -60, reader: { _tag: "Assignee" } },
        { minutes: 480, reader: { _tag: "Department" } },
      ]);
      assert.isTrue(said.showsTargets);

      // Once it is saved, each is one line that can be taken out.
      yield* asked(() => page.getByText("1 hour before the due time").waitFor());
      yield* press("Remove: 8 hours after the due time");
      yield* save;
      assert.deepStrictEqual(Array.map((yield* now).reminders, Struct.get("minutes")), [-60]);

      yield* asked(() => page.setViewportSize(narrow));
      yield* settled(page);
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
