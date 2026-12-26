import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Layer, Option, Redacted, Schema, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import type { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import { staffCookie } from "#domain/api/Access";
import { CalendarDate } from "#domain/CalendarDate";
import type { SiteClosingInput } from "#domain/SiteClosings";
import { CountryCode, Slug } from "#domain/Text";
import { invoicePdf } from "#server/documents/Documents";
import * as Front from "#server/Front";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Look from "#server/http/Look";
import * as Others from "#server/http/Others";
import * as Pages from "#server/http/Pages";
import * as Robots from "#server/http/Robots";
import * as Websites from "#server/http/Websites";
import * as Invoices from "#server/Invoices";
import { inquiry, office, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as OwnWords from "#server/OwnWords";
import * as Sessions from "#server/Sessions";
import * as Settings from "#server/Settings";
import * as SiteClosings from "#server/SiteClosings";
import { Tallies } from "#server/Tallies";
import * as OwnWebsites from "#server/Websites";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Assets.none).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

/** An answer of the store, which is the same for everyone. */
const store = HttpRouter.add("GET", "/api/store/extensions", HttpServerResponse.text("{}"));

const answered = (path: string, headers: Readonly<Record<string, string>> = {}) =>
  Effect.gen(function* () {
    const answer = yield* HttpRouter.toHttpEffect(
      Layer.mergeAll(Pages.layer, Look.layer, Others.layer, Robots.layer, Websites.layer, store).pipe(
        Layer.provide(Websites.shared),
      ),
    );
    const request = new Request(`https://my.example.com${path}`, { headers: { "accept-language": "en", ...headers } });
    const response = HttpServerResponse.toWeb(
      yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
    );
    return { headers: response.headers, status: response.status, text: yield* Effect.promise(() => response.text()) };
  }).pipe(Effect.scoped);

const asked = (path: string, language = "en") =>
  Effect.map(answered(path, { "accept-language": language }), ({ text }) => text);

/** The cookie of an administrator who is signed in. */
const asStaff = (name: string) =>
  Effect.gen(function* () {
    const token = yield* operation(Sessions.begin({ _tag: "Admin", id: yield* addAdmin(name) }, ["password"]));
    return { cookie: `${staffCookie.key}=${Redacted.value(token)}` };
  });

/** Whom the browser may give an answer of the store to. */
const sharedWith = (origin: string) =>
  Effect.map(answered("/api/store/extensions", { origin }), ({ headers }) =>
    headers.get("access-control-allow-origin"),
  );

/** A closing that begins now and lasts until somebody opens the pages. */
const atOnce: SiteClosingInput = { startsAt: null, endsAt: null, announcedFor: 0, text: {}, url: null };

const close = (closing: Partial<SiteClosingInput>) => operation(SiteClosings.save({ ...atOnce, ...closing }));

const save = (id: string, text: string) => operation(OwnWords.save({ id, words: { en: text } }));
const found = (search: string) => inquiry(OwnWords.list({ languages: ["en"], search }));

layer(services)("What visitors find", (test) => {
  test.effect("is what the operator has written, in the language of whoever reads it", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        startHeadline: { en: "Hosting that stays up", de: "Hosting, das läuft" },
        startText: { en: "Since 2009" },
        startParts: [
          { part: "news", isShown: false },
          { part: "headline", isShown: true },
          { part: "panels", isShown: true },
        ],
        startPanels: [{ title: { en: "Moved for free" }, text: {}, url: "https://one.example/move" }],
      });
      assert.deepStrictEqual(yield* inquiry(Front.start("de")), {
        headline: { text: "Hosting, das läuft", language: "de" },
        text: { text: "Since 2009", language: "en" },
        parts: ["headline", "panels"],
        panels: [{ title: { text: "Moved for free", language: "en" }, text: null, url: "https://one.example/move" }],
      });
      const page = yield* asked("/", "de");
      assert.include(page, "Hosting, das läuft</h1>");
      assert.include(page, '<a href="https://one.example/move">Moved for free</a>');
      assert.notInclude(page, "/admin");
    }),
  );

  test.effect("names the operator once in the window, also where that is all that a page is called", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      assert.include(yield* asked("/"), "<title data-eui>One Hosting</title>");
      assert.include(yield* asked("/store"), "<title data-eui>Products · One Hosting</title>");
    }),
  );

  test.effect("has the menu, the foot and the texts of the operator around it", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        menu: [
          { _tag: "Link", label: { en: "Blog" }, url: "https://blog.example/" },
          { _tag: "Page", page: "Help" },
        ],
        footerLinks: [{ label: { en: "Legal notice" }, url: "https://one.example/legal" }],
        socialAccounts: [{ network: "mastodon", url: "https://social.example/@one" }],
        pageHeader: { en: "<b>Half price</b> at https://one.example/sale" },
        privacyUrl: "https://one.example/privacy",
      });
      const page = yield* asked("/help");
      assert.match(page, /href="https:\/\/blog.example\/".*href="\/help"/s);
      assert.notInclude(page, 'href="/status"');
      assert.include(page, 'href="https://one.example/legal"');
      assert.include(page, 'href="https://one.example/privacy"');
      assert.include(page, 'aria-label="Mastodon"');
      assert.include(page, "&lt;b&gt;Half price&lt;/b&gt;");
      assert.include(page, '<a href="https://one.example/sale"');
    }),
  );

  test.effect("leaves out what is switched off, which keeps what it says", () =>
    Effect.gen(function* () {
      const said = {
        startHeadline: { en: "Hosting that stays up" },
        menu: [{ _tag: "Link" as const, label: { en: "Blog" }, url: "https://blog.example/" }],
        footerLinks: [{ label: { en: "Legal notice" }, url: "https://one.example/legal" }],
        socialAccounts: [{ network: "mastodon" as const, url: "https://social.example/@one" }],
        pageHeader: { en: "Half price" },
        pageFooter: { en: "Since 2009" },
        termsUrl: "https://one.example/terms",
      };
      const marks = [
        "Hosting that stays up</h1>",
        "https://blog.example/",
        "https://one.example/legal",
        'aria-label="Mastodon"',
        "Half price",
        "Since 2009",
      ];
      yield* World.setRules(said);
      const whole = yield* asked("/");
      for (const mark of marks) assert.include(whole, mark);
      yield* World.setRules({
        ...said,
        startParts: [{ part: "headline", isShown: false }],
        frameParts: { header: false, menu: false, links: false, accounts: false, footer: false },
      });
      const bare = yield* asked("/");
      for (const mark of marks) assert.notInclude(bare, mark);
      // Whoever agrees to the terms has to find them.
      assert.include(bare, 'href="https://one.example/terms"');
    }),
  );

  test.effect("has an announcement until its last day is over", () =>
    Effect.gen(function* () {
      yield* World.setRules({ pageHeader: { en: "Half price" }, pageHeaderUntil: "2025-01-15" });
      const { settings } = yield* office;
      const shown = (day: string) => Front.frameOf(settings, "en", CalendarDate.make(day)).header?.text;
      assert.strictEqual(shown("2025-01-15"), "Half price");
      assert.isUndefined(shown("2025-01-16"));
    }),
  );

  test.effect("is counted for staff where others fill it", () =>
    Effect.gen(function* () {
      // The world has one extension with a price.
      assert.deepStrictEqual(yield* inquiry(Front.contents), { domains: 1, products: 0, news: 0 });
    }),
  );

  test.effect("has the style sheet of the operator, which staff never get", () =>
    Effect.gen(function* () {
      const sheet = "h1 { color: rebeccapurple }";
      yield* World.setRules({ ownStyles: sheet });
      assert.include(yield* asked("/"), "/look/own.css?v=");
      assert.include(yield* asked("/login"), "/look/own.css?v=");
      assert.notInclude(yield* asked("/admin/login"), "/look/own.css");
      assert.strictEqual(yield* asked("/look/own.css"), sheet);
    }),
  );

  test.effect("says what the operator says, if it has what the text of wsctl has", () =>
    Effect.gen(function* () {
      yield* World.setRules({});
      yield* save("pages.titles.ProductGroup", "Our offers");
      assert.include(yield* asked("/store"), "Our offers</h1>");
      assert.notInclude(yield* asked("/store", "de"), "Our offers");
      assert.deepStrictEqual((yield* found("our OFFERS")).texts, [
        {
          id: "pages.titles.ProductGroup",
          area: "start",
          words: [{ language: "en", usual: "Products", own: "Our offers", state: "own" }],
        },
      ]);

      const about = "pages.home.about";
      World.isWith(yield* Effect.flip(save(about, "Products")), { rule: "text_places_wrong", detail: "{{1}}" });
      World.isWith(yield* Effect.flip(save(about, "Products of {{1}} {{2}}")), {
        rule: "text_places_wrong",
        detail: "{{1}}",
      });
      yield* save(about, "Everything of {{1}}");
      assert.match(yield* asked("/"), /content="Everything of [^"{]+"/);

      yield* save("pages.titles.ProductGroup", "");
      assert.notInclude(yield* asked("/store"), "Our offers");
      assert.strictEqual((yield* Effect.flip(save("pages.titles.Nowhere", "Here")))._tag, "NotFound");
    }),
  );

  test.effect("are found by search engines with what the operator has written for them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      yield* World.addProduct({
        prices: { monthly: 500, annually: 5000 },
        values: { searchTexts: { title: { en: "Cheap hosting" }, description: { en: "Fast discs" } } },
      });
      const page = yield* asked("/store/hosting/plan-1?language=de&currency=USD");
      assert.include(page, "<title data-eui>Cheap hosting · One Hosting</title>");
      assert.include(page, 'content="Fast discs"');
      assert.include(page, '<link rel="canonical" href="https://my.example/store/hosting/plan-1?language=de">');
      assert.include(page, 'hreflang="x-default" href="https://my.example/store/hosting/plan-1">');
      assert.include(page, '"@type":"Product"');
      assert.include(page, '"highPrice":"50.00","lowPrice":"5.00"');

      const map = yield* answered("/sitemap.xml");
      assert.strictEqual(map.headers.get("content-type"), "application/xml; charset=utf-8");
      assert.include(map.text, "<loc>https://my.example/store/hosting/plan-1</loc>");
      assert.notInclude(map.text, "/checkout");
      const robots = yield* asked("/robots.txt");
      assert.include(robots, "Disallow: /admin");
      assert.include(robots, "Sitemap: https://my.example/sitemap.xml");

      yield* World.setRules({ indexed: false });
      assert.strictEqual((yield* answered("/sitemap.xml")).status, 404);
      assert.strictEqual((yield* answered("/store")).headers.get("x-robots-tag"), "noindex");
      assert.notInclude(yield* asked("/robots.txt"), "Sitemap");
    }),
  );

  test.effect("run what other makers have written, with nothing else from their hosts, and never for staff", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        statistics: { _tag: "Matomo", url: "https://stats.example/matomo", site: 3 },
        ownScript: {
          name: "Chat",
          code: "window.chat = 1;",
          hosts: ["*.chat.example"],
          asks: true,
          styles: true,
          identifies: true,
        },
      });
      const page = yield* answered("/store");
      const policy = page.headers.get("content-security-policy") ?? "";
      assert.include(policy, "script-src 'self' https://stats.example https://*.chat.example;");
      assert.include(policy, "style-src 'self' 'unsafe-inline' https://stats.example https://*.chat.example;");
      assert.include(page.text, "/look/statistics.js?v=");
      assert.include(page.text, "/look/own.js?v=");
      // Only the script of the operator learns who is signed in, and only if the operator says so.
      assert.include(page.text, '"identifies":true');
      assert.include(page.text, '"identifies":false');
      // Visitors read who gets what of them before they agree.
      assert.include(page.text, "stats.example");
      assert.include(page.text, "Paid orders, without a name");
      assert.include(page.text, "*.chat.example");
      assert.include(page.text, "Name and e-mail address");
      assert.include(yield* asked("/look/statistics.js"), '"url":"https://stats.example/matomo"');
      assert.strictEqual(yield* asked("/look/own.js"), "window.chat = 1;");
      // On the pages for customers too they could act as staff who are signed in, and read what an address lets into.
      const alone = yield* Effect.all([
        answered("/admin/login"),
        answered("/store", yield* asStaff("Ida")),
        answered("/password/secret"),
        answered("/login/with/forum?code=secret&state=secret"),
        answered("/tickets/123456?key=secret"),
      ]);
      for (const { headers, text } of alone) {
        assert.notInclude(headers.get("content-security-policy") ?? "", "example");
        assert.notInclude(text, "/look/own.js");
      }
    }),
  );

  test.effect("tell statistics of each paid order once, and not who ordered", () =>
    Effect.gen(function* () {
      yield* World.setRules({});
      const { id: customer } = yield* World.addCustomer();
      const product = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { slug: Slug.make("pro"), name: { en: "Pro" } },
      });
      const before = yield* World.order(customer, { products: [World.cartProduct(product)] });
      yield* World.pay(before.invoice, "before");
      yield* World.setRules({ statistics: { _tag: "Google", measurementId: "G-ABC123" } });
      const { invoice, order } = yield* World.order(customer, { products: [World.cartProduct(product)] });
      assert.deepStrictEqual(yield* World.onAccount(customer, Orders.tellPaid), []);
      yield* World.pay(invoice, "after");
      const told = yield* World.onAccount(customer, Orders.tellPaid);
      assert.deepStrictEqual(told, [
        {
          number: order.number,
          value: "10.00",
          currency: "USD",
          items: [{ id: "pro", name: "Pro", category: "hosting", price: "10.00" }],
        },
      ]);
      assert.deepStrictEqual(yield* World.onAccount(customer, Orders.tellPaid), []);
    }),
  );

  test.effect("give prices to the websites of the operator, and to no others", () =>
    Effect.gen(function* () {
      yield* World.setRules({ websites: ["https://www.one.example"] });
      assert.strictEqual(yield* sharedWith("https://www.one.example"), "https://www.one.example");
      assert.isNull(yield* sharedWith("https://other.example"));
      const script = yield* asked("/embed.js");
      assert.include(script, '"store":"https://my.example/api/store/"');
      assert.include(script, "textContent");
      assert.notInclude(script, "innerHTML");

      // Whoever asks from elsewhere is no website of the operator, and is not counted.
      yield* Tallies.use(({ write }) => write);
      const root = yield* addAdmin("Root");
      const wanted = [new URL("https://www.one.example"), new URL("https://two.example")];
      yield* operation(Settings.draft({ websites: wanted })).pipe(asAdmin(root));
      const websites = yield* inquiry(OwnWebsites.list);
      assert.deepStrictEqual(
        Array.map(websites, ({ hits, isAllowed, url }) => ({ hits, isAllowed, url })),
        [
          { hits: 1, isAllowed: true, url: "https://www.one.example/" },
          { hits: 0, isAllowed: false, url: "https://two.example/" },
        ],
      );
    }),
  );
});

