/** Products from the draft to the store, what a service costs by how much of it is used, and new prices. */
import { assert, layer } from "@effect/vitest";
import { Effect, String } from "effect";
import type { Page } from "playwright-core";

import { asked, listenTo, opened, wide } from "./person.ts";
import { at, firstOf, Office, services } from "./walk.ts";

const go = (page: Page, address: string) => asked(() => page.goto(at(address), { waitUntil: "networkidle" }));
const press = (page: Page, name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
const follow = (page: Page, name: string) => asked(() => page.getByRole("link", { name, exact: true }).click());
const fill = (page: Page, name: string, value: string) =>
  asked(() => page.locator(`form [name="${name}"]`).fill(value));
const seen = (page: Page, text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The products", (it) => {
  it.effect("are found by their state and their name, and can be put in order while all are there", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const isThere = (role: "link" | "button", name: string) =>
        asked(() => page.getByRole(role, { name, exact: true }).first().isVisible());

      yield* go(page, "/admin/products");
      assert.isTrue(yield* isThere("link", "Starter"));
      assert.isTrue(yield* asked(() => page.getByRole("columnheader", { name: "Order" }).first().isVisible()));

      yield* asked(() => page.getByRole("link", { name: /^Draft/ }).click());
      yield* asked(() => page.getByRole("link", { name: "Starter", exact: true }).waitFor({ state: "detached" }));
      assert.isTrue(yield* isThere("link", "Shop"));
      assert.strictEqual(yield* asked(() => page.getByRole("columnheader", { name: "Order" }).count()), 0);

      yield* go(page, "/admin/products?search=busi");
      assert.isTrue(yield* isThere("link", "Business"));
      assert.isFalse(yield* isThere("link", "Starter"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are a draft until they are on sale, change once that is published, and lead to what replaces them", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      /** What the store answers for the product. */
      const inStore = Effect.map(
        asked(() => office.request.get(at("/store/web-hosting/agency"))),
        (response) => response.status(),
      );

      yield* go(page, "/admin/products?edit=new");
      yield* fill(page, "name.en", "Agency");
      yield* asked(() => page.getByRole("dialog").getByLabel("Product group").selectOption({ label: "Web hosting" }));
      yield* fill(page, "price", "30");
      yield* press(page, "Create draft");
      yield* seen(page, "Draft, not in the store yet");
      assert.strictEqual(yield* inStore, 404);
      yield* press(page, "Put on sale");
      yield* seen(page, "First published");
      assert.strictEqual(yield* inStore, 200);

      yield* follow(page, "Prices");
      yield* fill(page, "payment.prices.EUR.monthly.price", "35");
      // Eleven months pay for a year.
      yield* fill(page, "payment.prices.annually.factor", "11");
      assert.strictEqual(
        yield* asked(() => page.locator("[name='payment.prices.EUR.annually.price']").inputValue()),
        "385.00",
      );
      // What it costs by use is saved by itself.
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).first().click());
      yield* follow(page, "Publish 1 change");
      const asking = page.getByRole("dialog");
      yield* asked(() => asking.getByRole("group", { name: "Before" }).getByText("€30.00").waitFor());
      yield* asked(() => asking.getByRole("group", { name: "After" }).getByText("€35.00").waitFor());
      yield* press(page, "Publish 1 change");
      yield* seen(page, "Price €35.00");

      yield* follow(page, "Content");
      yield* fill(page, "name.en", "Agencies");
      yield* press(page, "Save");
      yield* press(page, "Undo");
      yield* asked(() => page.getByText("Unpublished", { exact: true }).waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => page.locator("[name='name.en']").inputValue()), "Agency");

      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* follow(page, "Discontinue");
      yield* asked(() => page.getByRole("dialog").getByLabel("Replacement").selectOption({ label: "Business" }));
      yield* press(page, "Discontinue");
      yield* follow(page, "Business");
      yield* asked(() => page.getByRole("heading", { name: "Business", exact: true }).waitFor());
      yield* go(page, "/store/web-hosting/agency");
      yield* asked(() => page.getByRole("heading", { name: "Business", exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are written in one language after the other beside the store's view, and published at a time", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const preview = page.locator("section", { has: page.getByRole("heading", { name: "Preview", exact: true }) });
      const inPreview = (text: string) => asked(() => preview.getByText(text, { exact: true }).first().waitFor());
      /** The name of a language is followed by whether it has a text. */
      const open = (language: string) =>
        asked(() =>
          page
            .locator("main")
            .getByRole("link", { name: new RegExp(`^${language}`, "u") })
            .click(),
        );

      yield* go(page, "/admin/products?search=starter");
      yield* follow(page, "Starter");
      yield* follow(page, "Content");
      yield* asked(() => preview.locator("[inert][lang=en]").waitFor());
      yield* open("Deutsch");
      yield* seen(page, "Original: Starter");
      yield* fill(page, "name.de", "Einstieg");
      yield* inPreview("Einstieg");
      yield* inPreview("Speicher");
      // What was typed in a language stays while one looks at another.
      yield* open("Français");
      yield* asked(() => page.locator("[name='name.fr']").waitFor());
      yield* open("Deutsch");
      assert.strictEqual(yield* asked(() => page.locator("[name='name.de']").inputValue()), "Einstieg");
      yield* press(page, "Save");
      yield* seen(page, "Unpublished");

      yield* follow(page, "Publish 1 change");
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByLabel("Publish at").fill("2099-01-01T09:00"));
      yield* press(page, "Schedule 1 change");
      yield* asked(() =>
        page
          .getByText(/Planned: .*2099/u)
          .first()
          .waitFor(),
      );
      yield* press(page, "Cancel schedule");
      yield* asked(() =>
        page
          .getByText(/Planned: .*2099/u)
          .first()
          .waitFor({ state: "detached" }),
      );
      yield* press(page, "Undo");
      yield* asked(() => page.getByText("Unpublished", { exact: true }).waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say what customers pay with their taxes and discounts, before the price is published", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/products?search=starter");
      yield* follow(page, "Starter");
      yield* follow(page, "Prices");
      const row = (name: string) => page.getByRole("row", { name });
      yield* asked(() => row("Company, France").getByText("Reverse charge").waitFor());
      yield* fill(page, "payment.prices.EUR.monthly.price", "100");
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).first().click());
      yield* asked(() => row("Company, France").getByText("€100.00").waitFor());
      yield* asked(() => row("Group Agencies").getByText("€99.00").waitFor());
      yield* follow(page, "JPY");
      yield* asked(() => row("Company, France").getByText("JP¥").waitFor());
      yield* press(page, "Undo");
      yield* asked(() => page.getByText("Unpublished", { exact: true }).waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are made of the packages of a panel, each with a name and prices of its own", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/products");
      yield* follow(page, "Import packages");
      const row = (name: string) => page.getByRole("row").filter({ has: page.getByLabel(name, { exact: true }) });
      yield* asked(() => row("agency").getByText("No limit").first().waitFor());
      yield* asked(() => page.getByRole("button", { name: "Import packages", exact: true }).click());
      yield* seen(page, "At least 1 entry");

      yield* asked(() => page.getByLabel("business", { exact: true }).check());
      yield* asked(() => page.getByLabel("agency", { exact: true }).check());
      yield* fill(page, "packages.0.name", "Hosting for companies");
      yield* fill(page, "packages.0.monthly", "12");
      yield* fill(page, "packages.1.annually", "300");
      yield* press(page, "Import 2 packages");
      yield* follow(page, "Hosting for companies");
      yield* seen(page, "Draft, not in the store yet");
      yield* follow(page, "Setup");
      assert.strictEqual(yield* asked(() => page.getByLabel("Package", { exact: true }).inputValue()), "business");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are set up with a package of their servers, and tried at the panel, which says what is wrong", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/products");
      yield* follow(page, "Business");
      yield* follow(page, "Setup");
      yield* press(page, "Read again");
      yield* seen(page, "Packages read");
      const choose = (name: string) =>
        asked(() => page.getByRole("combobox", { name: "Package", exact: true }).selectOption({ label: name }));
      yield* choose("summer");
      yield* asked(() => page.getByRole("heading", { name: "Package summer", exact: true }).waitFor());
      yield* seen(page, "2 GB");
      yield* press(page, "Save");
      yield* seen(page, "Saved as unpublished change");
      yield* follow(page, "Test setup");
      yield* fill(page, "domain", "try.example");
      yield* asked(() => page.getByRole("dialog").getByRole("button", { name: "Test setup", exact: true }).click());
      yield* seen(page, "The package “summer” does not exist.");
      yield* choose("business");
      yield* press(page, "Save and test again");
      yield* press(page, "Delete account now");
      yield* seen(page, "Account deleted");
      yield* seen(page, "Delete account");
      assert.strictEqual(yield* asked(() => page.getByRole("table").last().getByRole("row").count()), 3);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("cost something by how much is used, which the page of the service tells, and may have a limit", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/products");
      yield* follow(page, "Starter");
      yield* follow(page, "Prices");
      yield* asked(() => page.getByLabel("Traffic", { exact: true }).check());
      yield* fill(page, "traffic.included", "1000");
      yield* fill(page, "traffic.steps.0.prices.EUR", "0.05");
      // The other measure has steps of its own.
      yield* asked(() => page.getByRole("button", { name: "Add step", exact: true }).last().click());
      yield* fill(page, "traffic.steps.1.from", "500");
      yield* fill(page, "traffic.steps.1.prices.EUR", "0.0325");
      const usage = page.locator("form").filter({ hasText: "Billing by usage" });
      yield* asked(() => usage.getByRole("button", { name: "Save", exact: true }).click());
      yield* seen(page, "Saved, applies from the next month");

      const product = String.split("/")(new URL(page.url()).pathname).at(-2);
      const { id } = yield* firstOf(office, `services?status=active&productId=${product}`);
      yield* go(page, `/admin/services/${id}`);
      const part = page.locator("section").filter({ has: page.getByRole("heading", { name: "Billing by usage" }) });
      // The new price holds from the next month on.
      assert.isFalse(String.includes("Traffic")(yield* asked(() => part.innerText())));
      yield* follow(page, "Set limit");
      yield* asked(() => page.getByRole("dialog").getByLabel("Limit per month").fill("20"));
      yield* asked(() => page.getByRole("dialog").getByLabel("Suspend at the limit").check());
      yield* press(page, "Save");
      yield* seen(page, "€20.00, then suspended");
      yield* follow(page, "Enter a reading");
      yield* asked(() => page.getByRole("dialog").getByLabel("Disk space").fill("20480"));
      yield* press(page, "Save");
      yield* asked(() => part.getByRole("cell", { name: "20 GB", exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("earn affiliates what the settings say, a commission of their own, or none", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/products");
      yield* follow(page, "Business");
      yield* follow(page, "Prices");
      const kind = page.getByLabel("Calculation");
      const chosen = asked(() => kind.locator("option:checked").innerText());
      const save = Effect.gen(function* () {
        yield* asked(() => page.locator("form").filter({ has: kind }).getByRole("button", { name: "Save" }).click());
        yield* seen(page, "Saved");
        yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      });
      assert.strictEqual(yield* chosen, "As in the settings");
      yield* asked(() => kind.selectOption({ label: "Share of each payment" }));
      yield* asked(() => page.getByLabel("Commission", { exact: true }).fill("12.5"));
      yield* save;
      assert.strictEqual(yield* chosen, "Share of each payment");
      assert.strictEqual(yield* asked(() => page.getByLabel("Commission", { exact: true }).inputValue()), "12.5");
      yield* asked(() => kind.selectOption({ label: "No commission" }));
      yield* save;
      assert.strictEqual(yield* chosen, "No commission");
      assert.strictEqual(yield* asked(() => page.getByLabel("Commission", { exact: true }).count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("get new prices on a day, which staff see before, plan, and can withdraw until then", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const asking = page.getByRole("dialog");
      const plan = Effect.gen(function* () {
        yield* press(page, "Schedule");
        yield* asked(() => asking.getByRole("button", { name: "Schedule", exact: true }).click());
        yield* asked(() => page.waitForURL(/price-changes\/[0-9a-f-]{36}$/));
      });

      // Everything in euros becomes a tenth dearer, but what has a change ahead already.
      yield* go(page, "/admin/price-changes/new");
      yield* asked(() => page.getByLabel("Percentage", { exact: true }).fill("10"));
      yield* asked(() => page.getByRole("cell", { name: "€99.00", exact: true }).waitFor());
      yield* seen(page, "Another change scheduled");
      yield* plan;
      // Several prices change, so the rule stands for them.
      yield* seen(page, "+10%");
      yield* seen(page, "First renewal");
      yield* asked(() => page.getByRole("link", { name: "VPS S", exact: true }).click());
      // As its price of now, it is told with the discount of the customer's group.
      yield* asked(() => page.getByText(/^€89\.10 from /).waitFor());

      yield* go(page, "/admin/price-changes");
      yield* asked(() => page.getByRole("link", { name: "Services", exact: true }).last().click());
      yield* press(page, "Withdraw");
      yield* asked(() => page.locator("dialog[open]").getByRole("button", { name: "Withdraw", exact: true }).click());
      yield* asked(() => page.getByRole("button", { name: "Withdraw", exact: true }).waitFor({ state: "detached" }));
      yield* seen(page, "Dropped");
      assert.strictEqual(yield* asked(() => page.getByText("Last renewal", { exact: true }).count()), 0);

      // A product becomes dearer in the store too, although nobody has it.
      yield* go(page, "/admin/products");
      yield* follow(page, "Business");
      yield* follow(page, "Change price");
      yield* asked(() => page.getByRole("textbox", { name: "Monthly, EUR" }).fill("14"));
      yield* plan;
      yield* seen(page, "€14.00");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have options, of which customers take as many as the steps allow", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));

      yield* go(page, "/admin/extras");
      yield* follow(page, "New options");
      yield* fill(page, "name.en", "Storage");
      yield* asked(() => page.locator("dialog[open]").getByLabel("Business", { exact: true }).check());
      yield* asked(() => page.locator("dialog[open] form button[type=submit]").click());
      yield* asked(() => page.getByRole("heading", { name: "Storage", level: 1 }).waitFor());

      yield* press(page, "Add quantity");
      yield* fill(page, "options.0.name.en", "Room for mail");
      yield* fill(page, "options.0.unit.en", "GB");
      yield* fill(page, "options.0.maximum", "50");
      yield* fill(page, "options.0.step", "20");
      yield* fill(page, "options.0.prices.EUR.monthly.price", "0.10");
      yield* press(page, "Save");
      yield* seen(page, "Saved");

      yield* go(page, "/admin/extras");
      const row = page.getByRole("row", { name: /^Storage/u });
      assert.include(yield* asked(() => row.innerText()), "€4.00");

      yield* go(page, "/store/web-hosting/business");
      yield* seen(page, "From 0 to 50, in steps of 20");
      yield* asked(() => page.getByLabel(/^Room for mail/u).fill("40"));
      yield* asked(() => page.getByText("Room for mail: 40 GB").first().waitFor());
      yield* seen(page, "€16.00");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say what they can be changed to by whom, and which add-ons the store shows with them", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const add = (what: string, name: string) =>
        Effect.andThen(
          press(page, what),
          asked(() => page.locator(".menu-body:popover-open").getByRole("button", { name, exact: true }).click()),
        );

      yield* go(page, "/admin/products?search=starter");
      yield* follow(page, "Starter");
      yield* follow(page, "Extras and changes");
      yield* add("Add product", "Trial");
      // Whoever has added one goes on from where they were.
      assert.isTrue(yield* asked(() => page.locator(".menu-body:popover-open").isHidden()));
      const adder = page.getByRole("button", { name: "Add product", exact: true });
      assert.isTrue(yield* asked(() => adder.evaluate((button) => button === button.ownerDocument.activeElement)));
      const row = (name: RegExp) => page.getByRole("row", { name });
      assert.include(yield* asked(() => row(/^Business/u).innerText()), "+€7.00");
      yield* asked(() =>
        row(/^Trial/u)
          .getByLabel("Changed by")
          .selectOption({ label: "Staff only" }),
      );
      yield* asked(() => page.getByRole("switch", { name: "Hourly backups: Shown when ordering" }).click());
      yield* press(page, "Save");
      yield* seen(page, "Saved as unpublished change");
      const sells = (name: string) => asked(() => page.locator("main").getByText(name).count());
      yield* go(page, "/store/web-hosting/starter");
      assert.isAbove(yield* sells("Hourly backups"), 0);

      yield* go(page, "/admin/products?search=starter");
      yield* follow(page, "Starter");
      yield* follow(page, "Publish 2 changes");
      yield* seen(page, "Staff only");
      yield* seen(page, "For existing services only");
      yield* asked(() => page.locator("dialog[open] form button[type=submit]").click());
      yield* asked(() => page.locator("dialog[open]").waitFor({ state: "detached" }));
      yield* go(page, "/store/web-hosting/starter");
      assert.deepStrictEqual([yield* sells("Hourly backups"), (yield* sells("More storage")) > 0], [0, true]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are compared in one table of their group, which the store shows", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));

      yield* go(page, "/admin/products?edit=group");
      yield* fill(page, "name.en", "Game servers");
      assert.strictEqual(yield* asked(() => page.locator('form [name="slug"]').inputValue()), "game-servers");
      yield* asked(() => page.locator("dialog[open] form button[type=submit]").click());
      yield* asked(() => page.getByRole("heading", { name: "Game servers", level: 1 }).waitFor());

      yield* go(page, "/admin/products");
      yield* asked(() => page.getByRole("link", { name: "Edit product group", exact: true }).first().click());
      yield* asked(() => page.getByRole("heading", { name: "Web hosting", level: 1 }).waitFor());
      yield* press(page, "Add feature");
      yield* fill(page, "traits.5.name.en", "Phone support");
      yield* asked(() => page.getByRole("switch", { name: "Phone support: Business", exact: true }).click());
      yield* asked(() => page.locator('form [name^="traits.5.values."][name$=".en"]').fill("Day and night"));
      yield* press(page, "Save");
      yield* seen(page, "Saved");

      yield* go(page, "/store/web-hosting");
      yield* seen(page, "Phone support");
      yield* seen(page, "Day and night");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have extensions of domains, whose prices are made from their costs, and which are taken off sale", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const rowOf = (extension: string) =>
        page
          .getByRole("row")
          .filter({ has: page.getByRole("rowheader", { name: new RegExp(`^\\${extension}`, "u") }) });
      const choose = (extension: string) => asked(() => rowOf(extension).getByRole("checkbox").click());
      const isIn = (extension: string, text: string) =>
        asked(() => rowOf(extension).getByRole("cell", { name: text, exact: true }).first().waitFor());

      yield* go(page, "/admin/extensions");
      yield* isIn(".com", "€6.00");
      yield* isIn(".com", "€4.00");
      yield* choose(".com");
      yield* choose(".org");
      yield* follow(page, "Set prices");

      yield* fill(page, "rule.markup.rate", "100");
      yield* fill(page, "rule.ending", "95");
      yield* asked(() => page.locator("form [name='rule.onlyRaises']").uncheck());
      // €12.00 become €24.00, and that €24.95.
      yield* isIn(".org", "€24.95");
      yield* isIn(".com", "€12.95");
      yield* choose(".org");
      yield* press(page, "Save prices");
      yield* asked(() => page.waitForURL(at("/admin/extensions")));
      yield* isIn(".com", "€12.95");
      yield* isIn(".org", "€19.00");

      yield* choose(".com");
      yield* press(page, "Take off sale");
      yield* asked(() => rowOf(".com").waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("link", { name: /^Off sale/u }).click());
      yield* choose(".com");
      yield* press(page, "Put on sale");
      yield* asked(() => rowOf(".com").waitFor({ state: "detached" }));
      yield* go(page, "/admin/extensions");
      yield* isIn(".com", "€12.95");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have further extensions, whose prices for several years follow one, and which are changed together", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const rowOf = (extension: string) =>
        page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: extension }) });
      const dialog = page.getByRole("dialog");

      yield* go(page, "/admin/extensions");
      yield* follow(page, "New domain extension");
      yield* fill(page, "extensions", ".com berlin hamburg");
      yield* asked(() => dialog.getByText("Already in the list").waitFor());
      yield* fill(page, "extensions", "berlin hamburg");
      yield* fill(page, "extensions.0.cost", "30");
      yield* fill(page, "extensions.1.prices.register", "55");
      yield* press(page, "Add 2 extensions");
      yield* asked(() => rowOf(".berlin").getByRole("cell", { name: "€30.00" }).waitFor());
      yield* asked(() => rowOf(".hamburg").getByRole("cell", { name: "€55.00" }).first().waitFor());

      yield* asked(() => rowOf(".berlin").getByRole("link", { name: ".berlin" }).click());
      yield* fill(page, "prices.EUR.1.renew", "40");
      const second = yield* asked(() => page.locator("[name='prices.EUR.2.renew']").inputValue());
      assert.strictEqual(second, "80.00");
      yield* press(page, "Save");
      yield* seen(page, "Saved");

      yield* go(page, "/admin/extensions");
      yield* asked(() => rowOf(".berlin").getByRole("checkbox").click());
      yield* asked(() => rowOf(".hamburg").getByRole("checkbox").click());
      yield* follow(page, "Edit");
      yield* asked(() => dialog.getByRole("heading", { name: "Edit 2 extensions" }).waitFor());
      yield* asked(() => dialog.getByRole("checkbox", { name: "Label" }).check());
      yield* asked(() => dialog.getByRole("combobox", { name: "Label" }).selectOption("new"));
      yield* press(page, "Save");
      yield* asked(() => rowOf(".hamburg").getByText("New", { exact: true }).waitFor());
      yield* asked(() => rowOf(".berlin").getByText("New", { exact: true }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have promotions, which are tried before they are there, told by what they brought in, and ended", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const cell = (row: string, text: string) =>
        asked(() =>
          page
            .getByRole("row")
            .filter({ has: page.getByRole("rowheader", { name: row }) })
            .getByRole("cell", { name: text, exact: true })
            .first()
            .waitFor(),
        );
      const pick = (label: string, option: string) =>
        asked(() => page.getByRole("complementary").getByLabel(label).selectOption({ label: option }));

      yield* go(page, "/admin/promotions");
      yield* cell("WELCOME", "1 of 100");
      yield* follow(page, "New promotion");
      yield* fill(page, "code", "spring");
      yield* asked(() => page.locator("form [name='discount._tag']").selectOption({ label: "Amount off" }));
      yield* fill(page, "discount.amounts.EUR", "2");
      yield* asked(() => page.locator("form [name=recurring]").check());
      yield* fill(page, "renewals", "3");
      yield* fill(page, "maxUses", "50");
      yield* pick("Product", "Business");
      yield* pick("Billing cycle", "Monthly");
      // €12.00 for the first payment and for three renewals, and 50 orders.
      yield* seen(page, "First 3 renewals");
      yield* seen(page, "€10.00");
      yield* seen(page, "€400.00");
      yield* asked(() => page.getByRole("complementary").getByLabel("Currency").selectOption("USD"));
      yield* asked(() => page.getByRole("complementary").locator(".notice").waitFor());
      yield* press(page, "Save");

      yield* asked(() => page.getByRole("heading", { level: 1, name: "SPRING" }).waitFor());
      yield* seen(page, "€2.00 off");
      yield* follow(page, "Edit");
      yield* asked(() => page.waitForURL(/edit$/));
      yield* fill(page, "maxUses", "40");
      yield* press(page, "Save");
      yield* seen(page, "0 of 40");

      yield* press(page, "End");
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "End", exact: true }).click());
      yield* seen(page, "Stopped");
      yield* go(page, "/admin/promotions?state=ended");
      yield* follow(page, "SPRING");
      yield* press(page, "Resume");
      yield* seen(page, "Running");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have many codes at once, each for one order", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/promotions/new");
      yield* follow(page, "Several codes");
      yield* fill(page, "prefix", "fair");
      yield* fill(page, "promotion.discount.rate", "15");
      yield* fill(page, "count", "3");
      yield* press(page, "Save");
      yield* seen(page, "3 codes created");
      const codes = yield* asked(() => page.locator("main textarea").inputValue());
      assert.match(codes, /^(?:FAIR-[A-Z2-9]{10}\n){2}FAIR-[A-Z2-9]{10}$/u);
      yield* follow(page, "Show codes");
      yield* asked(() => page.getByRole("link", { name: /^All 3/u }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
