/** The rules of the operator on the pages: they wait in a draft, are published as a version, and can be restored. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";
import type { Page } from "playwright-core";

import { password } from "#demo/Browser";
import { colleagueEmail, staffEmail } from "#demo/Sample";
import { Page as PageOf } from "#domain/Page";
import { SettingsForm } from "#domain/Settings";
import { SettingsDraft, SettingsVersion } from "#domain/SettingsVersions";

import { Installation } from "./installation.ts";
import {
  asked,
  browsers,
  cutOff,
  giveDevice,
  listenTo,
  narrow,
  obstacles,
  opened,
  signIn,
  visitor,
  wide,
} from "./person.ts";
import { at, Office, services } from "./walk.ts";

/** Gives somebody who is signed in a passkey on the computer whose page that is. */
const keep = Effect.fnUntraced(function* (own: Page, name: string) {
  yield* giveDevice(own);
  yield* asked(() => own.goto(at("/admin/profile/security?edit=passkey"), { waitUntil: "networkidle" }));
  yield* asked(() => own.locator("dialog[open] [name=name]").fill(name));
  yield* asked(() => own.locator("dialog[open] button[type=submit]").click());
  yield* asked(() => own.locator("dialog[open] li code").first().waitFor());
});

const teal = {
  name: "teal.svg",
  mimeType: "image/svg+xml",
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 30"><path fill="teal" d="M0 0h90v30H0z"/></svg>',
  ),
};

