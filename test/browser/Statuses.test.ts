/** The statuses of tickets and projects: how staff put them in order, say what they mean, and have one replace another. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { ProjectStatus } from "#domain/Projects";
import { TicketStatus } from "#domain/TicketStatus";

import { asked, cutOff, listenTo, narrow, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Statuses", (it) => {
  it.effect("are kept on one page, in the order that staff give them", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const stored = <A, I>(address: string, schema: Schema.Codec<A, I>) =>
        Effect.gen(function* () {
          const response = yield* asked(() => office.request.get(at(address)));
          return yield* Schema.decodeUnknownEffect(Schema.Array(schema))(yield* asked(() => response.json()));
        });
      const ofTickets = stored("/api/staff/ticket-statuses", TicketStatus);
      const ofProjects = stored("/api/staff/project-statuses", ProjectStatus);
      const part = (name: string) =>
        page.locator("section section").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });

      yield* asked(() => page.goto(at("/admin/statuses"), { waitUntil: "networkidle" }));
      yield* asked(() => part("Projects").getByRole("link", { name: "New status" }).click());
      const form = page.getByRole("dialog");
      yield* asked(() => form.getByLabel("Name", { exact: true }).fill("With the customer"));
      yield* asked(() => form.getByLabel("Meaning").selectOption({ label: "Waiting for customer" }));
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => part("Projects").getByRole("link", { name: "With the customer" }).first().waitFor());
      assert.deepStrictEqual(Array.map(yield* ofProjects, Struct.get("meaning")), ["open", "done", "resting"]);

      // What a status means holds at once, and can be taken back.
      const meaning = part("Projects").getByRole("combobox", { name: /With the customer/ });
      yield* asked(() => meaning.selectOption({ label: "Done" }));
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => page.getByText("Undone").waitFor());
      yield* settled(page);
      assert.deepStrictEqual(Array.map(yield* ofProjects, Struct.get("meaning")), ["open", "done", "resting"]);

      // With the keyboard: lift it, up by one, put it down.
      const names = Effect.map(
        ofTickets,
        Array.map(({ id, name }) => name.en ?? id),
      );
      assert.deepStrictEqual(yield* names, ["open", "answered", "On hold", "In progress", "closed"]);
      yield* asked(() =>
        part("Tickets")
          .getByRole("button", { name: /In progress/ })
          .focus(),
      );
      yield* asked(() => page.keyboard.press("Space"));
      yield* asked(() => page.keyboard.press("ArrowUp"));
      yield* asked(() => page.keyboard.press("Space"));
      yield* settled(page);
      assert.deepStrictEqual(yield* names, ["open", "answered", "In progress", "On hold", "closed"]);

      // Whoever removes one says what takes its place.
      yield* asked(() => part("Tickets").getByRole("link", { name: "Delete “On hold”" }).click());
      yield* asked(() => form.getByLabel("Replacement").selectOption({ label: "In progress" }));
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => form.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => part("Tickets").getByRole("link", { name: "On hold" }).first().waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* names, ["open", "answered", "In progress", "closed"]);
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }),
  );
});
