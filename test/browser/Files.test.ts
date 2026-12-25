/** What staff do with the files that customers can download, and with the pictures of the texts. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { fewRacks, racks, way } from "#demo/Drawings";

import { asked, listenTo, narrow, opened, wide } from "./person.ts";
import { at, looks, Office, services } from "./walk.ts";

/** A picture of the sample by another name, as a browser is given it. */
const picture = (file: File, name: string) =>
  Effect.map(
    asked(() => file.arrayBuffer()),
    (content) => ({ name, mimeType: "image/png", buffer: Buffer.from(content) }),
  );
const text = (name: string, content: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(content) });

const start = Effect.gen(function* () {
  const page = yield* opened(yield* Office);
  const main = page.getByRole("main");
  const inFront = page.locator("dialog[open]");
  yield* asked(() => page.setViewportSize(wide));
  return {
    page,
    main,
    inFront,
    looksRight: looks(page, listenTo(page)),
    choose: (...files: ReadonlyArray<ReturnType<typeof text>>) =>
      asked(() => inFront.locator("input[type=file]").setInputFiles(files)),
    /** Sends what is in front of the page, which is gone afterwards. */
    send: (name: string) =>
      asked(() => inFront.getByRole("button", { name, exact: true }).click()).pipe(
        Effect.andThen(asked(() => inFront.waitFor({ state: "detached" }))),
      ),
  };
});

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The page of the files", (it) => {
  it.effect("has the pictures, which keep their place when another one comes, and go when no text shows them", () =>
    Effect.gen(function* () {
      const { choose, inFront, looksRight, main, page, send } = yield* start;
      const one = (name: string) => main.getByRole("listitem").filter({ hasText: name });
      yield* asked(() => page.goto(at("/admin/pictures"), { waitUntil: "networkidle" }));
      yield* asked(() => one("Four racks in Osaka").getByText("Used in 1 announcement").waitFor());
      yield* asked(() => main.getByRole("link", { name: "Upload pictures" }).click());
      yield* choose(yield* picture(way, "first-of-test.png"), yield* picture(racks, "second-of-test.png"));
      yield* looksRight;
      yield* send("Upload pictures");
      const first = one("first-of-test.png");
      yield* asked(() => first.getByText("PNG, 960 × 360, 1 kB").waitFor());

      yield* asked(() => first.getByRole("link", { name: "Edit" }).click());
      yield* asked(() => inFront.getByRole("textbox", { name: "Name" }).fill("The first of the test"));
      yield* looksRight;
      yield* send("Save");
      const renamed = one("The first of the test");
      const source = () => renamed.locator("img").getAttribute("src");
      const before = yield* asked(source);
      yield* asked(() => renamed.getByRole("link", { name: "Replace" }).click());
      yield* choose(yield* picture(fewRacks, "another.png"));
      yield* looksRight;
      yield* send("Replace");
      yield* asked(() => renamed.getByText("PNG, 800 × 480, 1 kB").waitFor());
      assert.notStrictEqual(yield* asked(source), before, "the browser would show the old one");

      yield* asked(() => main.getByRole("link", { name: /^Unused/u }).click());
      yield* asked(() => page.waitForURL(/use=none/u));
      yield* asked(() => one("Four racks in Osaka").waitFor({ state: "detached" }));
      for (const name of ["The first of the test", "second-of-test.png"])
        yield* asked(() => one(name).getByRole("checkbox").check());
      // That it was saved is said at the lower edge as well, for some seconds.
      yield* asked(() => page.waitForFunction(() => document.querySelector(".toast") === null));
      yield* looksRight;
      const chosen = main.getByRole("group", { name: "Selection" });
      yield* asked(() => chosen.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => inFront.getByText("Delete 2 pictures").waitFor());
      yield* asked(() => inFront.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => renamed.waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(narrow));
      yield* looksRight;
    }),
  );

  it.effect("has the files, and the one that was there before another came", () =>
    Effect.gen(function* () {
      const { choose, inFront, looksRight, main, page, send } = yield* start;
      const row = main.getByRole("row").filter({ hasText: "Checklist of the test" });
      const open = asked(() => row.getByRole("link", { name: "Checklist of the test" }).click()).pipe(
        Effect.andThen(asked(() => inFront.getByRole("button", { name: "Save" }).waitFor())),
      );
      yield* asked(() => page.goto(at("/admin/downloads"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Upload file" }).click());
      yield* choose(text("checklist.txt", "one"));
      yield* asked(() => inFront.getByRole("textbox", { name: "Title" }).first().fill("Checklist of the test"));
      yield* asked(() => inFront.getByLabel("Category").selectOption({ label: "Mail" }));
      yield* looksRight;
      yield* send("Save");
      yield* asked(() => row.getByText("checklist.txt").waitFor());
      yield* asked(() => row.getByText("OK").waitFor());

      yield* open;
      yield* choose(text("checklist-2.txt", "one and two"));
      yield* send("Save");
      yield* asked(() => row.getByText("checklist-2.txt").waitFor());
      yield* open;
      const former = inFront.getByRole("link", { name: "checklist.txt", exact: true });
      yield* asked(() => former.scrollIntoViewIfNeeded());
      yield* looksRight;
      const [download] = yield* asked(() => Promise.all([page.waitForEvent("download"), former.click()]));
      assert.strictEqual(download.suggestedFilename(), "checklist.txt");

      yield* asked(() => inFront.getByRole("button", { name: "Delete" }).click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(narrow));
      yield* looksRight;
    }),
  );
});
