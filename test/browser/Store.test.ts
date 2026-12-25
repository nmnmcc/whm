/** What visitors do in the store, from the first look to an order. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";
import type { Locator } from "playwright-core";

import { password } from "#demo/Browser";
import { lena, staffEmail } from "#demo/Sample";

import { Installation, path } from "./installation.ts";
import { asked, browsers, isInSight, listenTo, opened, settled, signIn, visitor, wide } from "./person.ts";
import { at, affiliateOf, send, follow, fillCart, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The store", (it) => {
  it.effect("take a stranger from the link of an affiliate to a service that is paid for", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const { code } = yield* affiliateOf(browser, url);
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en-GB" }));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at(`/a/${code}`)));
      yield* asked(() => page.waitForURL("**/store"));
      yield* fillCart(page);
      yield* follow(page, at("/checkout"));
      // Who they are and what they order is one form, so nobody is held back for something that is not sent.
      yield* send(
        page,
        {
          "account.name": "Sam Reed",
          email: "sam@example.com",
          password,
          "order.notes": "The old site goes on 1 March.",
        },
        "**/invoices/*",
      );
      const invoice = String.slice(path.length)(new URL(page.url()).pathname);

      const office = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(office, url, "staff", staffEmail);
      const desk = yield* opened(office);
      yield* asked(() => desk.goto(at(`/admin${invoice}`)));
      yield* asked(() => desk.getByRole("link", { name: "Record payment", exact: true }).click());
      const receipt = desk.getByRole("dialog");
      yield* asked(() => receipt.locator("[name=reference]").fill("BACS 1"));
      yield* asked(() => receipt.locator("button[type=submit]").click());
      yield* asked(() => desk.getByText("BACS 1").waitFor());

      yield* asked(() => page.reload());
      yield* asked(() => page.locator("main .status").getByText("Paid", { exact: true }).waitFor());
      yield* asked(() => page.goto(at("/products")));
      yield* asked(() => page.getByText("flow.example").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let somebody sign in at the checkout, and go on there with the same cart", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      // There is one way on, whatever else can be done with the cart.
      const filled = page.locator("main .button-main");
      yield* asked(() => filled.first().waitFor());
      assert.deepStrictEqual(yield* asked(() => filled.allInnerTexts()), ["Checkout"]);
      yield* follow(page, at("/checkout"));
      const kept = asked(() => page.evaluate(() => localStorage.getItem("wsctl-cart")));
      const cart = yield* kept;
      // What was filled in for a new account is not needed any more, and what belongs to the order stays.
      yield* asked(() => page.locator('main form [name="email"]').fill(lena));
      yield* asked(() => page.locator('main form [name="order.notes"]').fill("As before, please."));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Sign in", exact: true }).click());
      const dialog = page.getByRole("dialog");
      yield* asked(() => dialog.locator("[name=email]").fill(lena));
      yield* asked(() => dialog.locator("[name=password]").fill(password));
      yield* asked(() => dialog.locator("button[type=submit]").click());
      yield* asked(() => page.locator('main form:not(:has([name="email"])) [name="order.notes"]').waitFor());
      assert.strictEqual(new URL(page.url()).pathname, at("/checkout"));
      assert.strictEqual(yield* kept, cart);
      const notes = page.locator('main form [name="order.notes"]');
      assert.strictEqual(yield* asked(() => notes.inputValue()), "As before, please.");
      yield* send(page, {}, "**/invoices/*");
      yield* asked(() => page.getByText("flow.example").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what somebody new has written while nobody says what it costs", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* follow(page, at("/checkout"));
      const field = (name: string) => page.locator(`main form [name="${name}"]`);
      yield* asked(() => field("account.name").fill("Sam Reed"));
      yield* asked(() => page.getByRole("switch", { name: "Company" }).click());
      // The price depends on the number, so it is asked for anew.
      const quotes = "**/api/store/quotes*";
      yield* asked(() => page.route(quotes, (route) => route.abort()));
      yield* asked(() => field("account.taxId").fill("GB123456789"));
      const wrong = page.locator("main form").getByRole("alert");
      yield* asked(() => wrong.waitFor());
      assert.strictEqual(yield* asked(() => field("account.name").inputValue()), "Sam Reed");
      yield* asked(() => page.unroute(quotes));
      yield* asked(() => field("account.taxId").fill(""));
      yield* asked(() => wrong.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => field("account.name").inputValue()), "Sam Reed");
    }).pipe(Effect.scoped),
  );

  it.effect("lead on from an empty cart", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* Effect.forEach([at("/cart"), at("/checkout")], (address) =>
        Effect.gen(function* () {
          yield* asked(() => page.goto(address));
          yield* Effect.forEach(["Find domain", "Store"], (name) =>
            asked(() => page.locator("main .empty").getByRole("link", { name, exact: true }).waitFor()),
          );
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("compare plans line by line beside each other, for the time that somebody wants to pay at once", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      yield* asked(() => page.goto(at("/store/web-hosting"), { waitUntil: "networkidle" }));
      const table = page.locator("main .compared");
      const texts = (selector: string) => asked(() => table.locator(selector).allInnerTexts());
      assert.deepStrictEqual(yield* texts("thead th"), ["Trial", "Starter", "Business"]);
      // All of them have a certificate, which says nothing about which one to take.
      const names = ["Storage", "Websites", "Mail accounts", "Daily backups", "TLS certificate"];
      assert.deepStrictEqual((yield* texts("tbody th")).slice(2, 7), names);
      assert.deepStrictEqual(yield* texts(".compared-price"), ["€0", "€5", "€12"]);

      const order = table.getByRole("link", { name: "Order Business", exact: true });
      yield* asked(() => page.getByRole("link", { name: "Yearly", exact: true }).click());
      yield* asked(() => table.getByText("€120", { exact: true }).waitFor());
      // What cannot be paid for like that shows how it can.
      assert.deepStrictEqual(yield* texts(".compared-price"), ["€0", "€50", "€120"]);

      yield* asked(() => page.setViewportSize({ width: 390, height: 900 }));
      const columns = Effect.forEach(yield* asked(() => table.locator("thead th").all()), (name) =>
        asked(() => name.boundingBox()),
      );
      const [first, second, third] = yield* columns;
      assert.isTrue(first?.y === second?.y && second?.y === third?.y, "the plans stay beside each other");
      yield* asked(() => order.click());
      yield* asked(() => page.getByRole("radio", { name: "Yearly", checked: true }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("find a product by its name, and say what it costs with taxes from the next page on as well", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      yield* asked(() => page.goto(at("/store"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("searchbox", { name: "Name" }).fill("busi"));
      yield* asked(() => page.getByRole("link", { name: "Starter", exact: true }).waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("link", { name: "Business", exact: true }).waitFor());
      yield* asked(() => page.getByRole("combobox", { name: "Prices" }).selectOption({ label: "With taxes" }));
      yield* asked(() => page.getByRole("cell", { name: "€13.20", exact: true }).waitFor());
      yield* asked(() => page.goto(at("/")));
      yield* asked(() => page.getByRole("cell", { name: "€13.20", exact: true }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("keep what a plan costs in sight while it is configured, where there is room beside the form", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      const due = page.locator("main .order-due");
      const way = page.locator("main").getByRole("button", { name: "Checkout" });
      // The scripts draw the page anew once they have started, and again as a price comes in.
      const inSight = (part: Locator) => Effect.andThen(settled(page), isInSight(page, part));
      yield* asked(() => page.goto(at("/store/web-hosting/starter"), { waitUntil: "networkidle" }));
      // The sum is on the page before it has its amount.
      yield* asked(() => due.getByText("€15.40").waitFor());
      // What is paid for by use is said before an order.
      const use = page.getByRole("row", { name: /^Disk space.*10 GB.*€0\.10/su });
      yield* asked(() => use.waitFor());
      assert.isTrue(yield* inSight(due));

      yield* asked(() => page.getByRole("radio", { name: "Yearly" }).check());
      yield* asked(() => due.getByText("€55.00").waitFor());
      yield* asked(() => use.scrollIntoViewIfNeeded());
      assert.isTrue(yield* inSight(due));
      assert.isTrue(yield* inSight(way));
    }).pipe(Effect.scoped),
  );

  it.effect("find a new name where a plan is configured, and tell what all of it costs in a year", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const checkout = page.locator("main").getByRole("button", { name: "Checkout" });
      const wanted = page.locator('main form [name="domain.wanted"]');
      const due = page.locator("main .order-due");
      yield* asked(() => page.goto(at("/store/web-hosting/business"), { waitUntil: "networkidle" }));
      // Without a name it is not ordered.
      yield* asked(() => checkout.click());
      yield* asked(() => page.locator('main form [name="domain.wanted"][aria-invalid=true]').waitFor());

      yield* asked(() => wanted.fill("camille-cuisine"));
      const found = page.getByRole("row", { name: /camille-cuisine\.com/u });
      yield* asked(() => found.getByRole("button", { name: "Choose" }).click());
      yield* asked(() => found.getByRole("button", { name: "Chosen" }).waitFor());
      yield* asked(() => due.getByText("€23.20").waitFor());
      // What a domain can have beside its name stands with the add-ons.
      yield* asked(() => page.getByRole("checkbox", { name: /^ID protection/u }).check());
      yield* asked(() => due.getByText("€26.20").waitFor());

      yield* asked(() => page.getByRole("link", { name: "12-month total" }).click());
      const year = page.getByRole("dialog");
      const rows = asked(() => year.getByRole("table").first().locator("tbody tr, tfoot tr").allInnerTexts());
      yield* asked(() => year.getByRole("columnheader", { name: "Yearly" }).waitFor());
      assert.deepStrictEqual(Array.map(yield* rows, String.replaceAll(/\s+/gu, " ")), [
        "Business €144.00 €120.00",
        "camille-cuisine.com €10.00 €10.00",
        "ID protection €3.00 €3.00",
        "Consumption tax 10% €14.40 €12.00",
        "Total €171.40 €145.00",
      ]);
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => year.waitFor({ state: "detached" }));
      // What was filled in is still there.
      assert.strictEqual(yield* asked(() => wanted.inputValue()), "camille-cuisine");
      yield* asked(() => checkout.click());
      yield* asked(() => page.waitForURL("**/checkout"));
      yield* asked(() => page.getByText("camille-cuisine.com").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("bring somebody by the link of a partner, which they can take back", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const { code } = yield* affiliateOf(browser, url);
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en" }));
      yield* asked(() => page.goto(at(`/a/${code}?to=web-hosting/business`)));
      yield* asked(() => page.waitForURL("**/store/web-hosting/business"));
      const brought = page.locator("main .order-sum").getByText(`Recommended by ${code}`);
      yield* asked(() => brought.waitFor());
      yield* asked(() => page.getByRole("button", { name: `Remove Recommended by ${code}` }).click());
      yield* asked(() => brought.waitFor({ state: "detached" }));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => brought.count()), 0);
    }).pipe(Effect.scoped),
  );

  it.effect("propose the country of a visitor only if the browser tells it, and that of the operator first", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const proposed = Effect.fnUntraced(function* (locale: string) {
        const page = yield* opened(yield* visitor(browser, { baseURL: url, locale }));
        yield* asked(() => page.goto(at("/store")));
        yield* fillCart(page);
        yield* follow(page, at("/checkout"));
        const country = page.getByRole("combobox", { name: "Land" });
        // Nothing is chosen before the list has come.
        const first = yield* asked(() => country.locator("option:not([value=''])").first().textContent());
        return { first, chosen: yield* asked(() => country.inputValue()) };
      });
      assert.deepStrictEqual(yield* proposed("de"), { first: "Japan", chosen: "" });
      assert.deepStrictEqual(yield* proposed("de-AT"), { first: "Japan", chosen: "AT" });
    }).pipe(Effect.scoped),
  );

  it.effect("propose no name that the search rules out, while new proposals are still on their way", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const currency = { code: "EUR", decimals: 2 };
      const long = "tokyoramenshoponline.org";
      // What the registries would say is put in here, and proposals under a length are never answered.
      yield* asked(() =>
        page.route("**/api/store/domains?*", (route) => route.fulfill({ json: { currency, domains: [] } })),
      );
      yield* asked(() =>
        page.route("**/api/store/suggestions?*", (route) =>
          String.includes("longest=")(route.request().url())
            ? undefined
            : route.fulfill({
                json: { currency, domains: [{ name: long, state: "available", extension: null, premium: null }] },
              }),
        ),
      );
      yield* asked(() => page.goto(at("/domain-search"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("textbox", { name: "Name or words" }).fill("tokyo ramen shop"));
      yield* asked(() => page.getByRole("button", { name: "Search", exact: true }).click());
      const proposed = page.locator("main tbody").getByText(long, { exact: true });
      yield* asked(() => proposed.waitFor());
      yield* asked(() => page.getByRole("combobox", { name: "Length" }).selectOption({ label: "Up to 10 characters" }));
      yield* asked(() => proposed.waitFor({ state: "detached", timeout: 5000 }));
    }).pipe(Effect.scoped),
  );
});
