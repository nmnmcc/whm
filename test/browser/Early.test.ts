/**
 * What somebody does in a page before its scripts have started, as on a slow line. The scripts are held back here until
 * they are let through, so that it does not depend on how fast a machine is.
 */
import { assert, layer } from "@effect/vitest";
import { Array, Boolean, Effect, Layer, Record, Schedule, String } from "effect";
import { Digest } from "effect/crypto";
import type { BrowserContext, BrowserContextOptions, Page } from "playwright-core";

import { password } from "#demo/Browser";
import { lena, staffEmail } from "#demo/Sample";

import { Installation, path } from "./installation.ts";
import { asked, browsers, obstacles, opened, visitor } from "./person.ts";

/** All scripts but the one that stands in for them. */
const scripts = /\/assets\/(?!Early-)[^/]*\.js$/;

/** Somebody who opens a page on a slow line, and all that their browser then asks for by itself. */
const openingIn = Effect.fnUntraced(function* (context: BrowserContext, address: string) {
  const { promise: arrived, resolve: release } = Promise.withResolvers<void>();
  yield* asked(() => context.route(scripts, (route) => arrived.then(() => route.continue())));
  const page = yield* opened(context);
  const visits = Array.empty<string>();
  page.on("request", (request) => {
    if (request.isNavigationRequest()) visits.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  yield* asked(() => page.goto(address, { waitUntil: "commit" }));
  return { page, visits, release };
});

const coming = Effect.fnUntraced(function* (options: BrowserContextOptions = {}) {
  const { url } = yield* Installation;
  return yield* visitor(yield* browsers, { baseURL: url, locale: "en", timezoneId: "Asia/Tokyo", ...options });
});
const opening = Effect.fnUntraced(function* (address: string, options: BrowserContextOptions = {}) {
  return yield* openingIn(yield* coming(options), `${path}${address}`);
});

const fill = (page: Page, values: Readonly<Record<string, string>>) =>
  Effect.forEach(Record.toEntries(values), ([name, value]) =>
    asked(() => page.locator(`main [name="${name}"]`).fill(value)),
  );
const holds = (page: Page, names: ReadonlyArray<string>) =>
  Effect.forEach(names, (name) => asked(() => page.locator(`main [name="${name}"]`).inputValue()));

/** Waits until the browser has put away what somebody has written and not sent. */
const isKept = (page: Page, text: string) =>
  asked(() => page.evaluate(() => localStorage.getItem("wsctl-unsent") ?? "")).pipe(
    Effect.repeat({ until: String.includes(text), schedule: Schedule.spaced("50 millis") }),
  );

/** Signs in on a line that is fast. */
const signedIn = Effect.fnUntraced(function* (context: BrowserContext, address: string, email: string) {
  const page = yield* opened(context);
  yield* asked(() => page.goto(`${path}${address}`));
  yield* fill(page, { email, password });
  yield* asked(() => page.locator("main form button[type=submit]").click());
  yield* asked(() => page.waitForURL((url) => !String.endsWith("/login")(url.pathname)));
  return page;
});

const notice = "What you pressed will be done as soon as it is ready.";
const stuck = "The buttons and forms on this page do not work";

/** The page is taken over once what it tells before that is gone. */
const ready = (page: Page) => asked(() => page.locator("#early").waitFor({ state: "detached" }));

layer(Layer.provide(Installation.layer, Digest.layerWebCrypto), {
  timeout: "2 minutes",
  excludeTestServices: true,
})("A page whose scripts are still to come", (it) => {
  it.effect.each([
    { address: "/login", email: lena, home: "/" },
    { address: "/admin/login", email: staffEmail, home: "/admin" },
  ])("signs in at $address with what was sent, and says until then that it will", ({ address, email, home }) =>
    Effect.gen(function* () {
      const { page, release, visits } = yield* opening(address);
      yield* fill(page, { email, password });
      yield* asked(() => page.locator("main form button[type=submit]").click());
      yield* asked(() => page.getByRole("status").getByText(notice).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* holds(page, ["email", "password"]), [email, password]);
      release();
      yield* asked(() => page.waitForURL(`**${path}${home}`));
      // Whoever has signed in gets a page of their own. Nothing was sent by the browser itself.
      assert.deepStrictEqual(visits, [`GET ${path}${address}`, `GET ${path}${home}`]);
    }).pipe(Effect.scoped),
  );

  it.effect("sends nothing while somebody goes on filling it in", () =>
    Effect.gen(function* () {
      const { page, release, visits } = yield* opening("/login");
      yield* fill(page, { email: lena });
      yield* asked(() => page.locator("main form button[type=submit]").click());
      yield* fill(page, { password });
      yield* asked(() => page.getByText(notice).waitFor({ state: "hidden" }));
      release();
      yield* ready(page);
      assert.deepStrictEqual(yield* holds(page, ["email", "password"]), [lena, password]);
      assert.strictEqual(yield* asked(() => page.locator("main [aria-invalid=true]").count()), 0);
      assert.deepStrictEqual(visits, [`GET ${path}/login`]);
    }).pipe(Effect.scoped),
  );

  it.effect("keeps all that was filled in, chosen and unfolded", () =>
    Effect.gen(function* () {
      const { page, release } = yield* opening("/register");
      const values = {
        name: "Ada Lovelace",
        email: "ada.lovelace@example.com",
        password: "a long way to Leeds",
        company: "Analytical Engines",
      };
      yield* fill(page, values);
      // No label lies over what is filled in.
      const lifted = page.locator("main .md-text-field[data-filled]");
      assert.strictEqual(yield* asked(() => lifted.count()), Record.size(values));
      const box = page.locator("main form [role=checkbox]").first();
      const before = yield* asked(() => box.getAttribute("aria-checked"));
      yield* asked(() => box.click());
      release();
      yield* ready(page);
      assert.deepStrictEqual(yield* holds(page, Record.keys(values)), Record.values(values));
      assert.notStrictEqual(yield* asked(() => box.getAttribute("aria-checked")), before);
    }).pipe(Effect.scoped),
  );

  it.effect("keeps what somebody looks for, and looks for it even without its scripts", () =>
    Effect.gen(function* () {
      const { page, release } = yield* opening("/help");
      yield* fill(page, { search: "nameserver" });
      release();
      yield* ready(page);
      assert.deepStrictEqual(yield* holds(page, ["search"]), ["nameserver"]);

      const early = yield* opening("/help");
      yield* fill(early.page, { search: "nameserver" });
      yield* asked(() => early.page.locator("main form button[type=submit]").click());
      yield* asked(() => early.page.waitForURL("**/help?search=nameserver", { waitUntil: "commit" }));
    }).pipe(Effect.scoped),
  );

  it.effect("sends what was written in a part that is drawn anew, as its query has a secret", () =>
    Effect.gen(function* () {
      const context = yield* coming();
      const entrance = yield* signedIn(context, "/login", lena);
      yield* asked(() => entrance.goto(`${path}/tickets`));
      const ticket = entrance.locator(`main a[href^="${path}/tickets/"]:not([href$="/new"])`).first();
      const address = (yield* asked(() => ticket.getAttribute("href"))) ?? "";

      const { page, release, visits } = yield* openingIn(context, address);
      const reply = "It works again, thank you.";
      yield* fill(page, { message: reply });
      yield* asked(() => page.locator("main form:has([name=message]) button[type=submit]").click());
      yield* asked(() => page.locator("#early [data-told=held]").waitFor());
      release();
      yield* asked(() => page.locator("main article, main li").getByText(reply).first().waitFor());
      assert.deepStrictEqual(yield* holds(page, ["message"]), [""]);
      assert.deepStrictEqual(visits, [`GET ${address}`]);
    }).pipe(Effect.scoped),
  );

  it.effect("shows what was written on an earlier visit and not sent, and keeps what is written on from there", () =>
    Effect.gen(function* () {
      const context = yield* coming();
      const known = yield* signedIn(context, "/login", lena);
      yield* asked(() => known.goto(`${path}/tickets`));
      const ticket = known.locator(`main a[href^="${path}/tickets/"]:not([href$="/new"])`).first();
      const address = (yield* asked(() => ticket.getAttribute("href"))) ?? "";

      // The one is there with the page, and the other is drawn once its query is answered.
      yield* Effect.forEach([`${path}/tickets/new`, address], (place) =>
        Effect.gen(function* () {
          yield* asked(() => known.goto(place, { waitUntil: "networkidle" }));
          yield* fill(known, { message: "It began" });
          yield* isKept(known, "It began");

          const { page, release } = yield* openingIn(context, place);
          yield* asked(() => page.waitForFunction(() => document.readyState !== "loading"));
          assert.deepStrictEqual(yield* holds(page, ["message"]), ["It began"]);
          yield* fill(page, { message: "It began on Monday" });
          release();
          yield* ready(page);
          yield* isKept(page, "It began on Monday");
          assert.deepStrictEqual(yield* holds(page, ["message"]), ["It began on Monday"]);
          yield* asked(() => context.unroute(scripts));
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("does one after the other what belongs to one list, such as prices and choices", () =>
    Effect.gen(function* () {
      const context = yield* coming();
      yield* signedIn(context, "/admin/login", staffEmail);
      const { page, release } = yield* openingIn(context, `${path}/admin/addons/new`);
      const prices = {
        "payment.prices.EUR.monthly.price": "7",
        "payment.prices.EUR.annually.price": "70",
        "payment.prices.EUR.annually.setupFee": "5",
      };
      yield* fill(page, prices);
      release();
      yield* ready(page);
      assert.deepStrictEqual(yield* holds(page, Record.keys(prices)), Record.values(prices));

      const places = yield* openingIn(context, `${path}/admin/captcha`);
      const boxes = places.page.locator("main form [role=checkbox]");
      const ticks = Effect.gen(function* () {
        const found = yield* asked(() => boxes.all());
        return yield* Effect.forEach(found, (box) => asked(() => box.isChecked()));
      });
      yield* asked(() => boxes.last().waitFor());
      const before = yield* ticks;
      assert.isAbove(before.length, 1);
      yield* Effect.forEach(yield* asked(() => boxes.all()), (box) => asked(() => box.click()));
      places.release();
      yield* ready(places.page);
      assert.deepStrictEqual(yield* ticks, Array.map(before, Boolean.not));
    }).pipe(Effect.scoped),
  );

  it.effect("keeps what was filled in where the page was made in the time of another place", () =>
    Effect.gen(function* () {
      const { page, release } = yield* opening("/login", { timezoneId: "Pacific/Honolulu" });
      yield* fill(page, { email: lena });
      release();
      yield* ready(page);
      assert.deepStrictEqual(yield* holds(page, ["email"]), [lena]);
    }).pipe(Effect.scoped),
  );

  it.effect("lets links lead on, and asks first where something is filled in", () =>
    Effect.gen(function* () {
      const plain = yield* opening("/login");
      const link = `main a[href="${path}/password"]`;
      yield* asked(() => plain.page.locator(link).click());
      yield* asked(() => plain.page.waitForURL("**/password", { waitUntil: "commit" }));

      const { page, release } = yield* opening("/register");
      yield* fill(page, { name: "Ada Lovelace" });
      yield* asked(() => page.locator(`a[href="${path}/store"]`).first().click());
      yield* asked(() => page.getByText(notice).waitFor());
      release();
      yield* asked(() => page.getByRole("dialog").or(page.getByRole("alertdialog")).waitFor());
      assert.deepStrictEqual(yield* holds(page, ["name"]), ["Ada Lovelace"]);
    }).pipe(Effect.scoped),
  );

  it.effect("says so if they never come, and loses nothing even then", () =>
    Effect.gen(function* () {
      const context = yield* coming();
      yield* asked(() => context.route(scripts, (route) => route.abort()));
      const page = yield* opened(context);
      yield* asked(() => page.goto(`${path}/login`));
      yield* asked(() => page.getByRole("status").getByText(stuck).waitFor());
      yield* fill(page, { email: lena, password });
      const answer = page.waitForResponse((response) => response.request().method() === "POST");
      // It would wait for the page that usually comes.
      yield* asked(() => page.locator("main form button[type=submit]").click({ noWaitAfter: true }));
      assert.strictEqual((yield* asked(() => answer)).status(), 204);
      assert.deepStrictEqual(yield* holds(page, ["email", "password"]), [lena, password]);
    }).pipe(Effect.scoped),
  );

  it.effect("says so at once in a browser that runs none", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* coming({ javaScriptEnabled: false }));
      yield* asked(() => page.goto(`${path}/login`));
      yield* asked(() => page.getByText(stuck).filter({ visible: true }).waitFor());
    }).pipe(Effect.scoped),
  );
});
