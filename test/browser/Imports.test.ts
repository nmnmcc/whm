/** Moving in from another system on the pages: what a trial does not know is told there, and then it is done. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { asked, cutOff, listenTo, obstacles, opened, strays } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const csv = (name: string, ...lines: ReadonlyArray<string>) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(Array.join(lines, "\n")),
});

const customers = csv(
  "customers.csv",
  "id,email,name,country,registeredOn,VAT number",
  "1,kim@old.example,Kim Lee,Germany,01.04.2021,DE136695976",
);
/** Its name does not say what is in it. */
const hosting = csv(
  "tblhosting.csv",
  "id,customer,product,status,cycle,recurringAmount,registeredOn,paidUntil",
  "10,1,Basic 5 GB,Active,Monthly,10.00,01.04.2021,01.01.2031",
);
const plan = { ...csv("import.json", '{"source": "old-panel", "days": "dmy"}'), mimeType: "application/json" };

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("An import", (it) => {
  it.effect("asks for what nobody knows, and is done as it was tried", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const main = page.getByRole("main");
      const tried = (state: string) =>
        Effect.gen(function* () {
          yield* asked(() => page.getByRole("button", { name: "Try", exact: true }).click());
          yield* asked(() => main.getByText(state, { exact: true }).waitFor());
        });
      const choose = (name: string, label: string) =>
        asked(() => page.getByRole("combobox", { name, exact: true }).selectOption({ label }));

      yield* asked(() => page.goto(at("/admin/imports/new"), { waitUntil: "networkidle" }));
      yield* asked(() => main.locator("input[type=file]").setInputFiles([customers, hosting, plan]));
      yield* choose("Contents: tblhosting.csv", "Services");
      const source = page.getByLabel("Source");
      assert.strictEqual(yield* asked(() => source.inputValue()), "old-panel");

      yield* tried("Some refused");
      yield* choose("VAT number", "taxId");
      yield* choose("Germany", "Germany");
      // With all of its parts, which the walk through the pages never sees.
      const wrong = [...(yield* strays(page)), ...(yield* obstacles(page)), ...(yield* cutOff(page))];
      assert.deepStrictEqual(wrong, []);
      yield* tried("Some refused");
      // The product is only looked at once its customer comes.
      yield* choose("Basic 5 GB", "Starter");
      yield* tried("Nothing refused");

      yield* asked(() => main.getByRole("button", { name: "Import", exact: true }).click());
      const doubt = page.getByRole("alertdialog", { name: "Import 2 records" });
      yield* asked(() => doubt.getByRole("button", { name: "Import", exact: true }).click());
      yield* asked(() => page.waitForURL("**/admin/imports"));
      yield* asked(() => main.getByText("Customers 1 · Services 1", { exact: true }).waitFor());

      yield* asked(() => page.goto(at("/admin/customers?search=kim@old.example"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Kim Lee" }).first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
