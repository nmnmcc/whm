/** The demo, as a host for files serves it: the server with its database runs in the browser. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Option, String } from "effect";
import type { FrameLocator, Locator, Page } from "playwright-core";

import * as Demo from "#demo/Demo";

import { Host } from "./Host.ts";
import { asked, browsers, listenTo, obstacles, opened, visitor, wide } from "./person.ts";

const host = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    yield* Demo.make(root);
    return Host.layer(root, "/wsctl/demo");
  }),
).pipe(Layer.provideMerge(NodeServices.layer));

/**
 * Chooses to look as a customer, and waits until the first page of that side is wholly there. Until its styles have
 * arrived, which a browser waits for before it shows anything but a test does not, a page has the navigation of small
 * screens as well as that of wide ones.
 */
const asCustomer = Effect.fnUntraced(function* (page: Page) {
  yield* asked(() => page.getByRole("button", { name: /^Customer/u }).click());
  yield* asked(() =>
    page.waitForFunction(() => {
      const side = document.querySelector<HTMLIFrameElement>("iframe[title=Customer]")?.contentDocument;
      return side?.readyState === "complete" && side.querySelector("h1") !== null;
    }),
  );
});

/**
 * Asks the shop without a pause for what its pages ask now and then, until it is over, and keeps what was refused. It is
 * only a moment in which one session has ended and the next has not begun, so several ask at once.
 */
const pester = Effect.fnUntraced(function* (page: Page, shop: FrameLocator) {
  const address = yield* asked(() => shop.locator("html").evaluate(({ baseURI }) => baseURI));
  const [base = ""] = String.match(/^.*\/at\/[^/]+/u)(address).pipe(Option.getOrElse(Array.empty));
  const heard = yield* asked(() =>
    page.evaluateHandle((path) => {
      const all = { isOver: false, answers: 0, refused: new globalThis.Array<number>() };
      const ask = (): Promise<void> =>
        // oxlint-disable-next-line effecttsgo/global-fetch -- This runs in the page, which has nothing of Effect.
        fetch(path).then(({ ok, status }) => {
          all.answers += 1;
          if (!ok) all.refused.push(status);
          return all.isOver ? undefined : ask();
        });
      for (let asker = 0; asker < 8; asker += 1) void ask();
      return all;
    }, `${base}/api/sign-in/requests`),
  );
  return {
    stop: asked(() =>
      heard.evaluate((all) => {
        all.isOver = true;
        return { answers: all.answers, refused: all.refused };
      }),
    ),
  };
});

/** Waits for the day after the one that the calendar of the demo shows. One that never comes is named by the day before it. */
const dayAfter = (page: Page, shown: string) =>
  asked(() => page.locator(".stage-time p").filter({ hasNotText: shown }).waitFor());
const dayNow = (page: Page) => asked(() => page.locator(".stage-time p").innerText());

const passDay = Effect.fnUntraced(function* (page: Page) {
  const before = yield* dayNow(page);
  yield* asked(() => page.getByRole("button", { name: "Next day" }).click());
  yield* dayAfter(page, before);
});

/** Lets a month pass. That takes a while, so each of its days is waited for by itself. */
const passMonth = Effect.fnUntraced(function* (page: Page) {
  const passing = page.getByRole("progressbar", { name: "Time passes" });
  yield* asked(() => page.getByRole("button", { name: "30 days later" }).click());
  yield* asked(() => passing.waitFor());
  yield* Effect.gen(function* () {
    const before = yield* dayNow(page);
    const isOver = (yield* asked(() => passing.count())) === 0;
    if (!isOver) yield* dayAfter(page, before);
    return isOver;
  }).pipe(Effect.repeat({ until: (isOver) => isOver }));
  yield* asked(() => page.getByText(/^Meanwhile – invoices: [1-9]/u).waitFor());
});

/** Opens a mail as the one who got it, and presses its button. */
const follow = Effect.fnUntraced(function* (page: Page, reader: string, subject: RegExp) {
  yield* asked(() =>
    page.locator(".mails-list li", { hasText: reader }).getByRole("button", { name: subject }).first().click(),
  );
  yield* asked(() => page.frameLocator("article iframe").locator("a.button").click());
});

