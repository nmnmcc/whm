/** Notes: how staff write one, tick what is done in it, see what it said before, and say of what it is. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";

import { auditor } from "./pages/staff.ts";
import { asked, cutOff, listenTo, narrow, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const text = `Only one of us is there.

| Who | When |
| --- | --- |
| Ada | mornings |

- [x] Automatic reply
- [ ] Order **disks**`;

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("Notes", (it) => {
  it.effect("are written, ticked where they are read, and say what they said before", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
      const form = page.getByRole("dialog");

      yield* asked(() => page.goto(at("/admin/notes"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "New note" }).click());
      yield* asked(() => form.getByLabel("Title", { exact: true }).fill("Closing days"));
      yield* asked(() => form.getByLabel("Text", { exact: true }).fill(text));
      // Only for one role does it matter which.
      assert.strictEqual(yield* asked(() => form.getByLabel("Role", { exact: true }).count()), 0);
      yield* asked(() => form.getByLabel("Readable by").selectOption({ label: "All staff" }));
      yield* asked(() => form.getByLabel("Editable by its readers").check());
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByRole("link", { name: "Closing days" }).click());
      yield* asked(() => heading("Closing days").waitFor());
      yield* asked(() => page.getByRole("cell", { name: "mornings" }).waitFor());

      const disks = page.getByRole("checkbox", { name: "Order disks" });
      assert.isTrue(yield* asked(() => page.getByRole("checkbox", { name: "Automatic reply" }).isChecked()));
      yield* asked(() => disks.click());
      yield* settled(page);
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.isTrue(yield* asked(() => disks.isChecked()));

      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).click());
      const written = form.getByLabel("Text", { exact: true });
      assert.include(yield* asked(() => written.inputValue()), "- [x] Order **disks**");
      yield* asked(() => written.fill("Nobody is there."));
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Nobody is there.").waitFor());
      yield* settled(page);

      // What the second version changed, and what the first one said, which is put back.
      yield* asked(() =>
        page
          .getByRole("link", { name: /: Version of/ })
          .first()
          .click(),
      );
      yield* asked(() => form.locator("ins", { hasText: "Nobody is there." }).waitFor());
      yield* asked(() => form.locator("del", { hasText: "Only one of us is there." }).waitFor());
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => form.waitFor({ state: "hidden" }));
      yield* asked(() =>
        page
          .getByRole("link", { name: /: Version of/ })
          .last()
          .click(),
      );
      yield* asked(() => form.getByRole("link", { name: "Restore" }).click());
      assert.include(yield* asked(() => written.inputValue()), "- [x] Order **disks**");
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => disks.waitFor());
      yield* settled(page);
      assert.lengthOf(yield* asked(() => page.getByRole("link", { name: /: Version of/ }).all()), 3);

      yield* asked(() => page.getByRole("button", { name: "Pin", exact: true }).click());
      yield* asked(() => page.getByRole("button", { name: "Unpin" }).waitFor());
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.goto(at("/admin/notes"), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }),
  );

  it.effect("are written about the customer on whose page somebody is", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const form = page.getByRole("dialog");
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Lena" }).first().click());
      yield* asked(() => page.waitForURL(/\/admin\/customers\/[\da-f-]+$/u));
      const address = page.url();
      const id = Array.lastNonEmpty(String.split(address, "/"));
      yield* asked(() => page.goto(at(`/admin/notes?edit=new&of=Customer&about=${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => form.getByLabel("Title", { exact: true }).fill("Prefers the phone"));
      yield* asked(() => form.getByLabel("Text", { exact: true }).fill("Not before ten."));
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByRole("link", { name: "Prefers the phone" }).waitFor());
      yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Prefers the phone" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Prefers the phone" }).waitFor());
      yield* asked(() => page.locator("main").getByRole("link", { name: /Lena/ }).waitFor());
      assert.deepStrictEqual(problems, []);
    }),
  );

  it.effect("offer a colleague who may write in them nothing that is up to their author", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const form = page.getByRole("dialog");
      yield* asked(() => page.goto(at("/admin/notes?edit=new"), { waitUntil: "networkidle" }));
      yield* asked(() => form.getByLabel("Title", { exact: true }).fill("Keys"));
      yield* asked(() => form.getByLabel("Text", { exact: true }).fill("Ada has them."));
      yield* asked(() => form.getByLabel("Readable by").selectOption({ label: "All staff" }));
      yield* asked(() => form.getByLabel("Editable by its readers").check());
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByRole("link", { name: "Keys" }).click());
      yield* asked(() => page.getByRole("button", { name: "Pin", exact: true }).waitFor());

      const theirs = yield* opened(yield* auditor());
      const problems = listenTo(theirs);
      const their = theirs.getByRole("dialog");
      yield* asked(() => theirs.goto(page.url(), { waitUntil: "networkidle" }));
      const edit = theirs.getByRole("link", { name: "Edit", exact: true });
      yield* asked(() => edit.waitFor());
      const actions = theirs.locator("main").getByRole("button");
      assert.strictEqual(yield* asked(() => actions.count()), 0);
      yield* asked(() => edit.click());
      yield* asked(() => their.getByLabel("Text", { exact: true }).fill("Nia has them."));
      assert.strictEqual(yield* asked(() => their.getByLabel("Readable by").count()), 0);
      yield* asked(() => their.getByRole("button", { name: "Save" }).click());
      yield* asked(() => theirs.getByText("Nia has them.").waitFor());
      yield* settled(theirs);
      yield* asked(() => theirs.getByRole("heading", { name: "Versions" }).waitFor());

      // Once they may only read it, they see what it says, and not what it said.
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).click());
      yield* asked(() => form.getByLabel("Editable by its readers").uncheck());
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* settled(page);
      yield* asked(() => theirs.reload({ waitUntil: "networkidle" }));
      yield* asked(() => theirs.getByText("Nia has them.").waitFor());
      assert.strictEqual(yield* asked(() => edit.count()), 0);
      assert.strictEqual(yield* asked(() => theirs.getByRole("heading", { name: "Versions" }).count()), 0);
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("Nia has them.").waitFor());
      assert.deepStrictEqual(problems, []);
    }),
  );
});
