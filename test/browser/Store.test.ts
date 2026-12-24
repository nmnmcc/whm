/** What visitors do in the store, from the first look to an order. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Record, String } from "effect";

import { password } from "#demo/Browser";
import { lena, staffEmail } from "#demo/Sample";

import { Installation, path } from "./installation.ts";
import { asked, browsers, isInSight, listenTo, opened, settled, signIn, visitor, wide } from "./person.ts";
import { at, affiliateOf, residence, send, follow, fillCart, services } from "./walk.ts";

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
          ...Record.mapKeys({ ...residence, name: "Sam Reed", email: "sam@example.com" }, (name) => `account.${name}`),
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
      yield* asked(() => page.locator('main form [name="account.email"]').fill(lena));
      yield* asked(() => page.locator('main form [name="order.notes"]').fill("As before, please."));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Sign in", exact: true }).click());
      const dialog = page.getByRole("dialog");
      yield* asked(() => dialog.locator("[name=email]").fill(lena));
      yield* asked(() => dialog.locator("[name=password]").fill(password));
      yield* asked(() => dialog.locator("button[type=submit]").click());
      yield* asked(() => page.locator('main form:not(:has([name="account.email"])) [name="order.notes"]').waitFor());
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

  it.effect("compare plans line by line, beside each other or one below the other", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      yield* asked(() => page.goto(at("/store/web-hosting"), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* asked(() => page.locator("main .plan .button").allInnerTexts()), [
        "Choose Trial",
        "Choose Starter",
        "Choose Business",
      ]);
      assert.deepStrictEqual(yield* asked(() => page.locator("main .plan:has(.status) h2").allInnerTexts()), [
        "Starter",
      ]);

      const plans = yield* asked(() => page.locator("main .plan").all());
      const lines = Effect.forEach(plans, (plan) => asked(() => plan.locator("dt").allInnerTexts()));
      const heights = Effect.forEach(plans, (plan) =>
        Effect.flatMap(
          asked(() => plan.locator("dt").all()),
          Effect.forEach((line) =>
            Effect.map(
              asked(() => line.boundingBox()),
              (box) => Math.round(box?.y ?? 0),
            ),
          ),
        ),
      );
      const [first = [], ...others] = yield* lines;
      // All of them have a certificate, which says nothing about which one to take.
      assert.deepStrictEqual(first, ["Storage", "Websites", "Mail accounts", "Daily backups", "TLS certificate"]);
      assert.deepStrictEqual(others, [first, first]);
      const [row = [], ...rows] = yield* heights;
      assert.deepStrictEqual(rows, [row, row]);

      yield* asked(() => page.setViewportSize({ width: 390, height: 900 }));
      assert.deepStrictEqual(yield* lines, [first, first, first]);
      const [top = 0, middle = 0, bottom = 0] = Array.map(yield* heights, ([y = 0]) => y);
      assert.isTrue(top < middle && middle < bottom);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what a plan costs in sight while it is configured, on a wide screen and on a narrow one", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const total = page.locator("main .sum-total");
      const put = page.getByRole("button", { name: "Add to cart" });
      // The scripts draw the page anew once they have started, and again as a price comes in.
      const inSight = Effect.andThen(settled(page), Effect.all([isInSight(page, total), isInSight(page, put)]));
      yield* Effect.forEach([1280, 390], (width) =>
        Effect.gen(function* () {
          yield* asked(() => page.setViewportSize({ width, height: 900 }));
          yield* asked(() => page.goto(at("/store/web-hosting/starter"), { waitUntil: "networkidle" }));
          // The sum is on the page before it has its amount.
          yield* asked(() => total.getByText("€15.40").waitFor());
          // What is paid for by use is said before an order.
          yield* asked(() => page.getByRole("row", { name: /^Disk space.*10 GB.*€0\.10/su }).waitFor());
          assert.deepStrictEqual(yield* inSight, [true, true]);

          yield* asked(() => page.getByRole("radio", { name: /\/ year/u }).check());
          yield* asked(() => total.getByText("€55.00").waitFor());
          assert.deepStrictEqual(yield* inSight, [true, true]);

          const last = page.getByRole("textbox", { name: "Domain name" });
          yield* asked(() => last.focus());
          assert.deepStrictEqual(yield* inSight, [true, true]);
          const [field, sum] = yield* Effect.all([asked(() => last.boundingBox()), asked(() => total.boundingBox())]);
          assert(field !== null && sum !== null);
          const isBeside = field.x + field.width <= sum.x;
          assert.isTrue(isBeside || field.y + field.height <= sum.y, "the sum covers no field");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("propose the country of a visitor only if the browser tells it, and that of the operator first", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "de" }));
      const country = page.getByRole("combobox", { name: "Land" });
      yield* asked(() => page.goto(at("/register"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => country.inputValue()), "");
      assert.strictEqual(yield* asked(() => country.locator("option:not([value=''])").first().textContent()), "Japan");
      const abroad = yield* opened(yield* visitor(browser, { baseURL: url, locale: "de-AT" }));
      yield* asked(() => abroad.goto(at("/register"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => abroad.getByRole("combobox", { name: "Land" }).inputValue()), "AT");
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
