/**
 * The same pages in the browsers of others. Most of the tests are in Chromium, and what only that one can do would go
 * unnoticed there. So somebody signs in with the form, which takes scripts and a solved puzzle, and looks at pages of both
 * sides that need much of a browser.
 */
import { NodeHttpClient } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Layer, String } from "effect";
import { Digest } from "effect/crypto";
import { firefox, webkit } from "playwright-core";

import { password } from "#demo/Browser";
import { lena, staffEmail } from "#demo/Sample";

import { freePort } from "../support/program.ts";
import { inFrontOf } from "../support/tls.ts";
import { Installation, path } from "./installation.ts";
import { asked, listenTo, opened, running, visitor, wide } from "./person.ts";

const sides = [
  {
    side: "customers",
    login: "/login",
    email: lena,
    first: "/",
    pages: ["/products", "/store/web-hosting", "/tickets/new", "/account/security", "/account/contacts?edit=invite"],
  },
  {
    side: "staff",
    login: "/admin/login",
    email: staffEmail,
    first: "/admin",
    pages: ["/admin/customers", "/admin/calendar?view=week", "/admin/custom-fields?edit=new", "/admin/reports"],
  },
];

/** The heading of a page on which nothing is still to come. */
const heading = "body:not(:has(.loading)) h1";

/**
 * Where the pages are over TLS. Safari takes the cookie of a session from nowhere else, not even from this machine, for
 * which others make an exception.
 */
class Address extends Context.Service<Address, string>()("wsctl/test/Address") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { serveAlso } = yield* Installation;
      const port = yield* freePort;
      const url = `https://localhost:${yield* inFrontOf(port)}${path}`;
      yield* serveAlso(url, port);
      return url;
    }),
  );
}

const services = Address.layer.pipe(
  Layer.provideMerge(Installation.layer),
  Layer.provideMerge(Layer.merge(NodeHttpClient.layerNodeHttp, Digest.layerWebCrypto)),
);

const cases = Array.cartesianWith([firefox, webkit], sides, (browser, side) => ({
  ...side,
  browser,
  name: browser.name(),
}));

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The pages", (it) => {
  it.effect.each(cases)("work in $name for $side", ({ browser, email, first, login, pages }) =>
    Effect.gen(function* () {
      const url = yield* Address;
      const options = { locale: "en", viewport: wide, ignoreHTTPSErrors: true };
      const page = yield* opened(yield* visitor(yield* running(browser), options));
      const problems = listenTo(page);
      const go = (address: string) => asked(() => page.goto(`${url}${address}`, { waitUntil: "networkidle" }));

      yield* go(login);
      yield* asked(() => page.locator("main [name=email]").fill(email));
      yield* asked(() => page.locator("main [name=password]").fill(password));
      yield* asked(() => page.locator("main form button[type=submit]").click());
      yield* asked(() => page.waitForURL(`${url}${first}`));
      yield* Effect.forEach(pages, (address) =>
        Effect.gen(function* () {
          yield* go(address);
          yield* asked(() => page.locator(heading).first().waitFor());
          // Whoever is not signed in would be led away.
          assert.strictEqual(page.url(), `${url}${address}`);
        }),
      );
      // So WebKit calls a question that a page has asked wsctl and then left without the answer.
      const isLeft = String.endsWith("due to access control checks.");
      assert.deepStrictEqual(
        Array.filter(problems, (problem) => !isLeft(problem)),
        [],
      );
    }).pipe(Effect.scoped),
  );
});
