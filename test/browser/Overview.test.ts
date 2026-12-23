/** The first page of staff, and what they make for themselves and others. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, String } from "effect";
import { HttpClient } from "effect/http";
import type { Locator, Page } from "playwright-core";

import { Installation } from "./installation.ts";
import { asked, browsers, entryIn, listenTo, opened, settled, signIn, visitor, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

/** Where something ends, counted from the top of the window. */
const bottomOf = (what: Locator) =>
  Effect.map(
    asked(() => what.boundingBox()),
    (box) => (box === null ? Infinity : box.y + box.height),
  );

/** How often the ticket that the sample gives to Ada stands in what the first page has for its reader. */
const timesForYou = (page: Page) =>
  asked(() => page.getByRole("region", { name: "For you", exact: true }).getByText("Umlaute im Domainnamen").count());

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The pages for staff", (it) => {
  it.effect("show staff what they need first, on a page that asks and announces nothing", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const card = (name: string) => page.getByRole("region", { name, exact: true });
      yield* asked(() => page.setViewportSize({ width: 1280, height: 900 }));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* settled(page);
      const needed = [
        card("Waiting for someone"),
        card("For you").getByRole("link", { name: "Umlaute im Domainnamen" }).first(),
        card("For you").getByRole("checkbox", { name: "“Order two disks for the storage server” is done" }),
        ...(yield* asked(() => card("Orders and income").locator(".chart").all())),
      ];
      assert.isAtLeast(needed.length, 5);
      const bottoms = yield* Effect.forEach(needed, bottomOf);
      assert.deepStrictEqual(
        Array.filter(bottoms, (bottom) => bottom > 900),
        [],
      );
      assert.strictEqual(yield* asked(() => page.locator("[role=dialog]:visible").count()), 0);
      // Of the income somebody who hears the page learns the same as somebody who sees the arrow.
      yield* asked(() =>
        card("Income")
          .getByText(/than before|as before|nothing before/iu)
          .first()
          .waitFor(),
      );

      yield* asked(() => page.setViewportSize({ width: 1600, height: 900 }));
      const widthOf = (selector: string) => asked(() => page.locator(selector).evaluate((found) => found.clientWidth));
      assert.isAtLeast((yield* widthOf(".overview")) / (yield* widthOf("main")), 0.9);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff arrange their first page where its cards are, with a keyboard as well", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const names = asked(() => page.locator(".overview > section > header h2").allInnerTexts());
      const pick = (menu: string, entry: string) =>
        asked(() => page.getByRole("button", { name: menu, exact: true }).focus()).pipe(
          Effect.andThen(asked(() => page.keyboard.press("Enter"))),
          Effect.andThen(asked(() => entryIn(page, entry).focus())),
          Effect.andThen(asked(() => page.keyboard.press("Enter"))),
        );
      const board = page.getByRole("region", { name: "Board", exact: true });
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      const before = yield* names;
      assert.deepStrictEqual(Array.take(before, 2), ["Waiting for someone", "For you"]);

      yield* pick("Arrange “For you”", "Move earlier");
      yield* asked(() => page.getByText("For you is now at place 1 of").waitFor());
      yield* asked(() => page.locator(".overview > section:first-child", { hasText: "For you" }).waitFor());
      const focused = asked(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label")));
      assert.strictEqual(yield* focused, "Arrange “For you”");
      yield* pick("Arrange “Board”", "Fold");
      yield* asked(() => board.getByRole("link").waitFor({ state: "detached" }));
      yield* pick("Arrange “Servers”", "Hide");
      yield* asked(() => page.getByRole("region", { name: "Servers", exact: true }).waitFor({ state: "detached" }));

      // It is the same page all the time, and it is kept.
      assert.strictEqual(new URL(page.url()).pathname, at("/admin"));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      const after = yield* names;
      assert.deepStrictEqual(Array.take(after, 2), ["For you", "Waiting for someone"]);
      assert.notInclude(after, "Servers");
      assert.strictEqual(yield* asked(() => board.getByRole("link").count()), 0);
      yield* asked(() => page.getByRole("button", { name: "Unfold “Board”" }).click());
      yield* asked(() => board.getByRole("link").first().waitFor());
      yield* pick("Arrange this page", "Show “Servers”");
      yield* asked(() => page.getByRole("region", { name: "Servers", exact: true }).waitFor());

      yield* pick("Arrange this page", "As my role has it");
      yield* asked(() => page.getByText("This page is as your role has it").waitFor());
      yield* asked(() => page.locator(".overview > section:first-child", { hasText: "Waiting for someone" }).waitFor());
      assert.deepStrictEqual(yield* names, before);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("tick off a to-do on the first page, and take that back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const title = "Renew the contract with the data centre";
      const box = page.getByRole("checkbox", { name: `“${title}” is done` });
      const isPending = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/todos?status=pending")));
        return String.includes(title)(yield* asked(() => response.text()));
      });
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => box.click());
      yield* asked(() => page.getByText("Done.", { exact: true }).waitFor());
      yield* asked(() => box.waitFor({ state: "detached" }));
      assert.isFalse(yield* isPending);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => box.waitFor());
      assert.isFalse(yield* asked(() => box.isChecked()));
      // It waits again, as it did before.
      assert.isTrue(yield* isPending);
    }).pipe(Effect.scoped),
  );

  it.effect("give a colleague the first page that their role has, with nothing that is for others", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const office = yield* Office;
      const Roles = Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String }));
      const listed = yield* asked(() => office.request.get(at("/api/staff/roles")));
      const roles = yield* Schema.decodeUnknownEffect(Roles)(yield* asked(() => listed.json()));
      const support = yield* Effect.fromOption(Array.findFirst(roles, ({ name }) => name === "Support"));
      const note = { title: "Phone rota", text: "", hue: null, readers: [support.id], editors: [] };
      const headers = { "sec-fetch-site": "same-origin" };
      yield* asked(() => office.request.post(at("/api/staff/board"), { headers, data: note }));

      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", "grace@example.com");
      const theirs = yield* opened(context);
      yield* asked(() => theirs.goto(at("/admin"), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* asked(() => theirs.locator(".overview > section > header h2").allInnerTexts()), [
        "For you",
        "Board",
        "Waiting for someone",
        "Customers online",
        "Staff online",
      ]);
      yield* asked(() => theirs.getByRole("heading", { name: "Phone rota" }).waitFor());
      // It is assigned to a colleague, and it was the colleague who was named in it.
      assert.strictEqual(yield* timesForYou(theirs), 0);

      const page = yield* opened(office);
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* timesForYou(page), 2);
      assert.strictEqual(yield* asked(() => page.getByRole("heading", { name: "Phone rota" }).count()), 0);
      yield* asked(() => page.getByRole("heading", { name: "Telephone" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("tick at a line by hand what the operator has decided about taxes", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const forProspect = asked(() => page.getByRole("combobox").first().click()).pipe(
        Effect.andThen(asked(() => page.getByRole("option").last().click())),
      );
      const taxed = page.getByLabel("Taxed", { exact: true });
      yield* asked(() => page.goto(at("/admin/quotes/new")));
      yield* forProspect;
      assert.isTrue(yield* asked(() => taxed.isChecked()));
      yield* asked(() => page.goto(at("/admin/settings/taxes")));
      yield* asked(() => page.getByLabel("Tax lines written by hand").uncheck());
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Saved").waitFor());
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
      yield* asked(() => page.getByLabel("What is it for?").fill("Website"));
      // All of it is in view as long as nobody opens what goes beyond.
      assert.strictEqual(yield* asked(() => page.evaluate(() => document.documentElement.scrollHeight)), wide.height);
      const readOnly = page.getByRole("radio", { name: "Read only" });
      const billing = page.getByRole("radiogroup", { name: "Billing" });
      const level = (name: string) => billing.getByRole("radio", { name });
      assert.isTrue(yield* asked(() => level("Nothing").isChecked()));
      yield* asked(() => readOnly.click());
      assert.isTrue(yield* asked(() => level("See").isChecked()));
      yield* asked(() => page.locator("summary", { hasText: "Billing" }).click());
      yield* asked(() => page.getByLabel("Refund payments").check());
      yield* asked(() => level("Change").click());
      // What goes further is said where it is closed, too, and is gone with the change.
      yield* asked(() => page.locator("summary", { hasText: "Refund payments" }).waitFor());
      assert.isFalse(yield* asked(() => readOnly.isChecked()));
      yield* asked(() => level("See").click());
      assert.isTrue(yield* asked(() => readOnly.isChecked()));
      yield* asked(() => page.getByRole("button", { name: "Create the key" }).click());

      const command = page.locator("code", { hasText: "curl" }).locator(".copyable > span").first();
      const [, authorization = "", address = ""] =
        /^curl --header "Authorization: (.+)" (\S+)$/.exec(yield* asked(() => command.innerText())) ?? [];
      const client = yield* HttpClient.HttpClient;
      assert.strictEqual((yield* client.get(address, { headers: { authorization } })).status, 200);
      const { href } = new URL(at("/api/staff/todos"), address);
      assert.strictEqual((yield* client.post(href, { headers: { authorization } })).status, 403);

      yield* asked(() => page.getByRole("link", { name: "I have copied it" }).click());
      yield* asked(() => page.getByRole("rowheader", { name: "Website", exact: true }).waitFor());
      // Whoever goes back does not find it any more.
      yield* asked(() => page.goBack());
      yield* asked(() => page.getByLabel("What is it for?").waitFor());
      assert.notInclude(yield* asked(() => page.content()), String.takeRight(20)(authorization));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("offer what a mail can say to those who type a brace", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const text = page.getByRole("textbox", { name: "Text" });
      const { keyboard } = page;
      yield* asked(() => page.goto(at("/admin/mail-templates/InvoiceCreated"), { waitUntil: "networkidle" }));
      yield* asked(() => text.fill("Pay by "));
      yield* asked(() => text.press("End"));
      yield* asked(() => keyboard.type("{due"));
      yield* asked(() => page.getByRole("option", { name: "Due date" }).waitFor());
      yield* asked(() => keyboard.press("Enter"));
      yield* asked(() => keyboard.type(", in all "));
      yield* asked(() => page.getByRole("button", { name: "Total" }).click());
      assert.strictEqual(yield* asked(() => text.inputValue()), "Pay by {{dueOn}}, in all {{total}}");
      // What has been typed is not lost between the keys, and shows at once how it arrives.
      const arrived = page.frameLocator("iframe").locator("p");
      yield* asked(() => arrived.filter({ hasText: /^Pay by [^{]+, in all [^{]+$/ }).waitFor());
    }).pipe(Effect.scoped),
  );
});