layer(host, { timeout: "3 minutes", excludeTestServices: true })("The demo", (it) => {
  it.effect("sells, writes mails and lets time pass without a server", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const places = page.locator(".stage-places .views button");
      const shop = page.frameLocator("iframe[title=Customer]");
      const office = page.frameLocator("iframe[title=Staff]");
      const fs = yield* FileSystem.FileSystem;
      /** What the browser keeps when something is pressed. */
      const kept = Effect.fnUntraced(function* (pressed: Locator) {
        const [file] = yield* asked(() => Promise.all([page.waitForEvent("download"), pressed.click()]));
        return yield* fs.readFileString(yield* asked(() => file.path()));
      });

      yield* asked(() => page.goto(`${url}/`));
      // Chosen while the world opens, which is there as soon as it can be.
      yield* asCustomer(page);
      yield* asked(() => shop.getByRole("link", { name: /^INV-/u }).first().click());
      yield* asked(() => shop.getByRole("link", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByRole("radio", { name: "Pay by card" }).check());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByRole("heading", { name: "Payment provider of the demo" }).waitFor());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => shop.locator("main .head .status", { hasText: /^Paid$/u }).waitFor());
      assert.match(yield* kept(shop.getByRole("link", { name: "PDF" })), /^%PDF-/u);

      yield* asked(() => places.filter({ hasText: "Mails" }).click());
      // The contacts who want invoices get copies, each in their own language.
      yield* asked(() =>
        page
          .getByRole("button", { name: /^Invoice INV-.*, paid/u })
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { name: /^Invoice INV-.*, paid$/u }).waitFor());
      assert.match(yield* kept(page.getByRole("button", { name: /\.pdf$/u }).first()), /^%PDF-/u);

      // A month brings bills, and a customer from Japan reads hers in her language.
      yield* passMonth(page);
      yield* follow(page, "aoi@example.com", /請求書/u);
      yield* asked(() => shop.getByRole("heading", { level: 1, name: /請求書/u }).waitFor());

      yield* asked(() => places.filter({ hasText: "Staff" }).click());
      yield* asked(() => office.getByRole("heading", { level: 1, name: "To do" }).waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("knows who is signed in also while days pass, and when somebody else opens a mail", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const shop = page.frameLocator("iframe[title=Customer]");
      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      const { stop } = yield* pester(page, shop);
      yield* asked(() => page.locator(".stage-places .views button").filter({ hasText: "Mails" }).click());
      // Every day ends the sessions and begins new ones.
      const days = 3;
      yield* Effect.replicateEffect(passDay(page), days, { discard: true });
      yield* follow(page, "miguel@example.com", /^Invoice INV-.* overdue/u);
      yield* asked(() => shop.getByRole("heading", { level: 1, name: /INV-/u }).waitFor());
      const { answers, refused } = yield* stop;
      assert.isAtLeast(answers, days);
      assert.deepStrictEqual(refused, []);
    }).pipe(Effect.scoped),
  );

  it.effect("has a telephone that pays a code on the screen, which the page of the invoice then sees", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");

      yield* asked(() => page.goto(`${url}/`));
      yield* asked(() => page.getByRole("button", { name: /^Customer/u }).click());
      yield* asked(() => shop.getByRole("link", { name: /^INV-/u }).first().click());
      yield* asked(() => shop.getByRole("link", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByRole("radio", { name: "Pay with Alipay" }).check());
      yield* asked(() => shop.getByRole("button", { name: /^Pay /u }).click());
      yield* asked(() => shop.getByText("Scan the code with Alipay.").waitFor());
      yield* asked(() => page.getByRole("button", { name: "Phone" }).click());
      // The sample paid with Alipay before, and Antom names each payment once.
      yield* asked(() => page.getByRole("dialog", { name: "Phone" }).getByRole("button", { name: /^Pay /u }).click());
      yield* asked(() => shop.locator("main .head .status", { hasText: /^Paid$/u }).waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("finds a domain for a few words, and narrows down what it proposes", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const names = shop.locator("main tbody th");
      const found = (name: string) => names.getByText(name, { exact: true });
      const listed = asked(() => names.allInnerTexts()).pipe(
        Effect.map(Array.map((text) => Array.headNonEmpty(String.split(text, "\n")))),
      );
      const choose = (name: string, choice: string) =>
        asked(() => shop.getByRole("combobox", { name }).selectOption(choice));

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => shop.getByRole("link", { name: "Find domain" }).click());
      yield* asked(() => shop.locator("main .finding-line input").fill("Tokyo Ramen Shop"));
      yield* asked(() => shop.locator("main").getByRole("button", { name: "Search", exact: true }).click());
      yield* asked(() => found("tokyo-ramen-shop.com").waitFor());
      const all = yield* listed;
      assert.strictEqual(all[0], "tokyoramenshop.com");
      assert.isAtLeast(all.length, 6);

      yield* choose("Extension", ".org");
      yield* asked(() => found("tokyoramenshop.com").waitFor({ state: "detached" }));
      yield* asked(() => found("tokyoramen.org").waitFor());
      assert.isTrue(Array.every(yield* listed, String.endsWith(".org")));
      yield* choose("Length", "Up to 10 characters");
      yield* asked(() => found("tokyoramenshop.org").waitFor({ state: "detached" }));
      yield* asked(() => found("tokyoramen.org").waitFor());
      assert.isTrue(Array.every(yield* listed, (name) => name.length <= "tokyoramen.org".length));
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("has a registrar that keeps the records, the forwards and the contacts of a domain", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const link = (name: string) => shop.getByRole("link", { name, exact: true });

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => link("Products").click());
      const kinds = shop.getByRole("navigation", { name: "Type" });
      yield* asked(() => kinds.getByRole("link", { name: "Domains" }).click());
      yield* asked(() => link("toechter.de").click());
      yield* asked(() => link("DNS records").click());
      const back = { name: "Use name servers of the registrar" };
      yield* asked(() => shop.getByRole("button", back).click());
      yield* asked(() => shop.getByRole("alertdialog").getByRole("button", back).click());
      yield* asked(() => shop.getByText("Without effect").waitFor({ state: "detached" }));
      const main = shop.locator("main");
      const inFront = shop.locator("dialog[open]");
      const closed = asked(() => inFront.waitFor({ state: "detached" }));
      const row = (name: string) =>
        main.getByRole("row").filter({ has: shop.getByRole("cell", { name, exact: true }) });

      yield* asked(() => main.getByRole("link", { name: "New", exact: true }).click());
      yield* asked(() => inFront.getByRole("combobox", { name: "Type" }).selectOption("CNAME"));
      yield* asked(() => inFront.getByRole("textbox", { name: "Real name" }).fill("host.example.org"));
      const called = inFront.getByRole("textbox", { name: "Name", exact: true });
      yield* asked(() => called.fill("www"));
      yield* asked(() => inFront.getByText("Cannot stand beside CNAME www toechter.de").waitFor());
      yield* asked(() => called.fill("docs"));
      yield* asked(() => inFront.getByRole("button", { name: "Add" }).click());
      yield* closed;
      yield* asked(() => row("host.example.org").waitFor());

      // What the mail needs is not changed by mistake.
      yield* asked(() => main.getByRole("link", { name: /^Edit: MX/u }).click());
      yield* asked(() => inFront.getByRole("textbox", { name: "Mail server" }).fill("mail.example.net"));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => inFront.getByText("Confirmation required").waitFor());
      yield* asked(() => inFront.locator("label", { hasText: "Mail may no longer arrive" }).click());
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* closed;
      yield* asked(() => row("mail.example.net").waitFor());

      yield* asked(() => main.getByRole("button", { name: "Restore" }).first().click());
      yield* asked(() => shop.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click());
      yield* asked(() => row("mail.example.net").waitFor({ state: "detached" }));
      yield* asked(() => row("host.example.org").waitFor());

      yield* asked(() => main.getByRole("link", { name: "Import" }).click());
      const file = "www IN A 203.0.113.9\napi 600 IN A 203.0.113.12\n@ IN NS ns1.example.net.";
      yield* asked(() => inFront.getByRole("textbox", { name: "Zone file" }).fill(file));
      yield* asked(() => inFront.getByText("@ IN NS ns1.example.net.", { exact: true }).waitFor());
      yield* asked(() => inFront.getByRole("button", { name: "Add 1 record" }).click());
      yield* closed;
      yield* asked(() => row("203.0.113.12").waitFor());

      yield* asked(() => main.getByRole("link", { name: "Edit: Own name servers" }).click());
      yield* asked(() => main.getByRole("textbox", { name: "Name", exact: true }).fill("ns1"));
      yield* asked(() => main.getByRole("textbox", { name: /^IP address/u }).fill("203.0.113.53"));
      yield* asked(() => main.getByRole("button", { name: "Save" }).click());
      yield* asked(() => main.getByRole("rowheader", { name: "ns1.toechter.de" }).waitFor());

      yield* asked(() => link("DNS").click());
      yield* asked(() => main.getByRole("link", { name: "Change: Name servers" }).click());
      yield* asked(() => main.locator("label", { hasText: "Another provider" }).click());
      yield* asked(() => main.getByRole("textbox", { name: "Name server 1" }).fill("ns1.example.org"));
      yield* asked(() => main.getByRole("textbox", { name: "Name server 2" }).fill("ns2.example.org"));
      yield* asked(() => main.getByRole("button", { name: "Check" }).click());
      yield* asked(() => main.getByRole("row", { name: /^MX @/u }).getByText("Missing").waitFor());

      yield* asked(() => link("Forwarding").click());
      yield* asked(() => shop.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click());
      yield* asked(() => main.getByRole("textbox", { name: "Address" }).fill("anybody@toechter.de"));
      yield* asked(() => main.getByRole("status").getByText("*@toechter.de").waitFor());

      yield* asked(() => link("Contacts").click());
      yield* asked(() => main.getByRole("textbox", { name: "E-mail address" }).fill("office@example.com"));
      yield* asked(() => main.getByText("Consent, if asked for").nth(1).waitFor());
      yield* asked(() => main.locator("label", { hasText: "schmidt-und-toechter.org" }).click());
      yield* asked(() => main.getByRole("button", { name: "Save" }).click());
      yield* asked(() => shop.getByText("Contacts saved").waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("orders a domain for a website on one page, and the mail to it goes on to the same names there", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const link = (name: string) => shop.getByRole("link", { name, exact: true });
      const main = shop.locator("main");

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => link("Products").click());
      yield* asked(() =>
        shop.getByRole("navigation", { name: "Type" }).getByRole("link", { name: "Websites" }).click(),
      );
      yield* asked(() => main.getByRole("link", { name: "toechter.example" }).first().click());
      yield* asked(() => main.getByRole("button", { name: "More actions" }).first().click());
      yield* asked(() => link("New domain").click());
      yield* asked(() => main.getByRole("heading", { level: 1, name: "New domain" }).waitFor());
      const radio = (name: string) => main.getByRole("radio", { name });
      assert.isTrue(yield* asked(() => radio("Registration").isDisabled()));

      yield* asked(() => main.getByRole("textbox", { name: "Name or words" }).fill("toechter-werkstatt"));
      yield* asked(() => main.getByRole("button", { name: "Search", exact: true }).click());
      yield* asked(() => main.getByRole("link", { name: "toechter-werkstatt.org" }).click());
      const sum = main.locator(".order-sum");
      const order = sum.getByRole("button", { name: /^Order and pay/u });
      yield* asked(() => order.waitFor());
      assert.isTrue(yield* asked(() => radio("Registration").isChecked()));
      assert.isTrue(yield* asked(() => radio("Transfer").isDisabled()));
      yield* asked(() => sum.getByText("E-mail forwarding").waitFor());
      yield* asked(() => main.locator("label", { hasText: "Auto-renewal" }).click());
      yield* asked(() => sum.getByText("Renewals").waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => sum.getByRole("combobox", { name: "Payment method" }).selectOption("stripe"));
      yield* asked(() => order.click());
      yield* asked(() => shop.getByRole("heading", { name: "Payment provider of the demo" }).waitFor());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => main.getByRole("heading", { level: 1, name: /^Order/u }).waitFor());

      yield* asked(() => link("Domains").click());
      yield* asked(() => link("toechter-werkstatt.org").click());
      yield* asked(() => link("Forwarding").click());
      yield* asked(() => main.getByText("info@toechter.example").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("has a domain signed with the keys that its name servers have", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const link = (name: string) => shop.getByRole("link", { name, exact: true });
      const main = shop.locator("main");

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => link("Products").click());
      yield* asked(() => shop.getByRole("navigation", { name: "Type" }).getByRole("link", { name: "Domains" }).click());
      yield* asked(() => link("toechter.de").click());
      yield* asked(() => link("Security").click());
      const signing = main.locator("section", { has: shop.getByRole("heading", { name: "DNSSEC" }) });
      yield* asked(() => signing.getByText("Off", { exact: true }).waitFor());
      yield* asked(() => signing.getByRole("heading", { name: "Key of the name servers" }).waitFor());

      const turn = main.getByRole("switch", { name: "DNSSEC" });
      yield* asked(() => turn.click());
      yield* asked(() => signing.getByText("Active", { exact: true }).waitFor());
      yield* asked(() => signing.getByRole("heading", { name: "Key at the registry" }).waitFor());
      assert.isTrue(yield* asked(() => turn.isChecked()));

      yield* asked(() => turn.click());
      yield* asked(() => signing.getByText("Off", { exact: true }).waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );
});
