/** The first page of staff, and what they make for themselves and others. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";
import { HttpClient } from "effect/http";
import type { BrowserContext } from "playwright-core";

import { Installation } from "./installation.ts";
import { asked, browsers, listenTo, narrow, obstacles, opened, settled, signIn, visitor, wide } from "./person.ts";
import { at, boxOf, Office, services } from "./walk.ts";

/** Writes a to-do down that nobody has yet. */
const addTodo = Effect.fnUntraced(function* (office: BrowserContext, title: string, dueOn: string | null = null) {
  const added = yield* asked(() =>
    office.request.post(at("/api/staff/todos"), {
      headers: { "sec-fetch-site": "same-origin" },
      data: { title, text: "", dueOn, assigneeId: null, about: null, steps: [] },
    }),
  );
  assert.isTrue(added.ok());
});

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The pages for staff", (it) => {
  it.effect("show staff what waits, by kind and by who looks after it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const shelves = page.locator("main .views").first();
      const rows = page.locator(".records tbody tr");
      const current = Effect.map(
        asked(() => shelves.locator("[aria-current]").innerText()),
        String.replaceAll(/\s+/gu, " "),
      );
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* settled(page);
      // What is due comes before all that has no day.
      const texts = yield* asked(() => rows.allInnerTexts());
      const placeOf = (title: string) => Array.findFirstIndex(texts, String.includes(title));
      const [due, undated] = yield* Effect.all([
        Effect.fromOption(placeOf("Order two disks for the storage server")),
        Effect.fromOption(placeOf("Renew the contract with the data centre")),
      ]);
      assert.isBelow(due, undated);
      assert.strictEqual(yield* asked(() => page.locator("[role=dialog]:visible, dialog[open]").count()), 0);
      const all = texts.length;
      assert.strictEqual(yield* current, `All ${all}`);
      const besideMenu = page.getByRole("navigation").getByRole("link", { name: /^Workbench/u });
      yield* asked(() => besideMenu.getByText(`${all}`, { exact: true }).waitFor());

      yield* asked(() => shelves.getByRole("link", { name: /^Orders/u }).click());
      yield* asked(() => page.waitForURL("**/admin?kind=Order"));
      yield* asked(() => rows.getByText("Order two disks").waitFor({ state: "detached" }));
      assert.strictEqual(yield* current, `Orders ${yield* asked(() => rows.count())}`);

      yield* asked(() => page.goto(at("/admin?assignee=nobody"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => rows.getByText("Umlaute im Domainnamen").count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff give what waits to a colleague, and say until when it has to be done", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const title = "Register a domain: toechter.de";
      const row = page.locator(".records tbody tr", { hasText: title });
      const bar = page.getByRole("group", { name: "Selection" });
      const inFront = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin?search=toechter.de"), { waitUntil: "networkidle" }));

      yield* asked(() => row.getByRole("checkbox").click());
      yield* asked(() => bar.getByRole("link", { name: "Change due date" }).click());
      yield* asked(() => inFront.locator("input[type=date]").fill("2099-01-05"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => row.getByText("5 Jan 2099").waitFor());

      yield* asked(() => row.getByRole("checkbox").click());
      yield* asked(() => bar.getByRole("link", { name: "Assign" }).click());
      yield* asked(() => inFront.getByLabel("Assigned to").selectOption({ label: "Grace Hopper" }));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      // It is a colleague's now, and nothing that nobody looks after.
      yield* asked(() => row.waitFor({ state: "detached" }));
      yield* asked(() => page.getByLabel("Assigned to").selectOption({ label: "Grace Hopper" }));
      yield* asked(() => row.waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff choose what waits and give it to a colleague with the keys alone", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      for (const title of ["Check the first rack", "Check the second rack", "Check the third rack"]) {
        yield* addTodo(office, title);
      }
      const boxes = page.locator(".records tbody").getByRole("checkbox");
      const ticked = asked(() => page.locator(".records tbody :checked").count());
      const inFront = page.locator("dialog[open]");
      const press = (key: string) => asked(() => page.keyboard.press(key));
      /** Presses a key that leads to another row, and waits until they are there. */
      const go = Effect.fnUntraced(function* (key: string, row: number) {
        yield* press(key);
        yield* asked(() => page.locator(".records tbody tr").nth(row).locator("a:focus").waitFor());
      });
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin?search=rack"), { waitUntil: "networkidle" }));
      // Keys are heard once the page listens to them. The first leads into the list, wherever they are on the page.
      yield* settled(page);
      yield* go("j", 0);
      yield* press("x");
      yield* asked(() => boxes.first().and(page.locator(":checked")).waitFor());
      assert.strictEqual(yield* ticked, 1);
      yield* go("j", 1);
      yield* go("j", 2);
      yield* press("Shift+X");
      yield* asked(() => boxes.nth(2).and(page.locator(":checked")).waitFor());
      assert.strictEqual(yield* ticked, 3);
      yield* press("a");
      yield* asked(() => inFront.getByLabel("Assigned to").waitFor());
      yield* press("Escape");
      yield* asked(() => inFront.waitFor({ state: "detached" }));

      // A row that was ticked with the mouse counts as the last one as well.
      yield* asked(() => page.goto(at("/admin?search=rack"), { waitUntil: "networkidle" }));
      yield* asked(() => boxes.nth(1).click());
      yield* go("k", 0);
      yield* press("Shift+X");
      yield* asked(() => boxes.first().and(page.locator(":checked")).waitFor());
      assert.strictEqual(yield* ticked, 2);

      // Without a box ticked it is about the row with the focus.
      yield* asked(() => page.goto(at("/admin?search=rack"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* ticked, 0);
      yield* settled(page);
      yield* go("j", 0);
      yield* press("a");
      yield* asked(() => inFront.getByLabel("Assigned to").waitFor());
      assert.strictEqual(yield* ticked, 1);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("go through what waits with each of it beside the list", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const title = "Try the new backup";
      const other = "Delete the old backup";
      for (const [name, dueOn] of [
        [title, "2026-12-01"],
        [other, null],
      ] as const) {
        yield* addTodo(office, name, dueOn);
      }
      const looks = page.getByRole("group", { name: "View" });
      const rows = page.locator(".pane-list tbody tr");
      const current = page.locator(".pane-list tbody [aria-current]");
      const beside = page.locator(".pane-entry");
      const showing = (name: string) => asked(() => beside.getByRole("heading", { name }).waitFor());
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => looks.getByRole("button", { name: "List with preview" }).click());

      // The first entry is there at once, and the page is still that of the queue.
      const first = yield* asked(() => rows.first().getByRole("link").innerText());
      yield* showing(first);
      assert.strictEqual(yield* asked(() => current.innerText()), first);
      assert.deepStrictEqual(yield* asked(() => page.locator("h1:not([aria-level])").allInnerTexts()), ["To do"]);
      assert.match(yield* asked(() => page.title()), /^To do /u);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // They find it like that again, and go through it with the keys.
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* showing(first);
      yield* settled(page);
      yield* asked(() => page.keyboard.press("j"));
      const second = yield* asked(() => rows.nth(1).getByRole("link").innerText());
      yield* showing(second);

      // What is done leaves the list, and stays beside it for whoever wants to take that back.
      yield* asked(() => page.getByRole("link", { name: title }).click());
      yield* showing(title);
      yield* asked(() => beside.getByRole("button", { name: "Mark as done" }).click());
      yield* asked(() => rows.getByText(title).waitFor({ state: "detached" }));
      yield* asked(() => beside.getByRole("button", { name: "Mark as not done" }).click());
      yield* asked(() => rows.getByText(title).waitFor());
      assert.strictEqual(yield* asked(() => current.innerText()), title);

      // On a phone nothing has room beside the list, and a row leads to the thing itself.
      yield* asked(() => page.setViewportSize({ width: 390, height: 844 }));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => rows.getByRole("link", { name: "Renew the contract with the data centre" }).click());
      yield* asked(() => page.waitForURL("**/admin/todos/*"));

      // Whoever removes something goes on with the next, and has nothing left after the last.
      const remove = Effect.gen(function* () {
        yield* asked(() => beside.getByRole("button", { name: "More" }).click());
        yield* asked(() => beside.getByRole("button", { name: "Delete" }).click());
        yield* asked(() => page.locator("dialog[open]").getByRole("button", { name: "Delete" }).click());
      });
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin?search=backup"), { waitUntil: "networkidle" }));
      yield* showing(title);
      yield* remove;
      yield* showing(other);
      yield* asked(() => rows.getByText(title).waitFor({ state: "detached" }));
      yield* remove;
      yield* asked(() => beside.getByText("Nothing waiting").waitFor());

      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => looks.getByRole("button", { name: "List", exact: true }).click());
      yield* asked(() => beside.waitFor({ state: "detached" }));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => beside.count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("mark a to-do as done where it waits, and take that back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const title = "Renew the contract with the data centre";
      const row = page.locator(".records tbody tr", { hasText: title });
      const isOpen = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/todos")));
        return String.includes(title)(yield* asked(() => response.text()));
      });
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => row.getByRole("checkbox").click());
      yield* asked(() => page.getByRole("button", { name: "Mark as done" }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      assert.isFalse(yield* isOpen);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => row.waitFor());
      // It waits again, as it did before.
      assert.isTrue(yield* isOpen);

      // All to-dos are found by the name of their page, which is not in the menu.
      yield* asked(() => page.keyboard.press("Control+k"));
      yield* asked(() => page.keyboard.type("to-do list"));
      yield* asked(() => page.getByRole("option", { name: "To-do list" }).click());
      yield* asked(() => page.waitForURL("**/admin/todos"));
      yield* asked(() => page.getByRole("navigation", { name: "Path" }).getByRole("link", { name: "To do" }).click());

      yield* asked(() => page.locator("main .views").first().getByRole("link", { name: "Done" }).click());
      yield* asked(() => page.waitForURL("**/admin/done"));
      yield* asked(() => page.locator("main table").getByText(title).first().waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("write down what is to be done about a customer, step by step, until it is done", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const title = "Ask how the move went";
      const inFront = page.locator("dialog[open]");
      const row = page.locator("main table tbody tr", { hasText: title });
      const figures = page.locator("main .figures");
      const log = page.locator("main .log");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main .views").first().getByRole("link", { name: "To-do list" }).click());
      yield* asked(() => page.waitForURL("**/admin/todos"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.locator("main").getByRole("link", { name: "New to-do" }).click());
      yield* asked(() => inFront.getByLabel("To-do", { exact: true }).fill(title));
      // It is found by a part of its name, and by nothing that has no page.
      yield* asked(() => inFront.getByRole("combobox", { name: "Related to" }).click());
      yield* asked(() => page.keyboard.type("schmidt"));
      yield* asked(() =>
        page
          .getByRole("option", { name: /^Lena Schmidt/u })
          .first()
          .click(),
      );
      yield* asked(() => inFront.getByRole("button", { name: "Add step" }).click());
      yield* asked(() => inFront.getByLabel("Step", { exact: true }).fill("Find a time"));
      yield* asked(() => inFront.getByRole("button", { name: "Add step" }).click());
      yield* asked(() => inFront.getByLabel("Step", { exact: true }).last().fill("Call"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => row.getByText("0 / 2").waitFor());
      yield* asked(() => row.getByRole("link", { name: "Lena Schmidt" }).waitFor());

      yield* asked(() => row.getByRole("link", { name: title }).click());
      yield* asked(() => page.waitForURL(/\/admin\/todos\/[\da-f-]+$/u));
      yield* asked(() => page.getByRole("checkbox", { name: "Done: Find a time" }).click());
      yield* asked(() => figures.getByText("1 / 2").waitFor());
      yield* asked(() => log.getByText("Marked the step “Find a time”").first().waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // Whoever empties the field says that it is about nothing. The step that is done stays so.
      yield* asked(() => page.locator("main").getByRole("link", { name: "Edit" }).click());
      yield* asked(() => inFront.getByRole("combobox", { name: "Related to" }).fill(""));
      yield* asked(() => inFront.getByLabel("Step", { exact: true }).last().fill("Call them"));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => figures.getByText("Lena Schmidt").waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("checkbox", { name: "Done: Call them" }).waitFor());
      yield* asked(() => figures.getByText("1 / 2").waitFor());

      yield* asked(() => page.getByRole("button", { name: "Mark as done" }).click());
      yield* asked(() => page.getByRole("button", { name: "Mark as not done" }).waitFor());

      // In the list a tick is enough, both ways.
      yield* asked(() => page.goto(at("/admin/todos?state=done"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("checkbox", { name: `Done: ${title}` }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      yield* asked(() => page.getByLabel("Status").selectOption({ label: "Not done" }));
      yield* asked(() => page.getByRole("checkbox", { name: `Done: ${title}` }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("button", { name: "Undo" }).last().click());
      yield* asked(() => row.waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("begin a to-do on the page of what it is about", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => page.locator("main .head").getByRole("link", { name: "New to-do" }).click());
      const about = page.locator("dialog[open]").getByRole("combobox", { name: "Related to" });
      yield* asked(() => about.waitFor());
      yield* settled(page);
      assert.strictEqual(yield* asked(() => about.inputValue()), "Lena Schmidt");
    }).pipe(Effect.scoped),
  );

  it.effect("keep all of a menu within the window, however much is in it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first().click());
      const button = page.locator("main .head").getByRole("button", { name: "More" });
      const menu = page.locator("main .head .menu-body");
      yield* asked(() => button.waitFor());
      yield* settled(page);
      yield* Effect.forEach([wide, { ...wide, height: 600 }, narrow], (size) =>
        Effect.gen(function* () {
          yield* asked(() => page.setViewportSize(size));
          yield* asked(() => button.click());
          const { height, y } = yield* boxOf(menu);
          assert.isAtLeast(y, 0);
          assert.isAtMost(y + height, size.height);
          // The page behind it stays where it is while somebody goes through it.
          const before = yield* asked(() => page.evaluate(() => scrollY));
          yield* asked(() => menu.locator(".menu-entry").last().scrollIntoViewIfNeeded());
          assert.strictEqual(yield* asked(() => page.evaluate(() => scrollY)), before);
          yield* asked(() => page.keyboard.press("Escape"));
          yield* asked(() => menu.waitFor({ state: "hidden" }));
        }),
      );
      yield* asked(() => page.setViewportSize(wide));
    }).pipe(Effect.scoped),
  );

  it.effect("send a form by a key from any of its fields, also from one with keys of its own", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const sent: Array<string> = [];
      page.on("request", (request) => {
        if (request.method() !== "GET") sent.push(`${request.method()} ${new URL(request.url()).pathname}`);
      });
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/todos"), { waitUntil: "networkidle" }));
      for (const [title, role, name] of [
        ["Write to the owner", "textbox", "To-do"],
        ["Look at the invoice", "combobox", "Related to"],
      ] as const) {
        yield* asked(() => page.locator("main").getByRole("link", { name: "New to-do" }).click());
        yield* asked(() => inFront.getByLabel("To-do", { exact: true }).fill(title));
        yield* asked(() => inFront.getByRole(role, { name, exact: true }).focus());
        yield* asked(() => page.keyboard.press("Control+Enter"));
        yield* asked(() => page.locator("main table tbody tr", { hasText: title }).waitFor());
      }
      // In the search among the texts that are ready, Enter alone is not meant for the form.
      yield* asked(() => page.goto(at("/admin/tickets/new"), { waitUntil: "networkidle" }));
      const wrong = page.locator("main [aria-invalid=true]");
      yield* asked(() => page.getByRole("button", { name: "Placeholders" }).click());
      yield* asked(() => page.getByRole("searchbox", { name: "Search by name" }).focus());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* settled(page);
      assert.strictEqual(yield* asked(() => wrong.count()), 0);
      yield* asked(() => page.keyboard.press("Control+Enter"));
      yield* asked(() => wrong.first().waitFor());
      assert.deepStrictEqual(sent, Array.replicate(`POST ${at("/api/staff/todos")}`, 2));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("list all that a search finds, by kind, and make what is new for the customer whose page is open", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const views = page.locator("main .views").first();
      const rows = page.locator("main table tbody tr");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => page.keyboard.press("Control+k"));
      yield* asked(() => page.keyboard.type("schmidt"));
      yield* asked(() =>
        page
          .getByRole("option", { name: /^Lena Schmidt/u })
          .first()
          .waitFor(),
      );
      yield* asked(() => page.keyboard.press("Control+Enter"));
      yield* asked(() => page.waitForURL("**/admin/search?q=schmidt"));
      yield* asked(() => views.getByRole("link", { name: /^Invoices/u }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => views.getByRole("link", { name: /^Tickets/u }).click());
      yield* asked(() => page.waitForURL("**/admin/search?q=schmidt&kind=Ticket"));
      // Her name is nowhere in it. It is hers.
      yield* asked(() => rows.getByRole("link", { name: "Umlaute im Domainnamen" }).waitFor());
      yield* asked(() => rows.getByText("Domain", { exact: true }).first().waitFor({ state: "detached" }));
      const kinds = yield* asked(() => rows.locator("td[data-name=Type]").allInnerTexts());
      assert.deepStrictEqual(Array.dedupe(kinds), ["Ticket"]);

      const making = page.locator(".create");
      const inFront = page.locator("dialog[open]");
      const customer = page.locator("main").getByText("Lena Schmidt").first();
      // Whoever is on no page of a customer is asked for whom it is.
      yield* asked(() => making.getByRole("button", { name: "New" }).click());
      yield* asked(() => making.getByRole("link", { name: "Enter service" }).click());
      yield* asked(() => inFront.getByRole("combobox", { name: "Customer" }).waitFor());
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => page.waitForURL(/\/admin\/customers\/[\da-f-]+$/u));
      yield* asked(() => making.getByRole("button", { name: "New" }).click());
      yield* asked(() => making.getByRole("link", { name: "Enter service" }).click());
      yield* asked(() => page.waitForURL(/\/admin\/customers\/[\da-f-]+\/new-service$/u));
      yield* asked(() => customer.waitFor());

      // The keys know the page that is open when they are pressed, and not the one on which they were first heard.
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("navigation").getByRole("link", { name: "Customers" }).first().click());
      yield* asked(() => page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => page.waitForURL(/\/admin\/customers\/[\da-f-]+$/u));
      yield* asked(() => page.keyboard.press("n"));
      yield* asked(() => page.keyboard.press("t"));
      yield* asked(() => page.waitForURL(/\/admin\/tickets\/new\?customer=/u));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("tell staff at the bell where they were named and what they watch, which is read once it is open", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const place = page.locator(".told");
      const inFront = page.locator("dialog[open]");
      const bell = place.getByRole("button", { name: "Notifications" });
      const named = inFront.getByRole("listitem").filter({ hasText: "Lena has called about this as well." });
      const menu = page.locator("main .head").getByRole("button", { name: "More" });
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => place.locator(".count").waitFor());
      yield* asked(() => bell.click());
      yield* asked(() => place.locator(".count").waitFor({ state: "detached" }));
      // It is still to be seen what was new.
      assert.strictEqual(yield* asked(() => named.getByRole("img", { name: "Unread" }).count()), 1);
      yield* asked(() => inFront.getByRole("button", { name: /^System/u }).click());
      yield* asked(() => named.waitFor({ state: "detached" }));
      yield* asked(() => inFront.getByRole("button", { name: /^Mentions/u }).click());
      yield* asked(() => named.waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => bell.click());
      yield* asked(() => named.waitFor());
      assert.strictEqual(yield* asked(() => inFront.getByRole("img", { name: "Unread" }).count()), 0);

      yield* asked(() => named.getByRole("link").click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Umlaute im Domainnamen" }).waitFor());
      assert.strictEqual(yield* asked(() => inFront.count()), 0);

      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("button", { name: "Watch", exact: true }).click());
      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("button", { name: "Stop watching" }).click());
      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("button", { name: "Watch", exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("name the keys as the keyboard of whoever looks has them", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const written = (userAgent?: string) =>
        Effect.gen(function* () {
          const context = yield* visitor(yield* browsers, {
            baseURL: url,
            locale: "en",
            ...(userAgent === undefined ? {} : { userAgent }),
          });
          yield* signIn(context, url, "staff", "ada@example.com");
          const page = yield* opened(context);
          const problems = listenTo(page);
          yield* asked(() => page.setViewportSize(wide));
          yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
          yield* settled(page);
          yield* asked(() => page.keyboard.press("Control+k"));
          yield* asked(() => page.locator("dialog[open]").getByRole("combobox").fill("Lena"));
          yield* asked(() => page.getByRole("button", { name: /^Show all results/u }).waitFor());
          assert.deepStrictEqual(problems, []);
          return (yield* asked(() => page.locator("#app").textContent())) ?? "";
        });
      const mac = yield* written(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
      );
      const other = yield* written();
      assert.notInclude(mac, "Ctrl");
      assert.notInclude(other, "⌘");
      // The search names two, the list of the keys three, and the menu of the account one.
      assert.lengthOf(String.split("⌘")(mac), 7);
      assert.lengthOf(String.split("Ctrl")(other), 7);
    }).pipe(Effect.scoped),
  );

  it.effect("let a colleague ask for a page that is not for them", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", "grace@example.com");
      const theirs = yield* opened(context);
      yield* asked(() => theirs.goto(at("/admin/disputes"), { waitUntil: "networkidle" }));
      yield* asked(() => theirs.getByRole("heading", { level: 1, name: "No access" }).waitFor());
      assert.deepStrictEqual(yield* asked(() => theirs.locator("main .crumbs li").allInnerTexts()), [
        "Billing",
        "Disputes",
      ]);
      yield* asked(() => theirs.locator("main .figures").getByText("Ada", { exact: false }).waitFor());
      assert.deepStrictEqual(yield* obstacles(theirs), []);
      yield* asked(() => theirs.getByRole("button", { name: "Request permission" }).click());
      yield* asked(() => theirs.getByText("Permission requested").waitFor());

      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const request = page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: "Permission request", exact: true }) })
        .last();
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() =>
        page
          .locator("main .views")
          .first()
          .getByRole("link", { name: /^Permission requests/u })
          .click(),
      );
      yield* asked(() => page.locator(".records tbody").getByRole("link", { name: "Grace Hopper" }).click());
      yield* asked(() => request.getByText("Billing", { exact: false }).waitFor());
      yield* asked(() => request.getByRole("button", { name: "Decline" }).click());
      yield* asked(() => request.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);

      yield* asked(() => theirs.reload({ waitUntil: "networkidle" }));
      yield* asked(() => theirs.getByRole("button", { name: "Request permission" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("give a colleague what waits for their role, with nothing that is for others", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", "grace@example.com");
      const theirs = yield* opened(context);
      yield* asked(() => theirs.setViewportSize(wide));
      yield* asked(() => theirs.goto(at("/admin?assignee=all"), { waitUntil: "networkidle" }));
      const shelves = theirs.locator("main .views").first();
      yield* asked(() => shelves.getByRole("link", { name: /^Tickets/u }).waitFor());
      assert.strictEqual(yield* asked(() => shelves.getByRole("link", { name: /^Orders/u }).count()), 0);
      // It was a colleague who was named.
      yield* asked(() => theirs.getByRole("button", { name: "Notifications" }).waitFor());
      assert.strictEqual(yield* asked(() => theirs.locator(".told .count").count()), 0);
    }).pipe(Effect.scoped),
  );

  it.effect("keep a list under a name as it is narrowed down, for oneself or for everyone who may see it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const views = page.locator("main .views").first();
      const conditions = inFront.getByLabel("Condition", { exact: true });
      const values = inFront.getByLabel("Value", { exact: true });
      const matches = inFront.getByRole("status");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/customers?owing=any"), { waitUntil: "networkidle" }));
      const owing = yield* asked(() => page.locator(".records tbody tr").count());

      yield* asked(() => views.getByRole("link", { name: "Save current view" }).click());
      yield* asked(() => inFront.getByLabel("Name", { exact: true }).fill("In debt"));
      yield* asked(() => matches.getByText(`${owing}`, { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => conditions.locator("option:checked").innerText()), "To be paid");
      yield* asked(() => inFront.getByRole("button", { name: "New condition" }).click());
      // As long as it says nothing, nobody can count what it leaves.
      yield* asked(() => matches.getByText("–").waitFor());
      yield* asked(() => conditions.last().selectOption({ label: "Status" }));
      yield* asked(() => values.last().selectOption({ label: "Not closed" }));
      yield* asked(() => matches.getByText(`${owing}`, { exact: true }).waitFor());
      yield* asked(() => inFront.getByLabel("All staff").check());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Save", exact: true }).click());

      // It leads to what was saved, and is the view that is open now.
      const open = views.locator("[aria-current]");
      yield* asked(() => open.getByText("In debt").waitFor());
      const { searchParams } = new URL(page.url());
      assert.sameMembers([...searchParams.keys()], ["owing", "status"]);
      assert.strictEqual(yield* asked(() => open.locator(".views-count").innerText()), `${owing}`);
      assert.strictEqual(yield* asked(() => open.count()), 1);

      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", "grace@example.com");
      const theirs = yield* opened(context);
      yield* asked(() => theirs.setViewportSize(wide));
      yield* asked(() => theirs.goto(at("/admin/tickets?tag=dns"), { waitUntil: "networkidle" }));
      yield* asked(() => theirs.getByRole("link", { name: "Save current view" }).click());
      // Only whoever may change settings makes views for others.
      yield* asked(() => theirs.locator("dialog[open]").getByLabel("Name", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => theirs.locator("dialog[open]").getByLabel("All staff").count()), 0);

      yield* asked(() => views.getByRole("link", { name: "Edit view" }).click());
      // What is saved stands in the order in which the list knows it.
      assert.deepStrictEqual(yield* asked(() => conditions.locator("option:checked").allInnerTexts()), [
        "Status",
        "To be paid",
      ]);
      yield* asked(() => inFront.getByRole("button", { name: "Remove" }).last().click());
      yield* asked(() => inFront.getByLabel("Name", { exact: true }).fill("All but closed"));
      yield* asked(() => inFront.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => open.getByText("All but closed").waitFor());
      yield* asked(() => page.waitForURL((address) => address.search === "?status=open"));

      yield* asked(() => views.getByRole("link", { name: "Edit view" }).click());
      yield* asked(() => inFront.getByRole("button", { name: "Delete", exact: true }).click());
      yield* asked(() =>
        page
          .getByRole("alertdialog", { name: /All but closed/u })
          .getByRole("button", { name: "Delete" })
          .click(),
      );
      yield* asked(() => views.getByText("All but closed").waitFor({ state: "detached" }));

      // The form has no field for a customer, and what it cannot show stays in the view.
      const lena = page.locator("main").getByRole("link", { name: "Lena Schmidt" }).first();
      const customerId = String.replace(
        /^.*\//u,
        "",
      )(yield* asked(() => lena.evaluate((link: HTMLAnchorElement) => link.href)));
      yield* asked(() => page.goto(at(`/admin/invoices?customerId=${customerId}`), { waitUntil: "networkidle" }));
      yield* asked(() => views.getByRole("link", { name: "Save current view" }).click());
      yield* asked(() => inFront.getByText("Also limited to one record, such as a customer").waitFor());
      yield* asked(() => inFront.getByLabel("Name", { exact: true }).fill("Of Lena"));
      yield* asked(() => inFront.getByRole("button", { name: "New condition" }).click());
      yield* asked(() => conditions.selectOption({ label: "Status" }));
      yield* asked(() => values.selectOption({ label: "Unpaid" }));
      yield* asked(() => inFront.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => open.getByText("Of Lena").waitFor());
      assert.strictEqual(new URL(page.url()).searchParams.get("customerId"), customerId);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let a role leave out a kind of what waits, which has its own page all the same", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/roles"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Support", exact: true }).last().click());
      const kinds = page.getByRole("group", { name: "Workbench", exact: true });
      const toSetUp = kinds.getByRole("checkbox", { name: "Service to set up" });
      assert.isTrue(yield* asked(() => toSetUp.isChecked()));
      assert.isFalse(yield* asked(() => kinds.getByRole("checkbox", { name: "Domain" }).isChecked()));
      yield* asked(() => toSetUp.uncheck());
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Saved").first().waitFor());
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.isFalse(yield* asked(() => toSetUp.isChecked()));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("find a report by its name, with what it comes to, and look at what a month consists of", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.goto(at("/admin/reports"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("searchbox", { name: "Find report" }).fill("income"));
      // What goes out regularly stands below the reports, and has links to them as well.
      const income = main
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name: "Income", exact: true }) })
        .first();
      // What it comes to follows once it is counted, which the list does not wait for.
      yield* asked(() => income.getByText(/^\D?[\d,.]+$/u).waitFor());
      assert.strictEqual(yield* asked(() => main.getByRole("link", { name: "Credit balances" }).count()), 0);
      yield* asked(() => income.getByRole("link").click());
      yield* asked(() => page.waitForURL("**/admin/reports/income"));
      yield* asked(() => main.getByRole("heading", { name: "Payments and refunds" }).waitFor());
      // Somebody who hears the page learns the same as somebody who sees the arrow.
      yield* asked(() =>
        main
          .getByText(/ (?:more|less)$|^(?:Unchanged|None before)$/iu)
          .first()
          .waitFor(),
      );
      // The page is about one month, and draws those before it as well.
      const months = main.locator(".chart").first().getByRole("link");
      assert.strictEqual(yield* asked(() => months.count()), 12);
      yield* asked(() => months.nth(10).click());
      yield* asked(() => page.waitForURL(/\/admin\/reports\/income\?from=\d{4}-\d{2}-01&until=/u));
      // Nothing was paid then, as the installation is of today.
      yield* asked(() => main.getByText("No data").first().waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => main.getByRole("link", { name: /^INV-/u }).first().click());
      yield* asked(() => page.waitForURL("**/admin/invoices/*"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say which customers are there", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", "lena@example.com");
      const page = yield* opened(yield* Office);
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: /^Customers online/u }).click());
      yield* asked(() => page.waitForURL("**/admin/customers?view=online"));
      yield* asked(() => page.locator("main table").getByRole("link", { name: "Lena Schmidt" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("tick at a line by hand what the operator has decided about taxes", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const forProspect = asked(() => page.getByRole("combobox").first().selectOption({ label: "Without an account" }));
      const taxed = page.getByLabel("Taxable", { exact: true });
      yield* asked(() => page.goto(at("/admin/quotes/new")));
      yield* forProspect;
      assert.isTrue(yield* asked(() => taxed.isChecked()));
      yield* asked(() => page.goto(at("/admin/settings/taxes")));
      yield* asked(() => page.getByLabel("Tax lines written by hand").uncheck());
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      // It holds once it is published, and the others that wait in the sample do not matter here.
      yield* asked(() => page.getByRole("link", { name: /^Publish \d+ changes$/ }).click());
      yield* asked(() => page.getByRole("button", { name: /^Publish \d+ changes$/ }).click());
      yield* asked(() => page.getByText(/^Version \d+ published$/).waitFor());
      yield* asked(() => page.goto(at("/admin/quotes/new")));
      yield* forProspect;
      assert.isFalse(yield* asked(() => taxed.isChecked()));
      yield* asked(() => page.getByRole("button", { name: "Add line" }).click());
      assert.isFalse(yield* asked(() => taxed.last().isChecked()));
    }).pipe(Effect.scoped),
  );

  it.effect("make a key for a program by one choice, with a call that works at once", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/profile/keys")));
      yield* asked(() => page.getByRole("link", { name: "New key" }).click());
      yield* asked(() => page.waitForURL("**/keys/new"));
      yield* asked(() => page.getByLabel("Purpose").fill("Website"));
      const template = page.getByLabel("Template");
      const box = (name: string) => page.getByRole("checkbox", { name, exact: true });
      assert.isFalse(yield* asked(() => box("Billing: See").isChecked()));
      yield* asked(() => box("Refunds").check());
      // Whoever pays something back has to see it.
      assert.isTrue(yield* asked(() => box("Billing: See").isChecked()));
      yield* asked(() => box("Billing: See").uncheck());
      assert.isFalse(yield* asked(() => box("Refunds").isChecked()));
      yield* asked(() => template.selectOption({ label: "Accounting export" }));
      assert.isTrue(yield* asked(() => box("Billing: See").isChecked()));
      yield* asked(() => box("Billing: Change").check());
      const chosen = asked(() => template.evaluate((select: HTMLSelectElement) => select.selectedOptions[0]?.label));
      assert.strictEqual(yield* chosen, "Own selection");
      yield* asked(() => box("Billing: Change").uncheck());
      assert.strictEqual(yield* chosen, "Accounting export");
      yield* asked(() => page.getByRole("button", { name: "Create key" }).click());

      const command = page.locator("code", { hasText: "curl" }).locator(".copyable > span").first();
      const [, authorization = "", address = ""] =
        /^curl --header "Authorization: (.+)" (\S+)$/.exec(yield* asked(() => command.innerText())) ?? [];
      const client = yield* HttpClient.HttpClient;
      assert.strictEqual((yield* client.get(address, { headers: { authorization } })).status, 200);
      const { href } = new URL(at("/api/staff/todos"), address);
      assert.strictEqual((yield* client.post(href, { headers: { authorization } })).status, 403);

      // The page has heard of the first call, and the key has one of its own then.
      yield* asked(() => page.getByRole("heading", { name: "Last call" }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Done" }).click());
      yield* asked(() => page.getByRole("heading", { name: "Website", exact: true }).waitFor());
      // Whoever goes back does not find it any more.
      yield* asked(() => page.goBack());
      yield* asked(() => page.getByLabel("Purpose").waitFor());
      assert.notInclude(yield* asked(() => page.content()), String.takeRight(20)(authorization));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("offer what a mail can say to those who type a brace", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const { keyboard } = page;
      yield* asked(() => page.goto(at("/admin/mail-templates/InvoiceCreated"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: "Add value" }).click());
      yield* asked(() => page.getByRole("textbox", { name: "Name", exact: true }).last().fill("Pay"));
      const value = page.getByRole("textbox", { name: "Value", exact: true }).last();
      yield* asked(() => value.fill("by "));
      yield* asked(() => value.press("End"));
      yield* asked(() => keyboard.type("{due"));
      yield* asked(() => page.getByRole("option", { name: "Due date" }).waitFor());
      yield* asked(() => keyboard.press("Enter"));
      yield* asked(() => keyboard.type(", in all "));
      // Whoever does not know a name finds it in the list of all.
      yield* asked(() => page.getByRole("button", { name: "Insert variable" }).last().click());
      yield* asked(() => page.getByRole("option", { name: /^Total/u }).click());
      assert.strictEqual(yield* asked(() => value.inputValue()), "by {{dueOn}}, in all {{total}}");
      // What has been typed is not lost between the keys, and shows at once how it arrives.
      const arrived = page.frameLocator("iframe").locator("tr");
      yield* asked(() => arrived.filter({ hasText: /Pay\s*by [^{]+, in all [^{]+$/ }).waitFor());
      // It can say so of a mail that went out.
      const tried = page.getByRole("combobox", { name: "Preview with" });
      yield* asked(() => tried.selectOption({ index: 1 }));
      const chosen = yield* asked(() => tried.locator("option:checked").textContent());
      const [number] = yield* Effect.fromOption(String.match(/INV-\d+/u)(chosen ?? ""));
      yield* asked(() => page.getByRole("button", { name: "Inbox" }).click());
      yield* asked(() => page.locator(".mail-inbox", { hasText: number }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
    }).pipe(Effect.scoped),
  );
});
