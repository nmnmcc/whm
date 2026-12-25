/** What staff do with the money that customers have with the operator. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";

import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The credit of customers", (it) => {
  it.effect("is given from the list of all of it, and pays what is open, which is seen before", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/balances"), { waitUntil: "networkidle" }));
      const tables = main.getByRole("table");
      const row = (name: string) => tables.first().getByRole("row").filter({ hasText: name });
      yield* asked(() => row("Lena Schmidt").getByText("Compensation", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => row("João Souza").count()), 0);

      yield* asked(() => main.getByRole("link", { name: "Adjust credit" }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByRole("combobox").fill("João"));
      yield* asked(() => page.getByRole("option").filter({ hasText: "João Souza" }).click());
      yield* asked(() => page.waitForURL("**/credit?form=credit"));

      // It pays the invoice that João has not paid, and what is left stays as credit.
      yield* asked(() => front.getByLabel("Amount").fill("20"));
      yield* asked(() => front.getByText("-US$15.40").waitFor());
      yield* asked(() => front.locator(".sum-total").getByText("US$4.60").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // Nothing is given without a word for the customer.
      const save = front.getByRole("button", { name: "Save" });
      yield* asked(() => save.click());
      yield* asked(() => front.locator("input[aria-invalid=true]").waitFor());
      yield* asked(() => front.getByLabel("Category").selectOption({ label: "Goodwill" }));
      yield* asked(() => front.getByLabel("Reason").fill("A year with us"));
      yield* asked(() => save.click());
      yield* asked(() => front.waitFor({ state: "hidden" }));
      yield* asked(() => main.locator(".figure").getByText("US$4.60").waitFor());
      yield* asked(() => main.getByRole("row").filter({ hasText: "A year with us" }).getByText("Ada").waitFor());

      yield* asked(() => page.goto(at("/admin/balances?search=souza"), { waitUntil: "networkidle" }));
      yield* asked(() => row("João Souza").getByText("Goodwill", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => row("Lena Schmidt").count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("is not taken beyond what there is, and can be sold with an invoice", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.goto(at("/admin/balances?search=lena"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("table").first().getByRole("link", { name: "Lena Schmidt" }).click());
      yield* asked(() => main.getByRole("link", { name: "Adjust credit" }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByRole("radio", { name: "Deduct" }).check());
      assert.strictEqual(yield* asked(() => front.getByLabel("Category").count()), 0);
      yield* asked(() => front.getByLabel("Amount").fill("15.01"));
      yield* asked(() => front.getByText("Credit of the account too low").waitFor());
      yield* asked(() => front.getByRole("radio", { name: "Invoice" }).check());
      yield* asked(() => front.getByLabel("Amount").fill("50"));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      // It leads to the invoice, which is paid like any other.
      yield* asked(() => page.waitForURL("**/admin/invoices/*"));
      yield* asked(() => main.getByText("€50.00").first().waitFor());
      // The refusal is one that the browser tells of as well.
      assert.deepStrictEqual(
        Array.filter(problems, (problem) => !String.includes("409")(problem)),
        [],
      );
    }).pipe(Effect.scoped),
  );
});
