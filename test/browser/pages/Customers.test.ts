/** Every page for customers and visitors. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { CustomerRoute } from "#customer/routes";
import { lena } from "#demo/Sample";

import { Installation } from "../installation.ts";
import { asked, browsers, opened, signIn, visitor } from "../person.ts";
import {
  affiliateOf,
  at,
  consentOf,
  entryOf,
  fillCart,
  look,
  newsOf,
  serverOf,
  services,
  sharedOf,
  transferOf,
  walk,
  walking,
} from "../walk.ts";

const isOfService = (tag: string) => tag === "Service" || tag === "ServicePart";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The pages", (it) => {
  it.effect(
    "for customers and visitors",
    () =>
      Effect.gen(function* () {
        const { url } = yield* Installation;
        const browser = yield* browsers;
        // Links in mails lead to these, another service to the next one, and to the last one the links of affiliates.
        const { code } = yield* affiliateOf(browser, url);
        const shared = yield* sharedOf(browser, url);
        const abroad = yield* visitor(browser, { baseURL: url, locale: "fr" });
        const shop = yield* opened(abroad);
        yield* asked(() => shop.goto(at("/store")));
        yield* fillCart(shop);
        const strangers = yield* walk(abroad, CustomerRoute, [
          at("/"),
          at("/store#cart"),
          at("/checkout"),
          at("/login/code"),
          at("/login/recover"),
          at("/login/keep/token"),
          at("/login/restore/token"),
          at("/password/token"),
          at("/invitation/token"),
          at("/service-password/token"),
          at("/access/token"),
          at("/forward/token"),
          at("/unsubscribe/token"),
          yield* newsOf(lena),
          at("/status/follow/token"),
          at("/waiting/token"),
          at("/login/with/google?error=server_error"),
          at(`/a/${code}`),
          shared,
          `${shared}/transfer/banktransfer`,
          at("/pay/token"),
          at("/payment-method/token"),
        ]);
        const context = yield* visitor(browser, { baseURL: url, locale: "de" });
        yield* signIn(context, url, "customer", lena);
        const page = yield* opened(context);
        yield* asked(() => page.goto(at("/store")));
        yield* fillCart(page);
        // Other applications send customers here, to ask them whether they may learn who they are.
        const consent = yield* consentOf(context, url, { name: "Forum", address: "https://forum.example" });
        const customers = yield* walk(context, CustomerRoute, [
          at("/store#cart"),
          at("/checkout"),
          at("/"),
          at("/verify/token"),
          consent,
          yield* transferOf(context),
          // Nothing leads there while no way to pay keeps payment methods.
          at("/account/payment-methods"),
        ]);
        // A service that is no website has pages of its own once it runs.
        const running = yield* walk(context, CustomerRoute, [yield* serverOf()], isOfService);
        // A program of the operator lets them in too, but only to one account, and not to what is theirs alone.
        const entry = yield* entryOf();
        const entered = yield* look(yield* visitor(browser, { baseURL: url, locale: "en" }), entry);
        assert.deepStrictEqual(
          [...strangers.problems, ...customers.problems, ...running.problems, ...entered.problems],
          [],
        );
        assert.deepStrictEqual(running.unseen, []);
        // Only a registrar has name servers of one's own, and none is connected here.
        assert.deepStrictEqual(Array.intersection(strangers.unseen, customers.unseen), [
          "Enter",
          "ServicePart",
          "DomainHosts",
          "NotFound",
        ]);
      }),
    { timeout: walking },
  );
});