/** The address of the company on an invoice at home, and in the preview beside the rules of the company. */
const writtenFor = Effect.fnUntraced(function* (address: Address, staff: Readonly<Record<string, string>>) {
  yield* World.setRules({ companyAddress: address });
  const { id } = yield* World.addCustomer("Ada", { address });
  const work = { kind: "manual" as const, description: "Work", amount: Amount.Amount.make(100), taxable: true };
  const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [work], due: World.begin }));
  const { content } = yield* inquiry(invoicePdf(invoice.id));
  const { sheets } = yield* Schema.decodeEffect(World.Printed)(new TextDecoder().decode(content));
  const { text } = yield* answered("/admin/settings/company", staff);
  const preview = Option.map(String.match(/<p class="written"[^>]*>([^<]*)<\/p>/u)(text), ([, lines = ""]) =>
    String.split("\n")(lines),
  );
  return { printed: sheets[0]?.seller.lines, preview: Option.getOrNull(preview) };
});

layer(services, { buildPerTest: true })("The pages for customers while they are closed", (test) => {
  test.effect("are closed to everyone but staff", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      yield* close({ text: { en: "New discs", de: "Neue Platten" } });
      const closed = yield* answered("/store", { "accept-language": "de" });
      assert.strictEqual(closed.status, 503);
      assert.strictEqual(closed.headers.get("retry-after"), "3600");
      assert.include(closed.text, "Neue Platten");
      assert.notInclude(closed.text, 'href="/store"');
      assert.strictEqual((yield* answered("/login")).status, 503);
      assert.strictEqual((yield* answered("/admin/login")).status, 200);

      const staff = yield* asStaff("Grace");
      const open = yield* answered("/store", staff);
      assert.strictEqual(open.status, 200);
      assert.include(open.text, "Closed for customers, open for staff");
      assert.include((yield* answered("/admin", staff)).text, "/admin/maintenance");

      yield* close({ url: new URL("https://status.example/") });
      const sent = yield* answered("/store");
      assert.strictEqual(sent.headers.get("location"), "https://status.example/");
      assert.strictEqual((yield* answered("/store", staff)).status, 200);
    }),
  );

  test.effect("say before that when they will be, and programs when they open again", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      const now = yield* DateTime.now;
      const startsAt = DateTime.add(now, { hours: 30 });
      const closing = { startsAt, endsAt: DateTime.add(startsAt, { hours: 2 }), text: { de: "Neue Platten" } };
      yield* operation(SiteClosings.save({ ...atOnce, ...closing, announcedFor: 24 }));
      const asGerman = { "accept-language": "de" };
      assert.notInclude((yield* answered("/store", asGerman)).text, "Neue Platten");

      yield* TestClock.adjust("7 hours");
      const before = yield* answered("/store", asGerman);
      assert.strictEqual(before.status, 200);
      assert.include(before.text, "Wartung: ");
      assert.include(before.text, "Neue Platten");

      yield* TestClock.adjust("23 hours");
      const closed = yield* answered("/store", asGerman);
      assert.strictEqual(closed.status, 503);
      assert.strictEqual(closed.headers.get("retry-after"), "7200");
    }),
  );
});

