/** What customers do with what they have, and where a page leads that has nothing for them. */
import { NodeHttpClient } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Deferred, Effect, Layer, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import type { BrowserContextOptions, Locator, Page } from "playwright-core";

import { open, password, signIn as enter } from "#demo/Browser";
import { hanako, joao, lena } from "#demo/Sample";
import { Reinstallation } from "#domain/Machines";

import { edKey } from "../support/keys.ts";
import { Installation, path } from "./installation.ts";
import {
  asked,
  browsers,
  cutOff,
  entryIn,
  isInSight,
  listenTo,
  obstacles,
  opened,
  signIn,
  visitor,
  wide,
} from "./person.ts";
import { newcomer, Office, serverOf } from "./walk.ts";

const at = (page: string) => `${path}${page}`;
const phone = { width: 390, height: 844 };

/** The buttons of a page that stand out, without those of a form in front of it. */
const outstanding = "main .button-main:visible";

/** Somebody at the first page, signed in if they are named. */
const arriving = Effect.fn("arriving")(function* (email: string | null, options: BrowserContextOptions = {}) {
  const { url } = yield* Installation;
  // The panel has a certificate that it signed itself.
  const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", ignoreHTTPSErrors: true, ...options });
  if (email !== null) yield* signIn(context, url, "customer", email);
  const page = yield* opened(context);
  return { page, problems: listenTo(page) };
});

const go = (page: Page, address: string) => asked(() => page.goto(at(address)));
const press = (page: Page, name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
const follow = (page: Page, name: string) => asked(() => page.getByRole("link", { name, exact: true }).click());
const pathOf = (page: Page) => String.slice(path.length)(new URL(page.url()).pathname);

/** Whether a page is right on a phone and on a wide screen. A form in front of it has a main button of its own. */
const looksRightOn = (page: Page, problems: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const most = (yield* asked(() => page.locator("dialog[open]").count())) + 1;
    for (const viewport of [phone, wide]) {
      yield* asked(() => page.setViewportSize(viewport));
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], [], page.url());
      assert.isAtMost(yield* asked(() => page.locator(outstanding).count()), most, page.url());
    }
  });

/** Where links lead. */
const leadsOf = (links: Locator) =>
  asked(() =>
    // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
    links.evaluateAll((all) => all.map((link) => link.getAttribute("href") ?? "")),
  );

/** The sample, whose customers read English here, as this file does. */
const reading = Layer.effectDiscard(
  Effect.gen(function* () {
    const { url } = yield* Installation;
    yield* Effect.forEach(
      [
        { email: lena, name: "Lena Schmidt" },
        { email: joao, name: "João Souza" },
      ],
      Effect.fnUntraced(function* ({ email, name }) {
        const client = yield* open(url);
        yield* enter(client, "customer", email);
        yield* client.customer.self.edit({ payload: { name, language: "en" } });
      }),
    );
  }),
);

const services = Layer.merge(reading, Office.layer).pipe(
  Layer.provideMerge(Installation.layer),
  Layer.provideMerge(Layer.merge(NodeHttpClient.layerNodeHttp, Digest.layerWebCrypto)),
);

