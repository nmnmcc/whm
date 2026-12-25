/** Rules for tickets: how staff say what they are about, try them, put them in order and have them rest. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { TicketRuleView } from "#domain/TicketRules";

import { asked, cutOff, listenTo, narrow, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Rules for tickets", (it) => {
  it.effect("are made on a page that tries them, and put in order in the list", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const rules = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/ticket-rules")));
        return yield* Schema.decodeUnknownEffect(Schema.Array(TicketRuleView))(yield* asked(() => response.json()));
      });
      const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
      const pick = (label: string, option: string) =>
        asked(() => page.getByLabel(label, { exact: true }).last().selectOption({ label: option }));
      const [old] = yield* rules;
      const first = old?.name ?? "";

      yield* asked(() => page.goto(at("/admin/ticket-rules"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "New rule" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "New rule" }).waitFor());
      yield* asked(() => page.getByLabel("Name", { exact: true }).fill("Long wait"));
      // Some time without a message is what a rule asks for at first, by the clock or in the hours of the staff.
      yield* asked(() => page.getByLabel("Value", { exact: true }).first().fill("2"));
      yield* pick("Unit", "Working hours");
      yield* press("New condition");
      yield* pick("Field", "Priority");
      yield* pick("Operator", "is not");
      yield* asked(() =>
        page
          .getByRole("button", { name: /^Value/ })
          .last()
          .click(),
      );
      yield* asked(() => page.getByRole("checkbox", { name: "Low" }).check());
      yield* asked(() => page.getByRole("checkbox", { name: "Medium" }).check());
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => page.getByRole("button", { name: /Low and Medium|Medium and Low/ }).waitFor());

      // It is tried before anybody saves it.
      yield* press("Try");
      yield* asked(() => page.getByText("Mails", { exact: true }).waitFor());
      assert.lengthOf(yield* rules, 1);

      yield* press("Save");
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Rules for tickets" }).waitFor());
      yield* asked(() => page.getByRole("link", { name: "Long wait" }).waitFor());
      const [, made] = yield* rules;
      assert.deepStrictEqual<unknown>(made?.conditions, {
        needs: "all",
        of: [
          { _tag: "Silence", isNot: false, minutes: 120, inWorkTime: true },
          { _tag: "Priority", isNot: true, priorities: ["low", "medium"] },
        ],
      });

      // With the keyboard: lift it, up by one, put it down.
      yield* asked(() => page.getByRole("button", { name: /Long wait/ }).focus());
      yield* asked(() => page.keyboard.press("Space"));
      yield* asked(() => page.keyboard.press("ArrowUp"));
      yield* asked(() => page.keyboard.press("Space"));
      yield* settled(page);
      const names = asked(() => page.locator("tbody tr").getByRole("link").allTextContents());
      assert.deepStrictEqual(yield* names, ["Long wait", first]);
      assert.deepStrictEqual(Array.map(yield* rules, Struct.get("name")), ["Long wait", first]);

      yield* asked(() => page.getByRole("switch", { name: /Long wait/ }).uncheck());
      yield* asked(() => page.getByText("Rule not active").waitFor());
      assert.deepStrictEqual(Array.map(yield* rules, Struct.get("enabled")), [false, true]);

      yield* asked(() => page.getByRole("link", { name: "Long wait" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Long wait" }).waitFor());
      assert.strictEqual(yield* asked(() => page.getByLabel("Value", { exact: true }).first().inputValue()), "2");
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* press("Delete");
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Rules for tickets" }).waitFor());
      assert.deepStrictEqual(Array.map(yield* rules, Struct.get("name")), [first]);
      assert.deepStrictEqual(problems, []);
    }),
  );
});