/** A part of the pages for customers. */
const partOf = (part: string) => `[data-part=${part}]`;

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
      // The sample has published some versions, and more as it grows.
      const before = yield* Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/settings/versions")));
        const { entries } = yield* Schema.decodeUnknownEffect(Schema.toCodecJson(PageOf(SettingsVersion)))(
          yield* asked(() => response.json()),
        );
        return Array.head(entries).pipe(Option.match({ onNone: () => 0, onSome: ({ number }) => number }));
      });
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
      const { promise: isTaken, resolve: come } = Promise.withResolvers<void>();
      const version = `**/api/staff/settings/versions/${before + 1}`;
      yield* asked(() => page.route(version, (route) => isTaken.then(() => route.continue()), { times: 1 }));
      yield* press("Publish 2 changes");
      yield* seen(`Version ${before + 1} published`);
      yield* asked(() => page.getByRole("link", { name: `Version\u00A0${before + 1}` }).waitFor());
      yield* seen("Longer passwords");
      const published = yield* now;
      assert.deepStrictEqual(
        [published.panelPasswordLength, published.suspendAfter, published.terminateAfter],
        [24, 3, 60],
      );

      // The press counts although what the version changed has not arrived on the page.
      yield* press("Undo");
      yield* seen(`Version ${before + 2} published`);
      come();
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

  it.effect("show how the pages would look, while colours are chosen and once they wait", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/settings/look"), { waitUntil: "networkidle" }));
      const colour = page.locator("[name=brandColor]");
      const corners = (shape: string) => page.getByRole("radio", { name: shape }).check();
      /**
       * The colour of the button for the search on the first page, and how round it is where no field joins it. Another
       * frame may come in the place of one at any moment, so the page around them is asked, which stays.
       */
      const becomes = (mode: "Dark" | "Light", look: string) =>
        asked(() =>
          page.waitForFunction(
            ([title, wanted]) => {
              const frame = document.querySelector<HTMLIFrameElement>(`iframe[title="${title}"]`);
              const button = frame?.contentDocument?.querySelector("main form button");
              if (button === null || button === undefined) return false;
              const { backgroundColor, borderEndEndRadius } = getComputedStyle(button);
              return `${backgroundColor} ${borderEndEndRadius}` === wanted;
            },
            [`Preview · Home · ${mode}`, look] as const,
          ),
        );
      yield* becomes("Light", "rgb(10, 10, 10) 0px");
      yield* becomes("Dark", "rgb(255, 255, 255) 0px");

      yield* asked(() => colour.fill("#0a6549"));
      yield* asked(() => corners("Slightly rounded"));
      yield* becomes("Light", "rgb(10, 101, 73) 5px");
      yield* asked(() => page.getByText("Published: #0a0a0a").waitFor());

      // What waits is there without the form as well, and nobody else sees it.
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByText("Saved", { exact: true }).first().waitFor());
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      yield* becomes("Light", "rgb(10, 101, 73) 5px");
      const { url } = yield* Installation;
      const stranger = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => stranger.goto(at("/"), { waitUntil: "networkidle" }));
      const theirs = stranger.getByRole("button", { name: "Search" }).first();
      assert.strictEqual(
        yield* asked(() => theirs.evaluate((shown) => getComputedStyle(shown).backgroundColor)),
        "rgb(10, 10, 10)",
      );

      yield* asked(() => page.getByRole("button", { name: "Undo", exact: true }).click());
      yield* asked(() => corners("Square"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* becomes("Light", "rgb(10, 10, 10) 0px");
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have the files of the look in the draft, where the preview shows them", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/settings/look"), { waitUntil: "networkidle" }));
      const shown = (mode: "Dark" | "Light") =>
        page.frameLocator(`iframe[title="Preview · Home · ${mode}"]`).locator(".brand-logo").first();
      yield* asked(() => page.getByLabel("Logo · Choose file", { exact: true }).setInputFiles(teal));
      yield* asked(() => page.getByRole("link", { name: "teal.svg" }).waitFor());
      yield* asked(() => shown("Light").waitFor());
      yield* asked(() => shown("Dark").waitFor());
      // What is no picture says so beside its name, and leaves the others alone.
      const wrong = { name: "logo.png", mimeType: "image/png", buffer: Buffer.from("no picture") };
      yield* asked(() => page.getByLabel("Icon · Choose file", { exact: true }).setInputFiles(wrong));
      yield* asked(() => page.getByRole("alert").first().waitFor());

      const { url } = yield* Installation;
      const stranger = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => stranger.goto(at("/"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => stranger.locator(".brand-logo").count()), 0);

      yield* asked(() => page.getByRole("button", { name: "Logo · Undo" }).click());
      yield* asked(() => page.getByRole("link", { name: "teal.svg" }).waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(yield* obstacles(page), []);
      // The browser reports what was turned down, and so does whoever listens to it.
      assert.lengthOf(problems, 2);
    }).pipe(Effect.scoped),
  );

  it.effect("are found by their name, and changed there", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const seen = (text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());
      const find = (text: string) =>
        asked(() => page.getByRole("searchbox", { name: "Search settings" }).first().fill(text));
      const row = (name: string) => page.getByRole("row").filter({ hasText: name });
      yield* asked(() => page.setViewportSize(wide));

      // From any page of the settings.
      yield* asked(() => page.goto(at("/admin/settings/company"), { waitUntil: "networkidle" }));
      yield* find("network status");
      yield* asked(() => page.getByRole("link", { name: "1 setting", exact: true }).click());
      yield* asked(() =>
        page.getByRole("combobox", { name: "Visibility of the network status" }).selectOption({ label: "Only staff" }),
      );
      // What was changed stays while something else is looked for.
      yield* find("unpaid orders");
      yield* asked(() => page.getByRole("textbox", { name: "Cancel unpaid orders" }).fill("21"));
      yield* asked(() => row("Cancel unpaid orders").getByRole("button", { name: "Undo" }).waitFor());
      yield* seen("2 changes");
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* seen("Saved");
      const response = yield* asked(() => office.request.get(at("/api/staff/settings/draft")));
      const { rules } = yield* Schema.decodeUnknownEffect(Schema.toCodecJson(SettingsDraft))(
        yield* asked(() => response.json()),
      );
      assert.deepStrictEqual([rules.networkReaders, rules.cancelOrdersAfter], ["nobody", 21]);

      yield* find("departments");
      yield* asked(() => page.locator("main").getByRole("link", { name: "Departments", exact: true }).waitFor());
      yield* find("service suspended");
      yield* asked(() => page.getByRole("link", { name: "Service suspended", exact: true }).waitFor());
      yield* find("nothing like this");
      yield* seen("Nothing found");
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

  it.effect("number documents, and say before that a number would be given twice", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/numbers"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Debit note", exact: true }).click());
      const form = page.getByRole("dialog");
      yield* asked(() => form.getByLabel("Begins anew").selectOption({ label: "From 1 each year" }));
      yield* asked(() => form.getByText("Given twice").first().waitFor());
      yield* asked(() => form.getByLabel("Format").fill("D-{NUMBER}-"));
      yield* asked(() => form.getByRole("button", { name: "{YEAR}" }).click());
      yield* asked(() => form.getByText("Given twice").first().waitFor({ state: "detached" }));
      yield* asked(() => form.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("row").filter({ hasText: "D-{NUMBER}-{YEAR}" }).waitFor());

      // What has no numbers of its own counts with the invoices, and stands in the list all the same.
      const own = page.getByRole("switch", { name: "Own numbers: Credit note" });
      yield* asked(() => own.click());
      yield* asked(() => page.getByText("Counted with the invoices").waitFor());
      yield* asked(() => own.click());
      yield* asked(() => page.getByText("Counted with the invoices").waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show what another default currency converts, and ask for its code", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/currencies"), { waitUntil: "networkidle" }));
      const row = (name: string) => page.getByRole("row").filter({ hasText: name });
      yield* asked(() => row("USD").getByRole("link", { name: "Make default" }).click());
      const form = page.getByRole("dialog");
      yield* asked(() => form.getByRole("row").filter({ hasText: "Rate per hour" }).waitFor());
      yield* asked(() => form.getByLabel("Type USD to confirm").fill("eur"));
      yield* asked(() => form.getByRole("button", { name: "Make default" }).click());
      yield* asked(() => form.getByText("Confirmation required").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => row("EUR").getByText("Default", { exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say who pays which tax for a product, by the country that is chosen", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/tax-rules"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main").getByLabel("Country").selectOption({ label: "Germany" }));
      const row = (name: string) => page.getByRole("row").filter({ hasText: name });
      yield* asked(() => row("Germany, private person").getByText("VAT 19%").waitFor());
      yield* asked(() => row("Germany, company, number confirmed").getByText("Reverse charge").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what a mail said, and put it beside the text of today, to be taken back in parts", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
      const saved = asked(() => page.getByText("Saved", { exact: true }).waitFor());
      const add = page.getByRole("button", { name: "Text", exact: true });
      const text = page.getByRole("textbox", { name: "Text", exact: true });

      // The way that leads there is the one of an invoice.
      yield* asked(() => page.goto(at("/admin/mail-templates"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Payment reminder" }).click());
      yield* asked(() => add.click());
      yield* asked(() => text.fill("We are closed on Sundays."));
      yield* press("Save");
      yield* saved;

      // One passage of two goes back to what comes with wsctl.
      yield* asked(() => page.getByRole("textbox", { name: "Title" }).fill("Good day"));
      yield* press("Save");
      yield* asked(() => page.getByRole("heading", { name: "Earlier texts" }).waitFor());
      yield* asked(() => page.getByRole("link", { name: "Compare with default text" }).click());
      const row = (passage: string) => page.getByRole("row").filter({ hasText: passage });
      yield* asked(() => row("Sundays").getByText("Removed").waitFor());
      // What was said about saving lies over the page for a while.
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => row("Sundays").getByRole("checkbox").check());
      yield* press("Save");
      yield* asked(() => page.waitForURL((url) => url.searchParams.get("form") === null));
      yield* asked(() => text.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => page.getByRole("textbox", { name: "Title" }).inputValue()), "Good day");

      // It is known by whom it was changed, and all of it can be taken back at once.
      yield* asked(() => page.goto(at("/admin/mail-templates?view=all&state=changed"), { waitUntil: "networkidle" }));
      yield* asked(() => row("Payment reminder").getByRole("checkbox").check());
      yield* press("Restore default text");
      const doubt = page.locator("dialog[open]");
      yield* asked(() => doubt.getByRole("button", { name: "Restore default text" }).click());
      yield* asked(() => row("Payment reminder").waitFor({ state: "detached" }));
      yield* asked(() => page.goto(at("/admin/mail-templates/InvoiceReminder"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => page.getByRole("textbox", { name: "Title" }).inputValue()), "");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are as another role sees them, until one goes back", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      // It is a matter of one browser, so the others stay as they are.
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const menu = page.getByRole("navigation").first();
      yield* asked(() => page.goto(at("/admin/roles"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Support", exact: true }).last().click());
      yield* asked(() => page.getByRole("button", { name: "View as this role" }).click());
      yield* asked(() => page.getByText("Role Support, read-only").waitFor());
      yield* asked(() => menu.getByRole("link", { name: "Billing" }).waitFor({ state: "detached" }));
      yield* asked(() => menu.getByRole("link", { name: "Customers" }).click());
      yield* asked(() => page.locator("main table").first().waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.getByRole("button", { name: "Exit" }).click());
      yield* asked(() => menu.getByRole("link", { name: "Billing" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let a colleague in who has lost the second step, by the number that they say on the phone", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const come = (to: string) => asked(() => page.goto(at(to), { waitUntil: "networkidle" }));

      // She has a key on one computer.
      const laptop = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(laptop, url, "staff", colleagueEmail);
      const own = yield* opened(laptop);
      yield* keep(own, "Laptop");

      // Another one has none of it.
      const other = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => other.goto(at("/admin/login"), { waitUntil: "networkidle" }));
      yield* asked(() => other.locator("main [name=email]").fill(colleagueEmail));
      yield* asked(() => other.locator("main [name=password]").fill(password));
      yield* asked(() => other.locator("main form button[type=submit]").click());
      yield* asked(() => other.getByRole("link", { name: "Recover sign-in" }).click());
      yield* asked(() => other.getByRole("button", { name: "Ask to be let in" }).click());
      const number = yield* asked(() => other.locator(".waiting-number").innerText());
      yield* asked(() => other.getByRole("rowheader", { name: "Ada" }).waitFor());
      yield* asked(() => other.getByText(`recover ${colleagueEmail}`).waitFor());
      assert.deepStrictEqual(yield* obstacles(other), []);

      // The bell leads there.
      yield* come("/admin/admins");
      yield* asked(() => page.getByRole("button", { name: "Notifications" }).click());
      yield* asked(() => page.getByRole("link", { name: "Let in Grace Hopper" }).click());
      yield* asked(() => page.waitForURL(/\/recovery$/u));
      const main = page.locator("main");
      yield* asked(() => main.getByText("Waiting to be let in").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => main.locator("label", { hasText: number }).click());
      yield* asked(() => main.getByRole("button", { name: "Let in", exact: true }).click());
      yield* asked(() => main.getByRole("status").filter({ hasText: "has to be set up again" }).waitFor());
      yield* asked(() => other.waitForURL(/\/admin$/u));

      // There is no other step any more, nor anybody who waits.
      yield* asked(() => main.getByText("Nobody waits").waitFor({ state: "detached" }));
      yield* come("/admin/admins");
      const row = page.getByRole("row", { name: /Grace Hopper/u });
      const without = row.getByRole("cell", { name: "No", exact: true });
      yield* asked(() => without.waitFor());

      // The next one can be taken away while nobody waits.
      yield* keep(other, "Phone");
      yield* come("/admin/admins");
      yield* asked(() => row.getByRole("cell", { name: "Yes", exact: true }).waitFor());
      yield* asked(() => row.getByRole("link", { name: "Grace Hopper" }).click());
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "Grace Hopper" }).click());
      yield* asked(() => page.getByRole("link", { name: "Let in", exact: true }).click());
      yield* asked(() => main.getByText("Nobody waits").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      const lesser = main.getByRole("button", { name: "Switch off two-step sign-in" });
      yield* asked(() => lesser.click());
      yield* asked(() => page.locator("dialog[open]").getByText("the password alone is enough").waitFor());
      yield* asked(() => page.locator("dialog[open] button", { hasText: "Switch off two-step sign-in" }).click());
      yield* asked(() => lesser.waitFor({ state: "detached" }));
      yield* come("/admin/admins");
      yield* asked(() => without.waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep out networks and mail domains, and say what is closed to an address", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const list = page.locator("section table").last();
      const form = page.locator("dialog[open]");
      const whom = form.getByLabel("Network or mail domain");
      const save = asked(() => form.getByRole("button", { name: "Save" }).click());

      // One field takes both, letter by letter, and only a network has something closed to it.
      yield* asked(() => page.goto(at("/admin/block-list?edit=new"), { waitUntil: "networkidle" }));
      yield* asked(() => whom.pressSequentially("spam.example"));
      assert.strictEqual(yield* asked(() => form.getByRole("checkbox").count()), 0);
      yield* save;
      yield* asked(() => page.getByRole("link", { name: "spam.example" }).waitFor());

      yield* asked(() => page.getByRole("link", { name: "New rule" }).click());
      yield* asked(() => whom.pressSequentially("192.0.2.64/27"));
      yield* asked(() => form.getByText("192.0.2.64 to 192.0.2.95").waitFor());
      yield* asked(() => form.getByLabel("Staff sign-in").check());
      yield* save;
      yield* asked(() => page.getByRole("link", { name: "192.0.2.64/27" }).waitFor());

      yield* asked(() => page.getByRole("searchbox", { name: /IP address/ }).fill("192.0.2.70"));
      yield* asked(() => page.getByRole("button", { name: "Test", exact: true }).click());
      yield* asked(() => page.getByRole("columnheader", { name: "Result" }).waitFor());
      const results = page.locator("table").first().getByRole("row");
      assert.deepStrictEqual(
        yield* asked(() => results.filter({ hasText: "192.0.2.64/27" }).getByRole("rowheader").allInnerTexts()),
        ["Registration and orders", "Staff sign-in"],
      );

      // What is on the allow list is never closed to.
      yield* asked(() => page.getByRole("link", { name: "Allow network" }).first().click());
      assert.strictEqual(yield* asked(() => form.getByLabel("Address or network").inputValue()), "192.0.2.70");
      yield* asked(() => form.getByLabel("Name", { exact: true }).fill("Branch"));
      yield* save;
      yield* asked(() => list.getByText("Branch").waitFor());
      yield* asked(() => page.goto(at("/admin/block-list?address=192.0.2.70"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("On the allow list").waitFor());
      assert.strictEqual(yield* asked(() => results.filter({ hasText: "Blocked" }).count()), 0);

      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }),
  );

  it.effect("close the pages for visitors with the text that stands there, until somebody opens them", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
      yield* asked(() => page.goto(at("/admin/maintenance"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("textarea").first().fill("Back at **nine**"));
      yield* asked(() => page.locator("aside strong", { hasText: "nine" }).waitFor());
      yield* press("Close now");
      yield* asked(() => page.locator("dialog[open]").getByRole("button", { name: "Close now" }).click());
      const open = page.getByRole("button", { name: "Open the pages" });
      yield* asked(() => open.waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);

      const { url } = yield* Installation;
      const outside = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const answer = yield* asked(() => outside.goto(at("/store")));
      assert.strictEqual(answer?.status(), 503);
      yield* asked(() => outside.locator("strong", { hasText: "nine" }).waitFor());

      yield* asked(() => open.click());
      yield* asked(() => page.getByRole("button", { name: "Close now" }).waitFor());
      assert.strictEqual((yield* asked(() => outside.goto(at("/store"))))?.status(), 200);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say what e-invoices lack, and show documents on paper before they wait", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const paper = page.locator("svg.paper");
      const named = (name: RegExp) => asked(() => page.getByRole("img", { name }).waitFor());
      yield* asked(() => page.goto(at("/admin/settings/einvoicing"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Contact for invoices" }).click());
      yield* asked(() => page.getByLabel("Account holder").waitFor());

      yield* asked(() => page.goto(at("/admin/settings/documents"), { waitUntil: "networkidle" }));
      yield* named(/^Rechnung /);
      const before = yield* asked(() => paper.getAttribute("viewBox"));
      yield* asked(() => page.getByLabel("Paper", { exact: true }).selectOption("Letter"));
      yield* asked(() => page.locator('svg.paper[viewBox="0 0 612 792"]').waitFor());
      assert.notStrictEqual(before, "0 0 612 792");
      yield* asked(() => page.getByRole("button", { name: "Quote", exact: true }).click());
      yield* named(/^Angebot /);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("of the pages are changed part by part beside a picture of them", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/setup/pages"), { waitUntil: "networkidle" }));
      const list = page.locator(".page-parts");
      const picture = page.locator(".preview-window");
      const shown = page.frameLocator('iframe[title="Preview · Home · Light"]');

      const framed = (part: string) =>
        asked(() =>
          shown
            .locator(`${partOf(part)}[data-marked]`)
            .first()
            .waitFor(),
        );

      const inOrder = (...parts: ReadonlyArray<string>) =>
        asked(() => shown.locator(Array.join(Array.map(parts, partOf), " ~ ")).waitFor({ state: "attached" }));
      yield* inOrder("domains", "products", "status", "news");

      // One is chosen in the list, or where it is seen.
      yield* asked(() => list.getByRole("link", { name: "News" }).click());
      yield* framed("news");
      const over = yield* asked(() =>
        picture.evaluate((around) => {
          const frame = around.querySelector("iframe");
          const products = frame?.contentDocument?.querySelector("[data-part=products]")?.getBoundingClientRect();
          return ((products?.top ?? 0) * (frame?.getBoundingClientRect().width ?? 0)) / (frame?.offsetWidth ?? 1);
        }),
      );
      yield* asked(() => picture.click({ position: { x: 60, y: over + 10 } }));
      yield* framed("products");
      yield* asked(() => page.waitForURL(/part=products/));

      // It is off in the picture, and nobody else sees that.
      yield* asked(() => list.getByRole("switch", { name: "Products" }).click());
      yield* asked(() => shown.locator(partOf("products")).waitFor({ state: "detached" }));
      // With the keyboard: lift it, up by one, put it down.
      yield* asked(() => list.getByRole("listitem").filter({ hasText: "News" }).getByRole("button").focus());
      yield* asked(() => page.keyboard.press("Space"));
      yield* asked(() => page.keyboard.press("ArrowUp"));
      yield* asked(() => page.keyboard.press("Space"));
      yield* inOrder("domains", "news", "status");
      const { url } = yield* Installation;
      const stranger = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => stranger.goto(at("/"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => stranger.locator("[data-part=products]").count()), 1);

      // What is written for one part is not lost for another.
      yield* asked(() => list.getByRole("link", { name: "Announcement" }).click());
      const text = page.getByRole("textbox", { name: "Text", exact: true });
      yield* asked(() => text.fill("Two months for free"));
      yield* asked(() => list.getByRole("link", { name: "Menu" }).click());
      const question = page.getByRole("alertdialog", { name: "Discard changes" });
      yield* asked(() => question.getByRole("button", { name: "Cancel" }).click());
      yield* asked(() => page.getByLabel("Last day").fill("2099-01-15"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => list.getByText("Until 15 Jan 2099").waitFor());
      yield* asked(() => shown.getByText("Two months for free").waitFor());
      yield* framed("header");

      yield* asked(() => page.locator(".toast").first().waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
