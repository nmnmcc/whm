/** Departments: how staff add one, put them in order, say who belongs to them, and have one take the place of another. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { DepartmentView } from "#domain/Support";
import { Email } from "#domain/Text";

import { asked, cutOff, listenTo, narrow, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Departments", (it) => {
  it.effect("have a page each, and one on which they are put in order", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const all = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/departments")));
        return yield* Schema.decodeUnknownEffect(Schema.Array(DepartmentView))(yield* asked(() => response.json()));
      });
      const names = Effect.map(
        all,
        Array.map(({ name }) => name.en),
      );
      const former = yield* names;
      const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });

      yield* asked(() => page.goto(at("/admin/departments"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "New department" }).click());
      yield* asked(() => heading("New department").waitFor());
      yield* asked(() => page.getByLabel("Name", { exact: true }).fill("Abuse"));
      yield* asked(() => page.getByLabel("E-mail address").first().fill("abuse@example.com"));
      yield* asked(() => page.getByRole("button", { name: "Add", exact: true }).click());
      yield* asked(() => page.getByLabel("E-mail address").nth(1).fill("spam@example.com"));
      yield* asked(() => page.getByLabel(/^First reply, high/i).fill("2"));
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => heading("Abuse").waitFor());
      yield* settled(page);

      // What it asks and who belongs to it is said on the same page.
      yield* asked(() => page.getByRole("link", { name: "Add", exact: true }).click());
      const form = page.getByRole("dialog");
      yield* asked(() => form.getByLabel("Name", { exact: true }).fill("Network"));
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByRole("link", { name: "Network" }).waitFor());
      yield* asked(() => page.getByRole("checkbox", { name: "Ada" }).click());
      yield* asked(() => page.getByText("Added to department").waitFor());
      yield* settled(page);
      const added = Array.last(yield* all);
      assert.deepStrictEqual(
        Array.map(Array.fromOption(added), ({ aliases, email, fields, staff, targets }) => ({
          aliases,
          email,
          fields: Array.map(fields, ({ name }) => name.en),
          staff: Array.map(staff, Struct.get("name")),
          high: targets.high,
        })),
        [
          {
            aliases: [Email.make("spam@example.com")],
            email: Email.make("abuse@example.com"),
            fields: ["Network"],
            staff: ["Ada"],
            high: 120,
          },
        ],
      );
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // With the keyboard: lift it, up by one, put it down.
      yield* asked(() => page.goto(at("/admin/departments"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: /Abuse/ }).first().focus());
      yield* asked(() => page.keyboard.press("Space"));
      yield* asked(() => page.keyboard.press("ArrowUp"));
      yield* asked(() => page.keyboard.press("Space"));
      yield* settled(page);
      assert.deepStrictEqual(yield* names, [...Array.dropRight(former, 1), "Abuse", ...Array.takeRight(former, 1)]);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // Whoever removes one says which takes its place.
      yield* asked(() => page.getByRole("link", { name: "Abuse", exact: true }).click());
      yield* asked(() => heading("Abuse").waitFor());
      yield* asked(() => page.getByRole("link", { name: "Delete", exact: true }).click());
      yield* asked(() => form.getByText("abuse@example.com").waitFor());
      yield* asked(() => form.getByLabel("Replacement").selectOption({ index: 1 }));
      yield* asked(() => form.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => heading("Departments").waitFor());
      yield* settled(page);
      assert.deepStrictEqual(yield* names, former);
      assert.deepStrictEqual(problems, []);
    }),
  );
});
