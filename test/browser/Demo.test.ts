/** The demo, as a host for files serves it: the server with its database runs in the browser. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";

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

// The demo is the whole of wsctl, built for a browser. Its build grows with wsctl, and on a busy machine it took more
// than three minutes.
layer(host, { timeout: "10 minutes", excludeTestServices: true })("The demo", (it) => {
  it.effect("sells, writes mails and lets time pass without a server", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const places = page.getByRole("tab");
      const shop = page.frameLocator("iframe[title=Customer]");
      const office = page.frameLocator("iframe[title=Staff]");

      yield* asked(() => page.goto(`${url}/`));
      // Chosen while the world opens, which is there as soon as it can be.
      yield* asked(() => page.getByRole("button", { name: /^Customer/u }).click());
      yield* asked(() => shop.getByRole("link", { name: /^INV-/u }).first().click());
      yield* asked(() => shop.getByRole("button", { name: "Pay by card" }).click());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByText("This invoice is paid.").waitFor());

      yield* asked(() => places.filter({ hasText: "Mails" }).click());
      // The contacts who want invoices get copies, each in their own language.
      yield* asked(() =>
        page
          .getByRole("button", { name: /^Payment received/u })
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { name: "Payment received" }).waitFor());
      const [file] = yield* asked(() =>
        Promise.all([
          page.waitForEvent("download"),
          page
            .getByRole("button", { name: /\.pdf$/u })
            .first()
            .click(),
        ]),
      );
      const fs = yield* FileSystem.FileSystem;
      const printed = yield* fs.readFileString(yield* asked(() => file.path()));
      assert.match(printed, /^%PDF-/u);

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

  it.effect("has a registrar that keeps the records of a domain", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const shop = page.frameLocator("iframe[title=Customer]");
      const link = (name: string) => shop.getByRole("link", { name, exact: true });

      yield* asked(() => page.goto(`${url}/`));
      yield* asked(() => page.getByRole("button", { name: /^Customer/u }).click());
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
