/** The demo, as a host for files serves it: the server with its database runs in the browser. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, String } from "effect";
import type { Locator, Page } from "playwright-core";

import * as Demo from "#demo/Demo";
import { Host } from "#website/Host";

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

layer(host, { timeout: "3 minutes", excludeTestServices: true })("The demo", (it) => {
  it.effect("sells, writes mails and lets time pass without a server", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const places = page.getByRole("tab");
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
      yield* asked(() => shop.getByRole("button", { name: "Pay by card" }).click());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByText("This invoice is paid.").waitFor());
      assert.match(yield* kept(shop.getByRole("link", { name: "PDF" })), /^%PDF-/u);

      yield* asked(() => places.filter({ hasText: "Mails" }).click());
      // The contacts who want invoices get copies, each in their own language.
      yield* asked(() =>
        page
          .getByRole("button", { name: /^Payment received/u })
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { name: "Payment received" }).waitFor());
      assert.match(yield* kept(page.getByRole("button", { name: /\.pdf$/u }).first()), /^%PDF-/u);

      yield* asked(() => page.getByRole("button", { name: "30 days later" }).click());
      yield* asked(() => page.getByText(/^Meanwhile – invoices: [1-9]/u).waitFor());
      // Somebody who reads Japanese opens the bill that a mail is about.
      yield* asked(() =>
        page
          .getByRole("button", { name: /請求書.*aoi@example\.com/u })
          .first()
          .click(),
      );
      yield* asked(() => page.frameLocator("article iframe").getByRole("link").first().click());
      yield* asked(() => shop.getByRole("heading", { level: 1, name: /請求書/u }).waitFor());

      yield* asked(() => places.filter({ hasText: "Staff" }).click());
      yield* asked(() => office.getByRole("heading", { level: 1, name: "Overview" }).waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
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
      yield* asked(() => shop.getByRole("button", { name: "Pay with Alipay" }).click());
      yield* asked(() => shop.getByText("Scan the code with Alipay.").waitFor());
      yield* asked(() => page.getByRole("button", { name: "Phone" }).click());
      // The sample paid with Alipay before, and Antom names each payment once.
      yield* asked(() => page.getByRole("dialog", { name: "Phone" }).getByRole("button", { name: /^Pay /u }).click());
      yield* asked(() => shop.getByText("This invoice is paid.").waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("finds a domain for a few words, and narrows down what it proposes", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const names = shop.locator("main table").first().locator("tbody th");
      const found = (name: string) => names.getByText(name, { exact: true });
      const listed = asked(() => names.allInnerTexts()).pipe(
        Effect.map(Array.map((text) => Array.headNonEmpty(String.split(text, "\n")))),
      );
      const choose = Effect.fnUntraced(function* (chip: string, choice: string) {
        yield* asked(() => shop.getByRole("button", { name: chip }).click());
        yield* asked(() => shop.getByRole("menuitemradio", { name: choice, exact: true }).click());
      });

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => shop.getByRole("link", { name: "Domains", exact: true }).click());
      yield* asked(() => shop.getByRole("link", { name: "Find a domain" }).click());
      yield* asked(() => shop.getByRole("textbox", { name: "A name, or a few words" }).fill("Tokyo Ramen Shop"));
      yield* asked(() => shop.getByRole("button", { name: "Search", exact: true }).click());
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

  it.effect("has a registrar that keeps the records of a domain", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const link = (name: string) => shop.getByRole("link", { name, exact: true });

      yield* asked(() => page.goto(`${url}/`));
      yield* asCustomer(page);
      yield* asked(() => link("Domains").click());
      yield* asked(() => link("toechter.de").click());
      yield* asked(() => link("DNS records").click());
      const back = { name: "Use the name servers of the registrar" };
      yield* asked(() => shop.getByRole("button", back).click());
      yield* asked(() => shop.getByRole("alertdialog").getByRole("button", back).click());
      yield* asked(() => shop.getByText("This domain uses other name servers").waitFor({ state: "detached" }));
      yield* asked(() => shop.getByRole("button", { name: "Add a record" }).click());
      yield* asked(() => shop.getByRole("combobox", { name: "Type" }).click());
      yield* asked(() => shop.getByRole("option", { name: "CNAME" }).click());
      yield* asked(() => shop.getByRole("textbox", { name: "Name", exact: true }).fill("www"));
      yield* asked(() => shop.getByRole("textbox", { name: "Real name" }).fill("host.example.org"));
      yield* asked(() => shop.getByRole("button", { name: "Save" }).click());
      yield* asked(() => shop.getByText("The records are saved.").waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );
});
