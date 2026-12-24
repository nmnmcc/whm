/** What wsctl is connected with, whether that works, and what else could be connected. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import type { Page } from "playwright-core";

import { asked, listenTo, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const go = (page: Page, address: string) => asked(() => page.goto(at(address), { waitUntil: "networkidle" }));
const seen = (page: Page, text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());
const count = (page: Page, name: string) => asked(() => page.getByRole("link", { name, exact: true }).count());

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The connections", (it) => {
  it.effect("are one list, in which each can be tested", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections");
      const row = (name: string) => page.getByRole("row").filter({ hasText: name });
      const test = (name: string) => asked(() => row(name).getByRole("button", { name: "Test", exact: true }).click());

      yield* test("Bank transfer");
      yield* seen(page, "No test available for Bank transfer");
      yield* test("Orders and tickets");
      yield* seen(page, "Test sent");

      yield* asked(() => page.getByLabel("Type", { exact: true }).selectOption({ label: "Payments" }));
      yield* asked(() => row("Orders and tickets").waitFor({ state: "detached" }));
      assert.strictEqual(yield* count(page, "Bank transfer"), 1);
      assert.include(page.url(), "kind=gateway");

      yield* asked(() => page.getByRole("button", { name: "Test all", exact: true }).click());
      yield* asked(() => page.getByText(/^\d+ connections? tested$/u).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are made from a list of all services, which leads to the form of each", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* go(page, "/admin/connections");
      yield* asked(() => page.getByRole("link", { name: "New connection", exact: true }).click());
      yield* asked(() => page.getByRole("searchbox", { name: "Name or service" }).fill("moll"));
      yield* asked(() => page.getByRole("row").filter({ hasText: "Stripe" }).waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("link", { name: "Set up: Mollie", exact: true }).click());
      yield* asked(() => page.getByLabel("API key").first().waitFor());
      assert.include(page.url(), "/admin/gateways?edit=mollie");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
