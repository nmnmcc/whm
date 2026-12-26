/** What wsctl is connected with, whether that works, and what else could be connected. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, String, Struct } from "effect";
import type { Page } from "playwright-core";

import { WayView } from "#domain/Payments";

import { asked, listenTo, opened, settled, wide } from "./person.ts";
import { at, looks, Office, services } from "./walk.ts";

const go = (page: Page, address: string) => asked(() => page.goto(at(address), { waitUntil: "networkidle" }));
const seen = (page: Page, text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());
const count = (page: Page, name: string) => asked(() => page.getByRole("link", { name, exact: true }).count());

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The connections", (it) => {
  it.effect("are one list, in which each can be tested", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections");
      const row = (name: string) => page.getByRole("row").filter({ hasText: name });
      const test = (name: string) => asked(() => row(name).getByRole("button", { name: "Test", exact: true }).click());

      yield* test("Bank transfer");
      yield* seen(page, "No test available for Bank transfer");
      yield* test("Orders and tickets");
      yield* seen(page, "Test sent");

      yield* asked(() => page.getByLabel("Type", { exact: true }).selectOption({ label: "Payments" }));
      yield* asked(() => row("Orders and tickets").waitFor({ state: "detached" }));
      assert.strictEqual(yield* count(page, "Bank transfer"), 1);
      assert.include(page.url(), "kind=gateway");

      yield* asked(() => page.getByRole("button", { name: "Test all", exact: true }).click());
      yield* asked(() => page.getByText(/^\d+ connections? tested$/u).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are made from a list of all services, which leads to the form of each", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections");
      yield* asked(() => page.getByRole("link", { name: "New connection", exact: true }).click());
      yield* asked(() => page.getByRole("searchbox", { name: "Name or service" }).fill("moll"));
      yield* asked(() => page.getByRole("row").filter({ hasText: "Stripe" }).waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("link", { name: "Set up: Mollie", exact: true }).click());
      yield* asked(() => page.getByLabel("API key").first().waitFor());
      assert.include(page.url(), "/admin/connections/gateway/mollie");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are applications too, which keep their former secret for some days when they get another one", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections/new");
      yield* asked(() => page.getByRole("link", { name: "Set up: Application", exact: true }).click());
      yield* asked(() => page.getByLabel("Name", { exact: true }).fill("Status page"));
      yield* asked(() => page.getByLabel("Address", { exact: true }).fill("https://status.example"));
      yield* asked(() => page.getByLabel("Return addresses").fill("http://localhost:3000/back"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* seen(page, "Shown only once");
      yield* asked(() => page.getByRole("link", { name: "Continue", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "Status page", level: 1 }).waitFor());

      const secrets = page.locator("section").filter({ hasText: "Client secret" }).locator("tbody tr");
      yield* asked(() => page.getByRole("link", { name: "Replace", exact: true }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByLabel("Former secret").selectOption({ value: "30" }));
      yield* asked(() => front.getByRole("button", { name: "Replace", exact: true }).click());
      yield* asked(() => front.getByText("Shown only once", { exact: true }).waitFor());
      yield* asked(() => front.getByRole("button", { name: "Done", exact: true }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => secrets.count()), 2);

      yield* asked(() => page.getByRole("button", { name: "End now", exact: true }).click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "End now" }).click());
      yield* asked(() => page.getByRole("button", { name: "End now", exact: true }).waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => secrets.count()), 1);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are services to sign in with too, which nobody is offered before the staff say so", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections/new?kind=signIn");
      yield* asked(() => page.getByRole("link", { name: "Set up: GitHub", exact: true }).click());
      // The service asks for it before it gives a client ID.
      yield* asked(() => page.getByText(/\/login\/with\/github$/u).waitFor());
      yield* asked(() => page.getByLabel("Client ID").fill("Iv1.example"));
      yield* asked(() => page.getByLabel("Client secret").fill("a secret"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "GitHub", level: 1 }).waitFor());

      const offers = Effect.gen(function* () {
        yield* settled(page);
        const response = yield* asked(() => page.request.get(at("/login")));
        return yield* asked(() => response.text());
      });
      assert.notInclude(yield* offers, "GitHub");
      yield* asked(() => page.getByRole("button", { name: "Offer", exact: true }).click());
      yield* asked(() => page.getByRole("link", { name: "Stop offering", exact: true }).waitFor());
      assert.include(yield* offers, "GitHub");

      yield* asked(() => page.getByRole("link", { name: "Stop offering", exact: true }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByRole("button", { name: "Stop offering", exact: true }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("button", { name: "Offer", exact: true }).waitFor());
      assert.notInclude(yield* offers, "GitHub");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are mailboxes too, whose address comes first, and whose key says until when it is good", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/mail-accounts/new");
      yield* asked(() => page.getByLabel("E-mail address").fill("letters@nowhere.example"));
      yield* asked(() => page.getByRole("button", { name: "Continue", exact: true }).click());
      // Nobody can tell who keeps it, so somebody has to say so.
      yield* asked(() => page.getByLabel("Provider").selectOption({ label: "SendGrid" }));
      assert.strictEqual(yield* asked(() => page.getByLabel("E-mail address").inputValue()), "letters@nowhere.example");
      yield* asked(() => page.getByLabel("API key").fill("first"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "letters@nowhere.example", level: 1 }).waitFor());

      const row = page.getByRole("row").filter({ hasText: "API key" });
      yield* asked(() => row.getByRole("link", { name: "Replace", exact: true }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByLabel("New value").fill("second"));
      yield* asked(() => front.getByLabel("Valid until").fill("2031-05-04"));
      yield* asked(() => front.getByRole("button", { name: "Replace", exact: true }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => row.getByText(/2031/u).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("send what has not arrived again, and show a message before it is ever sent", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections?kind=hook");
      yield* asked(() => page.locator("main").getByRole("link", { name: "Orders and tickets", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "Orders and tickets", level: 1 }).waitFor());

      // Its events are chosen in front of the page, with how often each has happened and what a message says.
      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByText(/^Selected · \d+$/u).waitFor());
      yield* asked(() => front.getByRole("heading", { name: /^Preview: /u }).waitFor());
      yield* asked(() => front.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));

      yield* asked(() => page.getByRole("button", { name: "Send test", exact: true }).click());
      yield* seen(page, "Test sent");
      yield* asked(() =>
        page.getByRole("navigation", { name: "Deliveries" }).getByRole("link", { name: "All" }).click(),
      );
      yield* asked(() => page.getByRole("row").nth(1).getByRole("link").first().click());
      yield* asked(() => page.getByRole("heading", { name: "Attempts", exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are told of the events that a table ticks for them, as colleagues are", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const box = (name: string) => page.getByTitle(name, { exact: true }).first();
      const isTicked = (name: string) =>
        asked(() => page.getByRole("checkbox", { name, exact: true }).first().isChecked());
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/notifications");
      const row = page.getByRole("row").filter({ hasText: "Payment received" });
      yield* asked(() => row.locator(".late").waitFor());
      yield* asked(() => box("Orders and tickets: Payment received").click());
      yield* asked(() => row.locator(".late").waitFor({ state: "detached" }));
      // Two events of one topic have one box.
      yield* asked(() => box("Ada: Failed tasks").click());
      yield* seen(page, "2 changes");
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* seen(page, "Saved");

      yield* go(page, "/admin/notifications?find=backup");
      yield* asked(() => page.getByRole("link", { name: "All events" }).last().click());
      yield* asked(() => page.getByRole("row").filter({ hasText: "Backup made" }).waitFor());
      assert.include(page.url(), "view=all");
      yield* go(page, "/admin/notifications");
      assert.isTrue(yield* isTicked("Orders and tickets: Payment received"));
      assert.isFalse(yield* isTicked("Ada: Failed tasks"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have a page of their own, on which one secret is replaced without the others", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const save = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).last().click());
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections/gateway/stripe");
      yield* asked(() => page.getByLabel("Secret key").fill("sk_test_1"));
      yield* asked(() => page.getByLabel("Webhook signing secret").fill("whsec_1"));
      // One that is not offered yet is not tried, and Stripe is not asked by a test.
      yield* asked(() => page.getByLabel("Offer to customers").uncheck());
      yield* save("Save");
      yield* asked(() => page.getByRole("heading", { name: "Credentials", exact: true }).waitFor());

      const row = page.getByRole("row").filter({ hasText: "Webhook signing secret" });
      yield* asked(() => row.getByRole("link", { name: "Replace", exact: true }).click());
      yield* asked(() => page.getByLabel("New value").fill("whsec_2"));
      yield* asked(() => page.getByLabel("Former value").selectOption({ label: "Valid for 1 day" }));
      yield* save("Replace");
      yield* asked(() => page.getByText(/^Former value valid until/u).waitFor());
      assert.isFalse(String.includes("secret=")(page.url()));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are ways to pay that the operator names, puts in order, and offers to some", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const stored = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/ways")));
        return yield* Schema.decodeUnknownEffect(Schema.Array(WayView))(yield* asked(() => response.json()));
      });
      const order = Effect.map(stored, (all) =>
        Array.filter(Array.map(all, Struct.get("gateway")), (name) => name === "stripe" || name === "banktransfer"),
      );
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/payment-methods");
      yield* asked(() => page.locator("main").getByRole("link", { name: "Bank transfer" }).first().click());
      yield* asked(() => page.getByLabel("Name for customers").first().fill("By bank"));
      yield* asked(() => page.getByRole("checkbox", { name: "Agencies", exact: true }).check());
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.locator("main").getByRole("link", { name: "By bank", exact: true }).waitFor());
      yield* settled(page);

      // A box holds at once, and can be taken back.
      const isAtOrder = Effect.map(stored, (all) =>
        Array.some(all, ({ atOrder, gateway }) => gateway === "banktransfer" && atOrder),
      );
      yield* asked(() => page.getByTitle("By bank: Orders", { exact: true }).click());
      yield* asked(() => page.getByRole("button", { name: "Undo" }).waitFor());
      assert.isFalse(yield* isAtOrder);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* seen(page, "Undone");
      yield* settled(page);
      assert.isTrue(yield* isAtOrder);

      // With the keyboard: lift it, up by one, put it down.
      assert.deepStrictEqual(yield* order, ["banktransfer", "stripe"]);
      const handle = page.getByRole("row").filter({ hasText: "Stripe" }).getByRole("button");
      yield* asked(() => handle.focus());
      yield* asked(() => page.keyboard.press("Space"));
      yield* asked(() => page.keyboard.press("ArrowUp"));
      yield* asked(() => page.keyboard.press("Space"));
      yield* settled(page);
      assert.deepStrictEqual(yield* order, ["stripe", "banktransfer"]);

      // What a customer is offered depends on their group. A way that is off is offered to nobody.
      const pick = Effect.fnUntraced(function* (name: string) {
        yield* asked(() => page.getByRole("combobox", { name: "Customer", exact: true }).fill(name));
        yield* asked(() => page.getByRole("option").filter({ hasText: name }).first().click());
        yield* asked(() => page.getByRole("link", { name, exact: true }).waitFor());
        return yield* asked(() => page.getByRole("row").filter({ hasText: "By bank" }).last().innerText());
      });
      assert.include(yield* pick("Lena Schmidt"), "Available");
      assert.include(yield* pick("João Souza"), "Other customer groups");
      yield* asked(() => page.locator(".toast").first().waitFor({ state: "detached" }));
      yield* looks(page, problems);
    }).pipe(Effect.scoped),
  );
});