layer(services, { timeout: "2 minutes", excludeTestServices: true })("Customers", (it) => {
  it.effect("get into the panel of a service from the top of its page, on a wide screen and on a phone", () =>
    Effect.gen(function* () {
      for (const viewport of [wide, phone]) {
        const { page, problems } = yield* arriving(lena, { viewport });
        yield* go(page, "/sites");
        yield* asked(() => page.getByRole("link", { name: "toechter.example", exact: true }).click());
        const entrance = page.getByRole("button", { name: "Control panel" });
        yield* asked(() => entrance.waitFor());
        assert.isTrue(yield* isInSight(page, entrance));
        assert.deepStrictEqual(yield* asked(() => page.locator(outstanding).allInnerTexts()), ["Control panel"]);
        assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);
        yield* asked(() => entrance.click());
        yield* asked(() => page.waitForURL("https://127.0.0.1:*/cpsess/**"));
      }
    }).pipe(Effect.scoped),
  );

  it.effect("let somebody else into the panel of a website for a while, who needs no account", () =>
    Effect.gen(function* () {
      const nora = "nora@example.net";
      const { passOf, url } = yield* Installation;
      const { page, problems } = yield* arriving(lena);
      const main = page.locator("main");
      yield* go(page, "/sites/toechter.example/access");
      const given = main.locator("section", { has: page.getByRole("heading", { name: "Temporary access" }) });
      yield* asked(() => given.getByRole("textbox", { name: /^E-mail address/u }).fill(nora));
      yield* asked(() => given.getByRole("combobox", { name: "Duration" }).selectOption({ label: "3 days" }));
      yield* press(page, "Send link");
      yield* asked(() => page.getByText("Link sent", { exact: true }).waitFor());
      // The address is blank again, which is nothing that anybody has done wrong.
      yield* asked(() => given.locator("input:user-invalid").waitFor({ state: "detached" }));
      const row = given.getByRole("row", { name: nora });
      yield* asked(() => row.getByText("Valid").waitFor());
      yield* asked(() => page.locator(".toasts .toast").first().waitFor({ state: "detached" }));
      yield* looksRightOn(page, problems);

      const link = yield* passOf(nora);
      const { page: guest, problems: theirs } = yield* arriving(null);
      yield* asked(() => guest.goto(link));
      yield* asked(() => guest.getByText("Lena Schmidt").waitFor());
      yield* looksRightOn(guest, theirs);
      yield* press(guest, "Control panel");
      yield* asked(() => guest.waitForURL("https://127.0.0.1:*/cpsess/**"));

      yield* go(page, "/sites/toechter.example/access");
      yield* asked(() => row.getByRole("cell", { name: "1", exact: true }).waitFor());
      yield* asked(() => row.getByRole("button", { name: /^End access/u }).click());
      yield* asked(() => row.getByText("Ended").waitFor());
      yield* asked(() => guest.goto(new URL(link, url).href));
      yield* asked(() => guest.getByText("Link expired or already used").waitFor());
      assert.deepStrictEqual([...problems, ...theirs], []);
    }).pipe(Effect.scoped),
  );

  it.effect("see on their first page what they have, what they owe, what they asked and what is paid for next", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      const main = page.locator("main");
      for (const viewport of [wide, phone]) {
        yield* asked(() => page.setViewportSize(viewport));
        yield* go(page, "/");
        yield* asked(() => page.locator("body:not(:has(.loading)) main h2").first().waitFor());
        const parts = yield* asked(() => main.getByRole("heading", { level: 2 }).allInnerTexts());
        assert.deepStrictEqual(Array.take(parts, 4), [
          "Websites and services",
          "Unpaid invoices",
          "Tickets",
          "Renewals",
        ]);
        yield* asked(() => main.getByRole("link", { name: "toechter.example" }).first().waitFor());
        yield* asked(() => main.getByRole("button", { name: "Control panel" }).waitFor());
        assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);
      }
    }).pipe(Effect.scoped),
  );

  it.effect("make a mailbox and a forward, delete one of them, and say what becomes of mail to unknown addresses", () =>
    Effect.gen(function* () {
      const { forwardTo } = yield* Installation;
      const { page, problems } = yield* arriving(lena);
      const inFront = page.locator("dialog[open]");
      const main = page.locator("main");
      const looksRight = looksRightOn(page, problems);
      yield* go(page, "/sites/toechter.example/mail");
      yield* asked(() => main.getByRole("heading", { name: "Mail programs" }).waitFor());
      yield* looksRight;

      const typed = (name: string | RegExp) => inFront.getByRole("textbox", { name });
      const edits = (address: string) => main.getByRole("link", { name: `Edit: ${address}` });
      yield* follow(page, "New");
      yield* asked(() => typed(/^Address/u).fill("orders"));
      yield* asked(() => typed(/^Password/u).fill(password));
      yield* looksRight;
      yield* asked(() => inFront.getByRole("button", { name: "Create mailbox" }).click());
      yield* asked(() => main.getByRole("cell", { name: "orders@toechter.example" }).waitFor());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* looksRight;

      yield* follow(page, "New");
      yield* asked(() => inFront.getByRole("link", { name: "Forward" }).click());
      yield* asked(() => typed(/^Address/u).fill("team"));
      yield* asked(() => typed(/^Targets/u).fill("lena@example.com\nkim@example.com"));
      // Kim is nobody of the account, and is asked before anything comes.
      yield* asked(() => inFront.getByRole("listitem").getByText("kim@example.com").waitFor());
      assert.strictEqual(yield* asked(() => inFront.getByRole("listitem").count()), 1);
      yield* looksRight;
      yield* asked(() => inFront.getByRole("button", { name: "Add" }).click());
      yield* asked(() => edits("team@toechter.example").waitFor());
      yield* asked(() => main.getByRole("cell", { name: /lena@example\.com\s*kim@example\.com/u }).waitFor());
      yield* asked(() => main.getByText("Waits for consent until").waitFor());
      const { page: guest, problems: theirs } = yield* arriving(null);
      const link = yield* forwardTo("kim@example.com");
      yield* asked(() => guest.goto(link));
      yield* asked(() => guest.getByText("team@toechter.example").waitFor());
      yield* looksRightOn(guest, theirs);
      yield* press(guest, "Agree");
      yield* asked(() => guest.getByText("Agreed; the mail comes from now on").waitFor());
      assert.deepStrictEqual(theirs, []);
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => edits("orders@toechter.example").click());
      yield* asked(() => inFront.getByRole("button", { name: "Delete" }).click());
      yield* asked(() =>
        page
          .getByRole("alertdialog", { name: "Delete orders@toechter.example" })
          .getByRole("button", { name: "Delete" })
          .click(),
      );
      yield* asked(() => edits("orders@toechter.example").waitFor({ state: "detached" }));
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() =>
        main.getByRole("combobox", { name: "Mail to them" }).selectOption({ label: "Put into a mailbox" }),
      );
      yield* asked(() => main.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Unknown addresses saved", { exact: true }).waitFor());
      yield* asked(() => page.locator(".toasts .toast").first().waitFor({ state: "detached" }));
      yield* looksRight;
    }).pipe(Effect.scoped),
  );

  it.effect("go back to a backup of a website, whose files and mail the panel always brings back", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      const inFront = page.locator("dialog[open]");
      const main = page.locator("main");
      const looksRight = looksRightOn(page, problems);
      yield* go(page, "/sites/toechter.example/backups");
      const each = main.getByRole("link", { name: /^Restore: /u });
      yield* asked(() => each.first().waitFor());
      assert.strictEqual(yield* asked(() => each.count()), 5);
      yield* looksRight;
      yield* asked(() => each.first().click());
      yield* asked(() => inFront.getByText("Restored in any case: Files and Mail").waitFor());
      // Whoever restores after a break-in learns before that the passwords of that day come back, and what to do then.
      const passwords = inFront.getByRole("status");
      yield* asked(() => passwords.getByText(/ valid again: Control panel, FTP and Mailboxes$/u).waitFor());
      yield* asked(() => passwords.getByText(/^After a break-in, new passwords needed/u).waitFor());
      yield* asked(() => inFront.getByRole("checkbox", { name: "Databases" }).check());
      yield* asked(() => passwords.getByText(/ valid again: Control panel, FTP, Databases and Mailboxes$/u).waitFor());
      yield* looksRight;
      yield* asked(() => inFront.getByRole("button", { name: "Restore" }).click());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => main.getByText(/^Being restored from the backup of /u).waitFor());
      // Nothing else begins meanwhile.
      yield* asked(() => each.first().waitFor({ state: "detached" }));
      yield* asked(() => page.locator(".toasts .toast").first().waitFor({ state: "detached" }));
      yield* looksRight;
    }).pipe(Effect.scoped),
  );

  it.effect("read what is used, choose another plan, and cancel a website and keep it after all", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      const inFront = page.locator("dialog[open]");
      const main = page.locator("main");
      const looksRight = looksRightOn(page, problems);
      yield* go(page, "/sites/toechter.example");
      yield* asked(() => main.getByRole("row", { name: /^Hosting/u }).waitFor());
      yield* looksRight;

      yield* follow(page, "Usage");
      yield* press(page, "Refresh");
      yield* asked(() => page.getByText("Usage updated", { exact: true }).waitFor());
      yield* asked(() => main.getByRole("row", { name: /^Disk space/u }).waitFor());
      // It lies over the end of a short page for a moment.
      yield* asked(() => page.locator(".toasts .toast").first().waitFor({ state: "detached" }));
      yield* looksRight;
      yield* follow(page, "Set limit");
      yield* asked(() => inFront.getByRole("textbox", { name: /^Limit per month/u }).fill("5"));
      yield* asked(() => inFront.locator("label", { hasText: "Suspend at the limit" }).click());
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => main.getByText("€5.00, then suspended").waitFor());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* looksRight;
      yield* follow(page, "Access");
      yield* asked(() => main.getByRole("heading", { name: "Sign-in details" }).waitFor());
      yield* looksRight;

      yield* follow(page, "Plan");
      yield* asked(() => main.locator("label", { hasText: "Business" }).click());
      const pay = main.getByRole("button", { name: /^Pay /u });
      yield* asked(() => pay.waitFor());
      yield* looksRight;
      yield* asked(() => pay.click());
      yield* asked(() => page.waitForURL("**/invoices/*"));
      yield* follow(page, "Calculation");
      // Lena's invoices are written in German, whatever language she reads the page in.
      yield* asked(() => main.getByRole("row", { name: /^Starter, ungenutzte Tage/u }).waitFor());
      yield* looksRight;

      yield* go(page, "/sites/toechter.example");
      yield* press(page, "More actions");
      yield* asked(() => entryIn(page, "Cancel service").click());
      const end = main.getByRole("button", { name: "Cancel service" });
      yield* asked(() => end.waitFor());
      yield* looksRight;
      yield* asked(() => end.click());
      const keep = main.getByRole("button", { name: "Withdraw cancellation" });
      yield* asked(() => keep.waitFor());
      yield* looksRight;
      yield* asked(() => keep.click());
      yield* asked(() => main.getByRole("button", { name: "Control panel" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have their statement sent by itself, and read on which day the next one comes", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      const next = page.getByText(/^Next statement by e-mail on /u);
      const choose = Effect.fnUntraced(function* (rhythm: string) {
        yield* follow(page, "Regular sending");
        const chosen = page.locator("dialog").getByLabel("Statement");
        yield* asked(() => chosen.waitFor());
        yield* looksRightOn(page, problems);
        yield* asked(() => chosen.selectOption({ label: rhythm }));
        yield* press(page, "Save");
        yield* asked(() => chosen.waitFor({ state: "hidden" }));
      });
      yield* go(page, "/statement");
      yield* choose("Every 3 months");
      yield* asked(() => next.waitFor());
      yield* looksRightOn(page, problems);
      yield* choose("Not sent");
      yield* asked(() => next.waitFor({ state: "detached" }));
    }).pipe(Effect.scoped),
  );

  it.effect("switch whether something renews itself, take that back once, and renew it before it is due", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena, { viewport: phone });
      yield* go(page, "/renewals");
      const renewing = page.getByRole("switch", { name: "Auto-renewal: schmidt-und-toechter.org" });
      const undo = page.getByRole("button", { name: "Undo" });
      const isOn = () => asked(() => renewing.isChecked());
      yield* asked(() => renewing.waitFor());
      assert.isTrue(yield* isOn());
      yield* asked(() => renewing.click());
      yield* asked(() => undo.click());
      yield* asked(() => page.getByText("Undone", { exact: true }).waitFor());
      assert.isTrue(yield* isOn());
      // It goes long before it would go by itself.
      yield* asked(() => undo.waitFor({ state: "detached", timeout: 3000 }));

      yield* asked(() => page.reload());
      yield* asked(() => renewing.waitFor());
      assert.isTrue(yield* isOn(), "the server has it too");
      const inFront = page.getByRole("dialog");
      yield* asked(() => page.getByRole("link", { name: "Renew: toechter.example" }).click());
      yield* asked(() => inFront.getByRole("button", { name: /^Pay /u }).waitFor());
      assert.strictEqual(yield* asked(() => inFront.getByRole("radio").count()), 1, "its add-on goes with it");
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);
      yield* asked(() => inFront.getByRole("button", { name: /^Pay /u }).click());
      yield* asked(() => page.waitForURL("**/invoices/*"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("read which name servers a domain has, and enter those of the host with one press", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      yield* go(page, "/domains");
      yield* follow(page, "schmidt-und-toechter.org");
      yield* follow(page, "DNS records");
      const main = page.locator("main");
      yield* asked(() => main.getByText("Unknown", { exact: true }).first().waitFor());
      assert.strictEqual(yield* asked(() => main.locator("form:visible").count()), 0);
      yield* follow(page, "Change: Name servers");
      yield* asked(() => main.locator("label", { hasText: "Aoi Hosting" }).click());
      yield* press(page, "Save");
      yield* asked(() => main.getByText("ns1.example.net, ns2.example.net").waitFor());
      assert.strictEqual(yield* asked(() => main.getByText("Unknown", { exact: true }).count()), 0);
      // What is told in passing lies over the end of the page for a while.
      yield* asked(() => page.locator(".toasts .toast").first().waitFor({ state: "detached" }));
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "work on several products at once: they stop what renews itself, and pay for some together, one for longer",
    () =>
      Effect.gen(function* () {
        const { page, problems } = yield* arriving(lena, { viewport: phone });
        const inFront = page.getByRole("dialog");
        const box = (name: string) => page.getByRole("checkbox", { name: `Select ${name}` });
        yield* go(page, "/products");
        const automatic = page
          .locator("main .list tr", { hasText: "schmidt-und-toechter.org" })
          .locator("[data-name=Auto]");
        yield* asked(() => automatic.waitFor());
        assert.strictEqual(yield* asked(() => automatic.innerText()), "On");
        yield* asked(() => box("schmidt-und-toechter.org").click());
        yield* press(page, "Turn off auto-renewal");
        yield* asked(() =>
          page.getByRole("alertdialog").getByRole("button", { name: "Turn off auto-renewal" }).click(),
        );
        yield* asked(() => automatic.getByText("Off", { exact: true }).waitFor());
        assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);

        yield* asked(() => box("schmidt-und-toechter.org").click());
        yield* asked(() => box("toechter.example").first().click());
        yield* follow(page, "Renew");
        const pay = inFront.getByRole("button", { name: /^Pay /u });
        yield* asked(() => pay.waitFor());
        const before = yield* asked(() => pay.innerText());
        yield* asked(() =>
          inFront.getByRole("combobox", { name: "Term: schmidt-und-toechter.org" }).selectOption({ label: "2 years" }),
        );
        yield* asked(() => inFront.getByRole("button", { name: before }).waitFor({ state: "detached" }));
        assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);
        yield* asked(() => pay.click());
        yield* asked(() => page.waitForURL("**/invoices/*"));
        assert.deepStrictEqual(problems, []);
      }).pipe(Effect.scoped),
  );

  it.effect("who have nothing yet find on each list how to get something", () =>
    Effect.gen(function* () {
      const { signUp } = yield* Installation;
      const email = "kim@example.com";
      yield* signUp({
        name: "Kim",
        company: "",
        email,
        phone: null,
        taxId: "",
        language: "en",
        currency: "EUR",
        timeZone: null,
        marketing: "none",
        answers: {},
        address: {
          country: "DE",
          area: "",
          locality: "Berlin",
          district: "",
          postcode: "10115",
          sortingCode: "",
          lines: ["Invalidenstraße 1"],
        },
      });
      const { page, problems } = yield* arriving(email);
      yield* go(page, "/");
      yield* asked(() => page.locator("body:not(:has(.loading)) main .empty").first().waitFor());
      const parts = yield* asked(() => page.locator("main .empty").count());
      assert.strictEqual(parts, 4, "every part of the first page keeps its place");
      assert.strictEqual(yield* asked(() => page.locator(outstanding).count()), 1);
      const leads = Effect.forEach(["/services", "/domains", "/tickets"], (address) =>
        Effect.gen(function* () {
          yield* go(page, address);
          yield* asked(() => page.locator("body:not(:has(.loading)) main .empty").waitFor());
          const ways = yield* leadsOf(page.locator("main .empty a"));
          return [address, ...Array.map(ways, String.replace(path, ""))];
        }),
      );
      assert.deepStrictEqual(yield* leads, [
        ["/services", "/store"],
        ["/domains", "/domain-search"],
        ["/tickets", "/tickets/new"],
      ]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("see what their server does, how they get into it, and what can be done to it now", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      // Nobody here has a panel of machines, so what one would tell is put into the answer.
      const running = {
        readAt: "2026-03-01T12:00:00.000Z",
        isRunning: true,
        cores: 2,
        load: 0.034,
        memoryMegabytes: 1434,
        memoryLimit: 4096,
        diskMegabytes: 38_912,
        diskLimit: 40_960,
        addresses: [
          { address: "203.0.113.24", reverse: "vps1.toechter.example" },
          { address: "2001:db8:24::/64", reverse: null },
        ],
      };
      const off = { ...running, isRunning: false, load: null, memoryMegabytes: null, diskMegabytes: null };
      const address = yield* serverOf();
      const main = page.locator("main");
      const shown = Effect.fnUntraced(function* (machine: typeof off | typeof running) {
        yield* asked(() => page.route("**/api/services/*/machine", (route) => route.fulfill({ json: machine })));
        yield* asked(() => page.goto(address));
        yield* asked(() => main.getByText("ssh root@203.0.113.24").waitFor());
      });

      yield* shown(running);
      const bars = main.locator("progress");
      assert.strictEqual(yield* asked(() => bars.count()), 3, "the processors, the memory and the disk");
      yield* asked(() => main.getByText("2001:db8:24::/64").waitFor());
      yield* asked(() => page.getByRole("button", { name: "Restart", exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => page.getByRole("button", { name: "Start", exact: true }).count()), 0);
      yield* looksRightOn(page, problems);

      yield* shown(off);
      yield* asked(() => main.getByText("Off", { exact: true }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Start", exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => page.getByRole("button", { name: "Restart", exact: true }).count()), 0);
      assert.strictEqual(yield* asked(() => bars.count()), 0);
      yield* looksRightOn(page, problems);
    }).pipe(Effect.scoped),
  );

  it.effect("make their server anew only once they have typed its name, with another system and another key", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(lena);
      yield* asked(() => page.route("**/api/services/*/machine", (route) => route.fulfill({ json: null })));
      const address = yield* serverOf();
      yield* asked(() => page.goto(address));
      yield* asked(() => page.locator("main").getByRole("link", { name: "Reinstall", exact: true }).first().click());
      const inFront = page.locator("dialog[open]");
      const send = inFront.getByRole("button", { name: "Reinstall", exact: true });
      yield* asked(() => inFront.getByRole("combobox", { name: "Operating system" }).selectOption("Ubuntu 24.04"));
      yield* asked(() => inFront.getByRole("combobox", { name: "SSH key" }).selectOption("Another key"));
      yield* asked(() => inFront.getByRole("textbox", { name: "Public key" }).fill(edKey));
      assert.isTrue(yield* asked(() => send.isDisabled()), "nobody has said that they mean it");
      yield* asked(() => inFront.getByRole("textbox", { name: "Host name to confirm" }).fill("vps1.toechter.example"));
      yield* looksRightOn(page, problems);

      // The panel does not answer here, and whoever asks is told so. After that it is played to have done it.
      yield* asked(() => send.click());
      yield* asked(() => inFront.getByRole("alert").waitFor());
      const sent = yield* Deferred.make<unknown>();
      yield* asked(() =>
        page.route("**/api/services/*/reinstallation", (route) => {
          // The page may ask there at the same time what can be chosen.
          if (route.request().method() !== "POST") return route.fallback();
          Deferred.doneUnsafe(sent, Effect.succeed(route.request().postDataJSON()));
          return route.fulfill({ status: 204 });
        }),
      );
      yield* asked(() => send.click());
      const { sshKey, system } = yield* Schema.decodeUnknownEffect(Reinstallation)(yield* Deferred.await(sent));
      assert.strictEqual(sshKey, edKey);
      assert.isNotNull(system);
      yield* asked(() => inFront.waitFor({ state: "detached" }));
    }).pipe(Effect.scoped),
  );

  it.effect("are led on from a page that is missing, and are not told what others have", () =>
    Effect.gen(function* () {
      const { page: own } = yield* arriving(lena);
      yield* go(own, "/services");
      yield* asked(() => own.getByRole("link", { name: "vps1.toechter.example", exact: true }).click());
      yield* asked(() => own.waitForURL("**/services/*"));
      const theirs = pathOf(own);

      const { page } = yield* arriving(hanako);
      const seen = Effect.fnUntraced(function* (address: string) {
        yield* go(page, address);
        const main = page.locator("main");
        yield* asked(() => main.getByRole("heading", { level: 1 }).waitFor());
        const ways = yield* leadsOf(main.locator("a"));
        assert.isAtLeast(ways.length, 2, address);
        // Each says which address was asked for, and nothing else that tells them apart.
        return { text: String.replace(at(address), "")(yield* asked(() => main.innerText())), ways };
      });
      const nobodys = yield* seen(`${String.slice(0, -4)(theirs)}0000`);
      assert.deepStrictEqual(yield* seen(theirs), nobodys);
      assert.deepStrictEqual(yield* seen("/sites/toechter.example"), yield* seen("/sites/nobodys.example"));

      yield* go(page, "/moving-my-website");
      const search = page.locator("main").getByRole("searchbox");
      assert.strictEqual(yield* asked(() => search.inputValue()), "moving my website");
    }).pipe(Effect.scoped),
  );

  it.effect("who are not signed in are offered to sign in where a page of an account may be meant", () =>
    Effect.gen(function* () {
      const { page } = yield* arriving(null);
      yield* go(page, "/account/nothing-here");
      const ways = yield* leadsOf(page.locator("main a"));
      assert.isAtLeast(ways.length, 2);
      assert.isTrue(Array.some(ways, (way) => String.startsWith(at("/login"))(way)));
    }).pipe(Effect.scoped),
  );

  it.effect("read that they pay each invoice by itself where no way to pay keeps payment methods", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(joao);
      yield* go(page, "/account/payment-methods");
      yield* asked(() => page.locator("main .empty a").waitFor());
      assert.strictEqual(yield* asked(() => page.locator("main .empty a").getAttribute("href")), at("/invoices"));
      assert.strictEqual(yield* asked(() => page.getByRole("link", { name: "Payment methods" }).count()), 0);
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("say something about an order that waits for its payment, and cancel it with its invoice", () =>
    Effect.gen(function* () {
      const { page, problems } = yield* arriving(joao);
      yield* go(page, "/orders?part=open");
      yield* asked(() => page.locator("body:not(:has(.loading)) main tbody a").first().click());
      yield* follow(page, "Edit");
      const inFront = page.getByRole("dialog");
      yield* asked(() => inFront.getByRole("textbox", { name: "Notes" }).fill("Not before Monday."));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => inFront.waitFor({ state: "hidden" }));
      yield* asked(() => page.locator("main").getByText("Not before Monday.").waitFor());
      yield* asked(() => page.locator(".log").getByText("Changed the notes").waitFor());

      yield* press(page, "Cancel order");
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Cancel order" }).click());
      yield* asked(() => page.locator("main .status").getByText("Cancelled").first().waitFor());
      // Without the message that says so, which lies above the page for a moment.
      yield* asked(() => page.reload());
      yield* asked(() => page.locator("body:not(:has(.loading)) .log").waitFor());
      assert.strictEqual(yield* asked(() => page.getByRole("button", { name: "Cancel order" }).count()), 0);
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], []);
    }).pipe(Effect.scoped),
  );

  it.effect("hand a domain over to somebody else, who reads before what it costs them", () =>
    Effect.gen(function* () {
      const domain = "schmidt-und-toechter.org";
      const heir = yield* newcomer("Noor");
      const { page, problems } = yield* arriving(lena);
      yield* go(page, `/domains/${domain}/transfer`);
      yield* asked(() => page.getByRole("textbox", { name: "E-mail address of the customer" }).fill(heir));
      yield* press(page, "Hand over");
      yield* asked(() => page.getByRole("button", { name: "Withdraw offer" }).waitFor());
      yield* asked(() => page.locator("main").getByText(heir, { exact: true }).waitFor());
      yield* looksRightOn(page, problems);

      const { page: other, problems: others } = yield* arriving(heir);
      yield* go(other, "/domains");
      yield* follow(other, domain);
      const inFront = other.getByRole("dialog");
      yield* asked(() => inFront.getByText("Lena Schmidt", { exact: true }).waitFor());
      yield* asked(() => inFront.getByText("Billed from").waitFor());
      yield* looksRightOn(other, others);
      yield* press(other, "Take over");
      yield* asked(() => other.waitForURL(`**/domains/${domain}`));
      yield* asked(() => other.locator("main h1").getByText(domain).waitFor());

      yield* go(page, "/domains");
      yield* asked(() => page.locator("main .list").getByText("toechter.de").first().waitFor());
      assert.strictEqual(yield* asked(() => page.locator("main .list").getByText(domain).count()), 0);
      assert.deepStrictEqual([...problems, ...others], []);
    }).pipe(Effect.scoped),
  );
});
