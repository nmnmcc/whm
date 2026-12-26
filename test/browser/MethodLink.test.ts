/** How staff ask a customer for a payment method with a link, and what whoever has the link sees. */
import { assert, layer } from "@effect/vitest";
import { Effect, Redacted } from "effect";

import { given } from "#demo/Browser";
import { AccountInput } from "#domain/Modules";

import { Installation } from "./installation.ts";
import { owing } from "./owing.ts";
import { asked, browsers, cutOff, listenTo, narrow, obstacles, opened, settled, visitor, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const marta = "marta@example.com";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("A payment method", (it) => {
  it.effect("is asked for with a link, which staff can withdraw", () =>
    Effect.gen(function* () {
      const { methodLinkTo, offer, url } = yield* Installation;
      const { id, staff } = yield* owing({ name: "Marta Nowak", email: marta }, [4900, 1200]);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      const methods = at(`/admin/customers/${id}/payment-methods`);
      yield* asked(() => page.setViewportSize(wide));

      // As long as no provider keeps any, there is nothing to add.
      yield* asked(() => page.goto(methods, { waitUntil: "networkidle" }));
      yield* settled(page);
      assert.strictEqual(yield* asked(() => main.getByRole("link", { name: "New payment method" }).count()), 0);
      yield* staff.connections.saveAccount({
        params: { kind: "gateway", name: "stripe" },
        payload: yield* given(AccountInput, {
          enabled: false,
          settings: {
            keepMethods: true,
            publishableKey: "",
            secretKey: Redacted.make("sk_test_1"),
            webhookSecret: Redacted.make("whsec_1"),
          },
        }),
      });
      yield* offer("stripe");

      yield* asked(() => page.goto(methods, { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("link", { name: "New payment method" }).click());
      yield* asked(() => front.getByRole("radio", { name: "Send link" }).waitFor());
      yield* asked(() => front.getByText("€61.00").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => front.getByRole("radio", { name: /Stripe/ }).check());
      yield* asked(() => front.getByRole("button", { name: "Continue to the payment provider" }).waitFor());
      yield* asked(() => front.getByRole("radio", { name: "Send link" }).check());
      yield* asked(() => front.getByRole("checkbox").last().uncheck());
      yield* asked(() => front.getByRole("button", { name: "Send link" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => main.getByText(/^Link sent to marta@example.com/).waitFor());

      const theirs = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const wrong = listenTo(theirs);
      const link = yield* methodLinkTo(marta);
      yield* asked(() => theirs.goto(link, { waitUntil: "networkidle" }));
      yield* settled(theirs);
      const asks = theirs.locator("main");
      yield* asked(() => asks.getByRole("heading", { level: 1, name: "Add payment method" }).waitFor());
      yield* asked(() => asks.getByText("Marta Nowak").waitFor());
      yield* asked(() =>
        asks
          .getByRole("row", { name: /€49.00/ })
          .first()
          .waitFor(),
      );
      assert.strictEqual(yield* asked(() => asks.getByRole("row", { name: /€12.00/ }).count()), 0);
      yield* asked(() => asks.getByRole("button", { name: "Continue to the payment provider" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(theirs), []);
      yield* asked(() => theirs.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(theirs), []);

      yield* asked(() => main.getByRole("button", { name: "Withdraw" }).click());
      yield* asked(() => main.getByText(/^Link sent to/).waitFor({ state: "detached" }));
      yield* asked(() => theirs.goto(link, { waitUntil: "networkidle" }));
      yield* asked(() => asks.getByText("Marta Nowak").waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => asks.getByRole("button").count()), 0);
      assert.deepStrictEqual([...problems, ...wrong], []);
    }).pipe(Effect.scoped),
  );
});