layer(services, { buildPerTest: true })("The address of the company", (test) => {
  test.effect("stands in the preview of its rules as it stands on invoices", () =>
    Effect.gen(function* () {
      const anywhere = { area: "", district: "", sortingCode: "" };
      const written = [
        [
          {
            ...anywhere,
            country: "JP",
            area: "13",
            locality: "千代田区",
            postcode: "100-0005",
            lines: ["丸の内1-1-1"],
          },
          ["〒100-0005", "東京都", "千代田区丸の内1-1-1"],
        ],
        [
          { ...anywhere, country: "US", area: "CA", locality: "Oakland", postcode: "94607", lines: ["1 Broadway"] },
          ["1 Broadway", "Oakland, CA 94607"],
        ],
        [
          { ...anywhere, country: "DE", locality: "Berlin", postcode: "10115", lines: ["Invalidenstraße 1"] },
          ["Invalidenstraße 1", "10115 Berlin"],
        ],
      ] as const;
      const staff = yield* asStaff("Grace");
      for (const [{ country, ...parts }, lines] of written) {
        const { preview, printed } = yield* writtenFor({ ...parts, country: CountryCode.make(country) }, staff);
        assert.deepStrictEqual({ preview, printed }, { preview: lines, printed: lines }, country);
      }
    }),
  );
});
