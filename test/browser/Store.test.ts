/** What visitors do in the store, from the first look to an order. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Function, Record, Schedule, String } from "effect";
import type { Locator } from "playwright-core";

import { password } from "#demo/Browser";
import { lena, staffEmail } from "#demo/Sample";

import { edKey } from "../support/keys.ts";
import { Installation, path } from "./installation.ts";
import { asked, brokenWords, browsers, isInSight, listenTo, opened, settled, signIn, visitor, wide } from "./person.ts";
import { at, affiliateOf, checkOut, fillCart, looks, send, services } from "./walk.ts";

/** What a domain says and has to say that somebody has elsewhere. The installation has none, so it is played. */
const elsewhere = [
  { type: "NS", now: ["ns1.other.example", "ns2.other.example"], target: ["ns1.example.net", "ns2.example.net"] },
  { type: "A", now: null, target: ["203.0.113.10"] },
];

/** What a registry says of a name that another registrar has. */
const registered = (name: string, ...statuses: ReadonlyArray<string>) => ({
  _tag: "Registered",
  name,
  answer: `Domain Name: ${name}`,
  askedAt: "2026-12-23T10:30:00Z",
  registrar: "Another Registrar",
  abuseContact: "abuse@registrar.example",
  registrant: null,
  registeredOn: "2019-04-02",
  changedOn: null,
  transferredOn: null,
  expiresOn: "2099-04-02",
  statuses,
  nameservers: [],
  isSigned: false,
});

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
      yield* checkOut(page);
      // Who they are and what they order is one form, so nobody is held back for something that is not sent.
      yield* send(
        page,
        { "account.name": "Sam Reed", email: "sam@example.com", "order.notes": "The old site goes on 1 March." },
        "**/orders/*",
      );
      const bill = page.locator("main .figures a[href*='/invoices/']");
      const invoice = String.slice(path.length)(
        yield* asked(() => bill.evaluate((link: HTMLAnchorElement) => new URL(link.href).pathname)),
      );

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
      yield* asked(() => page.getByRole("link", { name: "Receipt" }).waitFor());
      // Nothing but a mail lets them in as yet.
      const keys = page.locator("main section", { has: page.getByRole("heading", { name: "Ways to sign in" }) });
      yield* asked(() =>
        keys
          .getByRole("row", { name: /^Passkeys/u })
          .getByRole("link", { name: "Set up" })
          .waitFor(),
      );
      yield* asked(() => page.goto(at("/products")));
      yield* asked(() => page.getByText("flow.example").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep the cart in front of every page, where one thing at a time is taken out and put back", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      const cart = page.getByRole("dialog", { name: "Cart" });
      const plan = cart.getByRole("row", { name: /^Starter Monthly €5\.00/u });
      yield* asked(() => plan.waitFor());
      // There is one way on, whatever else can be done with the cart.
      assert.deepStrictEqual(yield* asked(() => cart.locator(".button-main").allInnerTexts()), ["Checkout €15.40"]);

      // A code that is worth nothing stands in nobody's way.
      yield* asked(() => cart.getByRole("textbox", { name: "Promotion code" }).fill("NOTHING"));
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => cart.getByText("Promotion code unknown or no longer valid").waitFor());
      yield* asked(() => cart.getByRole("link", { name: "Checkout €15.40" }).waitFor());

      yield* asked(() => cart.getByRole("button", { name: "Remove Starter", exact: true }).click());
      yield* asked(() => cart.getByText("Cart empty").waitFor());
      yield* asked(() => cart.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => plan.waitFor());

      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => cart.waitFor({ state: "detached" }));
      assert.strictEqual(new URL(page.url()).pathname, at("/store/web-hosting/starter"));
      yield* asked(() => page.goto(at("/news")));
      yield* asked(() => page.locator("header").getByRole("link", { name: /^Cart/u }).click());
      yield* asked(() => plan.waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let somebody sign in at the checkout, and go on there with the same cart", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* checkOut(page);
      const kept = asked(() => page.evaluate(() => localStorage.getItem("wsctl-cart")));
      const cart = yield* kept;
      // Nobody else is asked to pay for somebody whom nobody knows.
      assert.strictEqual(yield* asked(() => page.locator("main a[href*='form=handOn']").count()), 0);
      // Whoever has an account and forgot about it signs in where they are, with the address that they typed.
      yield* send(
        page,
        { "account.name": "Lena", email: lena, "order.notes": "As before, please." },
        `**${at("/checkout?form=signIn")}`,
      );
      const own = page.locator("main form:visible");
      yield* asked(() => own.locator("[name=password]").waitFor());
      assert.strictEqual(yield* asked(() => own.locator("[name=email]").inputValue()), lena);
      yield* asked(() => own.locator("[name=password]").fill(password));
      yield* asked(() => own.locator("button[type=submit]").click());
      // What was filled in for a new account is not needed any more, and what belongs to the order stays.
      yield* asked(() => page.locator('main form:not(:has([name="email"])) [name="order.notes"]').waitFor());
      assert.strictEqual(new URL(page.url()).pathname, at("/checkout"));
      assert.strictEqual(yield* kept, cart);
      const notes = page.locator('main form [name="order.notes"]');
      assert.strictEqual(yield* asked(() => notes.inputValue()), "As before, please.");

      // Somebody else is asked to pay, and then not. What was filled in stays all the while.
      const sum = page.locator("main .order-sum");
      const usual = yield* asked(() => sum.locator(".button-main").innerText());
      yield* asked(() => sum.locator("a[href*='form=handOn']").click());
      const payer = page.getByRole("dialog");
      yield* asked(() => payer.locator("[name=recipient]").fill("books@example.net"));
      yield* asked(() => payer.locator("button[type=submit]").click());
      const named = page.locator("main section", { has: page.getByText("books@example.net") });
      yield* asked(() => named.last().waitFor());
      assert.notStrictEqual(yield* asked(() => sum.locator(".button-main").innerText()), usual);
      yield* asked(() => named.last().getByRole("button").click());
      yield* asked(() => page.locator("main input[name=way]").first().waitFor());
      assert.strictEqual(yield* asked(() => sum.locator(".button-main").innerText()), usual);
      assert.strictEqual(yield* asked(() => notes.inputValue()), "As before, please.");
      yield* send(page, {}, "**/orders/*");
      yield* asked(() => page.getByText("flow.example").first().waitFor());
      // To pay by transfer was chosen, so the order says where the money goes, until something else is chosen.
      yield* asked(() => page.locator("main .payee").waitFor());
      const order = page.url();
      // So does the page of the website, beside what its domain needs where it is. The name servers have to be played.
      yield* asked(() =>
        page.route("**/api/store/products/*/directions*", (route) => route.fulfill({ json: elsewhere })),
      );
      yield* asked(() => page.goto(at("/sites/flow.example")));
      yield* asked(() => page.locator("main .payee").waitFor());
      yield* asked(() => page.getByRole("row", { name: /Domain auf 203\.0\.113\.10 .*Woandershin/u }).waitFor());
      yield* looks(page, listenTo(page));
      yield* asked(() => page.goto(order));
      yield* asked(() => page.getByRole("button", { name: "Zahlungsart ändern" }).click());
      yield* asked(() => page.getByRole("button", { name: /bezahlen$/u }).waitFor());
      yield* asked(() => page.locator("main .payee").waitFor({ state: "detached" }));
    }).pipe(Effect.scoped),
  );

  it.effect("make a quote of a cart for whoever decides, with which somebody orders who may do that", () =>
    Effect.gen(function* () {
      const { invitationTo, url } = yield* Installation;
      const theirs = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(theirs, url, "customer", lena);
      const page = yield* opened(theirs);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const sum = page.locator("main .order-sum");
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* asked(() => page.goto(at("/store/virtual-servers/vps-s"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main [name=hosts]").fill("box.flow.example\nmail.flow.example"));
      yield* asked(() => page.locator("main [name=sshKey]").fill("ssh-ed25519 AAAA"));
      yield* asked(() => page.locator("main .order-ways button[type=button]").click());
      yield* looks(page, problems);
      yield* asked(() => page.locator("main [name=sshKey]").fill(edKey));
      yield* asked(() => page.locator("main .order-ways button[type=button]").click());
      yield* checkOut(page);
      yield* asked(() => page.locator("[name='order.notes']").fill("Vor Montag, bitte."));
      yield* asked(() => sum.locator("a[href*='form=handOn']").click());
      yield* asked(() => inFront.getByRole("radio", { name: "Angebot" }).check());
      yield* asked(() => inFront.locator("[name=recipient]").fill("books@example.net"));
      yield* looks(page, problems);
      yield* asked(() => inFront.locator("button[type=submit]").click());
      yield* asked(() => page.locator("main").getByText("books@example.net").waitFor());
      // Whoever accepts it says what number the order has with them.
      assert.strictEqual(yield* asked(() => page.locator("[name='order.purchaseOrder']").count()), 0);
      yield* looks(page, problems);
      yield* asked(() => sum.getByRole("button", { name: "Angebot senden" }).click());
      yield* asked(() => page.waitForURL("**/quotes/*"));
      yield* asked(() => page.locator("main").getByText("Vor Montag, bitte.").waitFor());
      assert.strictEqual(yield* asked(() => page.locator("main").getByText(edKey).count()), 2);
      yield* looks(page, problems);
      yield* asked(() => page.getByRole("link", { name: "Annehmen" }).click());
      yield* asked(() => inFront.locator("[name=purchaseOrder]").fill("PO-7"));
      yield* looks(page, problems);
      yield* asked(() => inFront.getByRole("button", { name: "Annehmen" }).click());
      yield* asked(() => page.waitForURL("**/invoices/*"));
      yield* asked(() => page.goto(at("/products")));
      yield* asked(() => page.locator("main").getByText("flow.example").first().waitFor());

      // One of the family may see what is ordered, and has the owner of the account order it.
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "de" });
      const other = yield* opened(context);
      const wrong = listenTo(other);
      const link = yield* invitationTo("jonas@example.com");
      yield* asked(() => other.goto(link, { waitUntil: "networkidle" }));
      yield* asked(() => other.getByRole("radio", { name: "Passwort" }).check());
      yield* asked(() => other.locator("main [name=password]").fill(password));
      yield* asked(() => other.getByRole("button", { name: "Annehmen" }).click());
      yield* asked(() => other.waitForURL((address) => !String.includes("/invitation/")(address.pathname)));
      yield* asked(() => other.goto(at("/store"), { waitUntil: "networkidle" }));
      yield* fillCart(other);
      yield* checkOut(other);
      yield* asked(() => other.locator("main").getByText("Inhaberschaft").waitFor());
      assert.strictEqual(yield* asked(() => other.locator("main input[name=way]").count()), 0);
      yield* looks(other, wrong);
      yield* asked(() => other.getByRole("button", { name: "Angebot senden" }).click());
      yield* asked(() => other.waitForURL("**/quotes/*"));
      yield* asked(() => other.getByRole("button", { name: "Ablehnen" }).waitFor());
      assert.strictEqual(yield* asked(() => other.getByRole("link", { name: "Annehmen" }).count()), 0);
    }).pipe(Effect.scoped),
  );

  it.effect("have a visitor and a customer wait for what is sold out, and keep it for them once it is there", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const staff = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(staff, url, "staff", staffEmail);
      const desk = yield* opened(staff);
      const ownProblems = listenTo(desk);
      const setStock = Effect.fnUntraced(function* (stock: string, arrivesOn: string) {
        yield* asked(() => desk.getByRole("link", { name: "Change stock" }).click());
        const form = desk.locator("dialog[open]");
        yield* asked(() => form.locator("[name=stock]").fill(stock));
        yield* asked(() => form.locator("[name=arrivesOn]").fill(arrivesOn));
        yield* looks(desk, ownProblems);
        yield* asked(() => form.locator("button[type=submit]").click());
        yield* asked(() => form.waitFor({ state: "detached" }));
      });
      yield* asked(() => desk.goto(at("/admin/products")));
      yield* asked(() => desk.getByRole("link", { name: "VPS S", exact: true }).click());
      yield* asked(() => desk.getByRole("link", { name: "Setup" }).click());
      yield* setStock("0", "2099-01-08");

      const stranger = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en-GB" }));
      const strangerProblems = listenTo(stranger);
      yield* asked(() => stranger.goto(at("/store/virtual-servers/vps-s")));
      yield* asked(() => stranger.locator("main").getByText("8 Jan 2099").waitFor());
      yield* looks(stranger, strangerProblems);
      yield* asked(() => stranger.locator("main [name=email]").fill("rafael@example.com"));
      yield* asked(() => stranger.getByRole("button", { name: "Join waiting list" }).click());
      yield* asked(() => stranger.getByText("Confirmation link sent to rafael@example.com").waitFor());

      const context = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/store/virtual-servers/vps-s")));
      yield* asked(() => page.locator("main [name=quantity]").fill("2"));
      yield* asked(() => page.getByRole("button", { name: "Auf Warteliste setzen" }).click());
      yield* asked(() => page.getByText("Auf der Warteliste").waitFor());
      yield* looks(page, problems);

      yield* setStock("3", "");
      // It is kept for them by itself after some seconds, and the page is asked for anew.
      const isKept = Effect.andThen(
        asked(() => page.reload({ waitUntil: "networkidle" })),
        asked(() => page.getByText("Reserviert bis").isVisible()),
      );
      yield* Effect.repeat(isKept, { until: (is) => is, schedule: Schedule.spaced("1 second"), times: 20 });
      // Every one of them has a name of its own.
      const names = page.locator("main [name=hosts]");
      assert.strictEqual(yield* asked(() => names.inputValue()), "\n");
      yield* asked(() => names.fill("shop.example.com\nmail.example.com"));
      yield* asked(() => page.getByRole("radio", { name: "Passwort" }).check());
      yield* looks(page, problems);
      yield* asked(() => page.locator("main .order-ways button[type=button]").click());
      yield* asked(() => page.getByRole("dialog", { name: "Warenkorb" }).getByText("VPS S").first().waitFor());
      // Somebody else has only an old link.
      yield* asked(() => stranger.goto(at("/store/virtual-servers/vps-s?kept=01a2ae5f-2521-76bc-82ba-3beabf7b4473")));
      yield* asked(() => stranger.getByText("Reservation ended").waitFor());
      yield* looks(stranger, strangerProblems);
    }).pipe(Effect.scoped),
  );

  it.effect("give a stranger and a customer what costs nothing on its own page", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const stranger = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en-GB" }));
      const strangerProblems = listenTo(stranger);
      const card = stranger.locator("main .order-sum");
      yield* asked(() => stranger.goto(at("/store/web-hosting/trial")));
      yield* asked(() => stranger.locator("main [name='configuration.domain.name']").fill("www"));
      yield* asked(() => card.getByText("Address not available").waitFor());
      yield* asked(() => stranger.locator("main [name='configuration.domain.name']").fill("Camille"));
      yield* asked(() => card.getByText("Address not available").waitFor({ state: "detached" }));
      yield* asked(() => stranger.locator("main").getByText("Reminder").waitFor());
      yield* looks(stranger, strangerProblems);
      yield* send(
        stranger,
        { "newcomer.email": "moreau@example.com", "newcomer.account.name": "Camille Moreau" },
        "**/orders/*",
      );
      yield* asked(() => stranger.getByText("camille.tokyo1.example.net").first().waitFor());

      const context = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/store/web-hosting/trial")));
      const name = page.locator("main [name='configuration.domain.name']");
      yield* asked(() => name.fill("camille"));
      yield* asked(() => page.locator("main .order-sum").getByText("Adresse nicht verfügbar").waitFor());
      yield* asked(() => name.fill("toechter"));
      yield* asked(() =>
        page.locator("main .order-sum").getByText("Adresse nicht verfügbar").waitFor({ state: "detached" }),
      );
      yield* looks(page, problems);
      yield* send(page, {}, "**/orders/*");
      yield* asked(() => page.getByText("toechter.tokyo1.example.net").first().waitFor());
      yield* looks(page, problems);
    }).pipe(Effect.scoped),
  );

  it.effect("go on with another name if somebody was faster, with all that was filled in", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/store/web-hosting/business"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator('main form [name="domain.wanted"]').fill("camille-cuisine"));
      const found = page.getByRole("row", { name: /camille-cuisine\.com/u });
      yield* asked(() => found.getByRole("button", { name: "Choose" }).click());
      yield* asked(() => page.locator("main .order-ways button[type=button]").click());
      yield* asked(() => page.getByRole("dialog", { name: "Cart" }).getByText("camille-cuisine.com").waitFor());
      // The name was free when it was looked for.
      const free = yield* asked(() => page.evaluate(() => localStorage.getItem("wsctl-cart") ?? ""));
      const taken = String.replaceAll("camille-cuisine.com", "schmidt-und-toechter.com")(free);
      yield* asked(() => page.evaluate((cart) => localStorage.setItem("wsctl-cart", cart), taken));
      yield* asked(() => page.goto(at("/checkout"), { waitUntil: "networkidle" }));

      // The domain is for somebody else.
      yield* asked(() => page.getByLabel("Registrant of the domains").selectOption({ label: "Other details" }));
      const sheet = page.getByRole("dialog", { name: "Registrant of the domains" });
      const person = { givenName: "Elif", familyName: "Aydin", email: "elif@example.com", phone: "+49301234567" };
      yield* Effect.forEach(Record.toEntries(person), ([name, value]) =>
        asked(() => sheet.locator(`[name="${name}"]`).fill(value)),
      );
      yield* asked(() => sheet.locator('[name="address.country"]').selectOption("DE"));
      yield* asked(() => sheet.locator("textarea").first().fill("Marktplatz 9"));
      yield* asked(() => sheet.locator("button[type=submit]").click());
      yield* asked(() => sheet.waitFor({ state: "detached" }));

      const field = (name: string) => page.locator(`main form [name="${name}"]`);
      yield* asked(() => field("account.name").fill("Camille Moreau"));
      yield* asked(() => field("email").fill("camille@example.com"));
      const place = page.locator("main .order-sum button[type=submit]");
      yield* asked(() => place.click());
      yield* asked(() => page.getByText("Nothing charged, 1 item cannot be ordered").waitFor());
      assert.isTrue(yield* asked(() => place.getAttribute("aria-disabled").then((is) => is === "true")));
      const others = page.locator("main .order-wrong");
      yield* asked(() => others.getByRole("searchbox").fill("camille-cuisine"));
      yield* asked(() => others.getByRole("button", { name: "Replace by camille-cuisine.org" }).click());
      yield* asked(() => others.waitFor({ state: "detached" }));
      yield* asked(() => page.locator("main .order-sum").getByText("camille-cuisine.org").waitFor());
      assert.strictEqual(yield* asked(() => field("account.name").inputValue()), "Camille Moreau");
      yield* asked(() => place.click());
      yield* asked(() => page.waitForURL("**/orders/*"));
    }).pipe(Effect.scoped),
  );

  it.effect("say what a domain needs that stays where it is", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problems = listenTo(page);
      yield* asked(() =>
        page.route("**/api/store/products/*/directions*", (route) => route.fulfill({ json: elsewhere })),
      );
      yield* asked(() => page.goto(at("/store/web-hosting/starter?domain=own")));
      yield* asked(() => page.locator('main form [name="domain.name"]').fill("flow.example"));
      const rows = page.locator("main form table", { hasText: "Target" }).locator("tbody tr");
      yield* asked(() => rows.nth(2).waitFor());
      assert.deepStrictEqual(yield* asked(() => rows.getByRole("rowheader").allTextContents()), ["NS", "NS", "A"]);
      yield* asked(() => rows.nth(2).getByText("203.0.113.10").waitFor());
      yield* looks(page, problems);
    }).pipe(Effect.scoped),
  );

  it.effect("tell a company whose number it has entered, and leave alone what it has written itself", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* checkOut(page);
      // The installation asks no authority, so what one would say is put into the answer on its way.
      const lyon = { area: "", locality: "LYON", district: "", postcode: "69001", sortingCode: "" };
      const found = {
        name: "CAMILLE CUISINE",
        address: { ...lyon, country: "FR", lines: ["12 RUE DE LA REPUBLIQUE"] },
      };
      yield* asked(() =>
        page.route("**/api/store/quotes*", (route) => {
          const asks = String.includes("FR00123456789")(route.request().postData() ?? "");
          const taxId = asks ? { state: "confirmed", ...found } : null;
          return (
            route
              .fetch()
              .then((response) =>
                response.json().then((quote) => route.fulfill({ response, json: { ...quote, taxId } })),
              )
              // A page that was closed meanwhile wants no answer any more.
              .catch(Function.constVoid)
          );
        }),
      );
      const field = (name: string) => page.locator(`main form [name="${name}"]`);
      const holds = (name: string) => asked(() => field(`account.${name}`).inputValue());
      yield* asked(() => page.getByRole("combobox", { name: "Buyer" }).selectOption({ label: "Company" }));
      yield* asked(() => field("account.taxId").fill("FR00123456789"));
      yield* asked(() => page.getByText("Confirmed by the tax authority").waitFor());
      assert.deepStrictEqual(
        yield* Effect.forEach(["company", "address.country", "address.lines", "address.postcode"], holds),
        ["CAMILLE CUISINE", "FR", "12 RUE DE LA REPUBLIQUE", "69001"],
      );
      // The address belongs to that country alone, and the name was changed by hand.
      yield* asked(() => field("account.company").fill("Camille Cuisine SARL"));
      yield* asked(() => field("account.address.country").selectOption("BE"));
      yield* settled(page);
      assert.deepStrictEqual(yield* Effect.forEach(["company", "address.lines"], holds), ["Camille Cuisine SARL", ""]);
      // What is still on its way would be asked of a browser that is closed.
      yield* asked(() => page.unrouteAll({ behavior: "wait" }));
    }).pipe(Effect.scoped),
  );

  it.effect("keep what somebody new has written while nobody says what it costs", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* checkOut(page);
      const field = (name: string) => page.locator(`main form [name="${name}"]`);
      yield* asked(() => field("account.name").fill("Sam Reed"));
      yield* asked(() => page.getByRole("combobox", { name: "Buyer" }).selectOption({ label: "Company" }));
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
      yield* Effect.forEach([at("/news#cart"), at("/checkout")], (address) =>
        Effect.gen(function* () {
          yield* asked(() => page.goto(address));
          yield* asked(() => page.getByRole("link", { name: "Order", exact: true }).click());
          yield* asked(() => page.waitForURL(`**${at("/store")}`));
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

  it.effect("keep the words of the list of products whole on a tablet, in languages with longer ones as well", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      yield* Effect.forEach(["en", "de", "fr"], (locale) =>
        Effect.gen(function* () {
          const page = yield* opened(yield* visitor(browser, { baseURL: url, locale, viewport: wide }));
          yield* asked(() => page.goto(at("/")));
          const list = page.locator("main .scroll-broad");
          yield* Effect.forEach([1024, 820, 700, 620], (width) =>
            Effect.gen(function* () {
              yield* asked(() => page.setViewportSize({ width, height: 900 }));
              yield* settled(page);
              assert.deepStrictEqual(yield* brokenWords(page), [], `${locale} at ${width}`);
              const beyond = yield* asked(() => list.evaluate((all) => all.scrollWidth - all.clientWidth));
              assert.strictEqual(beyond, 0, `the list fits in ${locale} at ${width}`);
            }),
          );
        }),
      );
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

  it.effect("say what keeps a domain from moving here, and take its transfer code after the order", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB", viewport: wide });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      // No test asks a registry, so what one says is put in here.
      const say = (name: string, json: unknown) =>
        asked(() => page.route(`**/api/store/whois/${name}*`, (route) => route.fulfill({ json })));
      yield* say("sold-by-nobody.com", { _tag: "Unregistered", name: "sold-by-nobody.com" });
      yield* say("held-tight.com", registered("held-tight.com", "client transfer prohibited"));
      yield* say("good-bread.com", registered("good-bread.com"));

      const order = page.locator("main .order-sum .button-main");
      const name = page.locator('main form [name="domain.name"]');
      yield* asked(() => page.goto(at("/store/web-hosting/business?domain=transfer"), { waitUntil: "networkidle" }));
      yield* asked(() => name.fill("sold-by-nobody.com"));
      yield* asked(() => page.getByText("Nicht registriert", { exact: true }).waitFor());
      assert.isTrue(yield* asked(() => order.isDisabled()));
      yield* asked(() => name.fill("held-tight.com"));
      yield* asked(() =>
        page.getByRole("row", { name: /^Transfersperre client transfer prohibited Nicht/u }).waitFor(),
      );
      assert.isTrue(yield* asked(() => order.isDisabled()));

      yield* asked(() => name.fill("good-bread.com"));
      yield* asked(() => page.getByRole("row", { name: /^Transfersperre Keine Bestanden/u }).waitFor());
      yield* asked(() => order.click());
      yield* asked(() => page.waitForURL("**/checkout"));
      yield* asked(() => order.click());
      yield* asked(() => page.waitForURL("**/orders/**"));
      const ordered = page.getByRole("row", { name: /good-bread\.com Transfer/u });
      yield* asked(() => ordered.getByText("Transfercode fehlt").waitFor());
      yield* asked(() => ordered.getByRole("link", { name: "good-bread.com" }).click());

      const code = page.locator('main [name="authCode"]');
      yield* asked(() => code.fill("EPP-1234"));
      yield* asked(() => page.locator("main form").getByRole("button", { name: "Speichern" }).click());
      yield* asked(() => code.waitFor({ state: "detached" }));
      yield* asked(() => page.getByText("Transfercode gespeichert").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say who has a name, and have a mail sent on the day on which it is free", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "de" });
      const page = yield* opened(context);
      const problems = listenTo(page);
      const name = "brot-und-salz.com";
      yield* asked(() =>
        page.route(`**/api/store/whois/${name}`, (route) =>
          route.fulfill({ json: registered(name, "client transfer prohibited") }),
        ),
      );
      const record = `/domain-search/${name}`;
      yield* asked(() => page.goto(at(record)));
      yield* asked(() => page.getByText("abuse@registrar.example").waitFor());
      yield* asked(() => page.getByText(`Domain Name: ${name}`).waitFor());
      yield* asked(() => page.getByText("Gesperrt").waitFor());
      yield* asked(() => page.getByRole("link", { name: "Benachrichtigen, sobald frei" }).click());
      yield* asked(() => page.waitForURL("**/login?next=*"));

      yield* signIn(context, url, "customer", lena);
      yield* asked(() => page.goto(at(record)));
      yield* asked(() => page.getByRole("button", { name: "Benachrichtigen, sobald frei" }).click());
      yield* asked(() => page.getByRole("button", { name: "Benachrichtigung beenden" }).waitFor());
      yield* asked(() => page.goto(at("/domain-search")));
      const watched = page.getByRole("row", { name });
      yield* asked(() => watched.getByRole("button", { name: "Beenden" }).click());
      yield* asked(() => watched.waitFor({ state: "detached" }));

      yield* asked(() => page.goto(at(record)));
      yield* asked(() => page.getByRole("link", { name: /^Übertragen für/u }).click());
      yield* asked(() => page.getByRole("dialog").getByText("client transfer prohibited").waitFor());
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
        yield* checkOut(page);
        const country = page.getByRole("combobox", { name: "Land" });
        // Nothing is chosen before the list has come.
        const first = yield* asked(() => country.locator("option:not([value=''])").first().textContent());
        return { first, chosen: yield* asked(() => country.inputValue()) };
      });
      assert.deepStrictEqual(yield* proposed("de"), { first: "Japan", chosen: "" });
      assert.deepStrictEqual(yield* proposed("de-AT"), { first: "Japan", chosen: "AT" });
    }).pipe(Effect.scoped),
  );

  it.effect("gather names beside what was found, and take them to the checkout", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/domain-search?name=tokyo-ramen"), { waitUntil: "networkidle" }));
      const add = page.getByRole("button", { name: /^Add tokyo-ramen\./u });
      const order = page.getByRole("region", { name: "Order" });
      const chosen = yield* asked(() => add.first().getAttribute("aria-label"));
      const name = String.replace("Add ", "")(chosen ?? "");

      yield* asked(() => add.first().click());
      yield* asked(() => page.getByRole("button", { name: "Added", exact: true }).waitFor());
      yield* asked(() => order.getByText(name, { exact: true }).waitFor());
      yield* asked(() => order.getByRole("button", { name: `Remove ${name}` }).click());
      yield* asked(() => page.getByRole("button", { name: `Add ${name}` }).click());
      yield* asked(() => order.getByRole("button", { name: "Checkout" }).click());
      yield* asked(() => page.waitForURL("**/checkout"));
      yield* asked(() => page.getByRole("region", { name: "Order" }).getByText(name, { exact: true }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("look up a whole list, and order what can be had of it together", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      const problems = listenTo(page);
      const sold = yield* asked(() =>
        page.request.get(at("/api/store/extensions?language=en")).then((response) => response.json()),
      );
      const com = { extension: sold.extensions.find((one: { extension: string }) => one.extension === ".com") };
      const domains = [
        { ...com, name: "weber-physio.com", state: "available", premium: null },
        { ...com, name: "weber-praxis.com", state: "available", premium: null },
        { ...com, name: "weber-berlin.com", state: "taken", premium: null },
        { extension: null, name: "ada.example", state: "not_offered", premium: null },
      ];
      yield* asked(() =>
        page.route("**/api/store/domains/answers?*", (route) =>
          route.fulfill({
            contentType: "application/x-ndjson",
            json: {
              currency: sold.currency,
              domains: Array.filter(domains, ({ name }) => String.includes(name)(route.request().postData() ?? "")),
              awaited: [],
            },
          }),
        ),
      );
      const order = page.getByRole("region", { name: "Order" });
      const box = (name: string) => page.getByRole("checkbox", { name: `Select ${name}`, exact: true });

      yield* asked(() => page.goto(at("/domain-search"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Bulk search" }).click());
      yield* asked(() =>
        page
          .getByRole("textbox", { name: "Domains" })
          .fill("weber-physio\nweber-praxis\nweber-berlin\nada.example\n!?"),
      );
      yield* asked(() => page.getByRole("button", { name: "Search", exact: true }).click());
      yield* asked(() => page.getByText("No domain names: !?").waitFor());
      yield* asked(() => order.getByText("Registration, 2 domains").waitFor());
      yield* asked(() => order.getByText("Transfer, 1 domain").waitFor());
      assert.isTrue(yield* asked(() => box("weber-berlin.com").isChecked()));
      assert.isTrue(yield* asked(() => box("ada.example").isDisabled()), "nobody can have it here");

      const [file] = yield* asked(() =>
        Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]),
      );
      const stream = yield* asked(() => file.createReadStream());
      const lines = yield* asked(() => stream.setEncoding("utf8").toArray());
      assert.match(
        Array.join(lines, ""),
        /^\uFEFF?Domain name,Action,Status,Price\r\nweber-physio\.com,Registration,/u,
      );

      const bar = page.getByRole("group", { name: "Selection" });
      yield* asked(() => bar.getByRole("button", { name: "Transfer 1" }).click());
      yield* asked(() => bar.getByText("1 selected").waitFor());
      yield* asked(() => bar.getByRole("button", { name: "Remove" }).click());
      yield* asked(() => box("weber-berlin.com").waitFor({ state: "detached" }));
      yield* asked(() => box("weber-physio.com").check());
      yield* asked(() => order.getByText("Registration, 1 domain").waitFor());
      yield* asked(() => order.getByRole("button", { name: "Checkout" }).click());
      yield* asked(() => page.waitForURL("**/checkout"));
      yield* asked(() =>
        page.getByRole("region", { name: "Order" }).getByText("weber-physio.com", { exact: true }).waitFor(),
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say of a name that it is being checked until its registry has answered", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const currency = { code: "EUR", decimals: 2 };
      const found = { name: "ada.org", state: "unknown", extension: null, premium: null };
      yield* asked(() =>
        page.route("**/api/store/domains/answers?*", (route) =>
          route.fulfill({
            contentType: "application/x-ndjson",
            json: { currency, domains: [found], awaited: [found.name] },
          }),
        ),
      );
      yield* asked(() => page.goto(at("/domain-search?name=ada"), { waitUntil: "networkidle" }));
      yield* asked(() =>
        page
          .getByRole("row", { name: /ada\.org/u })
          .getByText("Being checked")
          .waitFor(),
      );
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
        page.route("**/api/store/domains/answers?*", (route) =>
          route.fulfill({ contentType: "application/x-ndjson", json: { currency, domains: [], awaited: [] } }),
        ),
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
