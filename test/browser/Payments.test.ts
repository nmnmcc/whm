/** How staff note money that has arrived, and put right what they noted wrongly. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";

import * as Amount from "#domain/Amount";

import { owing } from "./owing.ts";
import { asked, listenTo, obstacles, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("A payment that staff note", (it) => {
  it.effect("says before what comes of it, and shows the one that has its number already", () =>
    Effect.gen(function* () {
      const customer = { name: "Ida Brandt", email: "ida@example.com" };
      const { invoices, staff } = yield* owing(customer, [2000, 1500]);
      const [one, two] = invoices;
      assert(one !== undefined && two !== undefined);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      const effects = front.locator(".effects");
      const pay = (id: string) =>
        asked(() => page.goto(at(`/admin/invoices/${id}?form=payment`), { waitUntil: "networkidle" }));
      yield* asked(() => page.setViewportSize(wide));

      yield* pay(one.id);
      yield* settled(page);
      yield* asked(() => effects.getByText(`Invoice ${one.number}`).waitFor());
      yield* asked(() => effects.getByText("Paid", { exact: true }).waitFor());
      yield* asked(() => effects.getByText(customer.email).waitFor());
      // What the invoice does not need becomes credit.
      yield* asked(() => front.getByLabel("Amount").fill("25"));
      yield* asked(() => effects.getByText("€0.00 → €5.00").waitFor());
      yield* asked(() => front.getByLabel(`Send mail to ${customer.email}`).uncheck());
      yield* asked(() => effects.getByText(customer.email).waitFor({ state: "hidden" }));
      yield* asked(() => front.getByLabel("Reference").fill("T-9001"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => front.getByRole("button", { name: "Record €25.00" }).click());
      yield* asked(() => front.waitFor({ state: "hidden" }));
      const paid = yield* staff.staffBilling.invoice({ params: { id: one.id } });
      assert.strictEqual(paid.status, "paid");

      yield* pay(two.id);
      yield* asked(() => front.getByLabel("Reference").fill("T-9001"));
      yield* asked(() => front.getByText("Already recorded").waitFor());
      yield* asked(() => front.getByRole("link", { name: "T-9001" }).waitFor());
      yield* asked(() => front.getByText(customer.name).waitFor());
      yield* asked(() => front.getByLabel("Reference").fill("T-9002"));
      yield* asked(() => front.getByText("Already recorded").waitFor({ state: "hidden" }));
      yield* asked(() => effects.getByText("Paid", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => main.getByRole("alert").count()), 0);
      // That it is refused is what the server says of the number that is taken.
      assert.deepStrictEqual(
        Array.filter(problems, (problem) => !String.includes("409")(problem)),
        [],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("is put right in one form, with another amount, for another invoice, or not at all", () =>
    Effect.gen(function* () {
      const { invoices, staff } = yield* owing({ name: "Paul Lang", email: "paul@example.com" }, [1200, 900]);
      const [one, two] = invoices;
      assert(one !== undefined && two !== undefined);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      const effects = front.locator(".effects");
      const statuses = Effect.map(
        Effect.forEach(invoices, ({ id }) => staff.staffBilling.invoice({ params: { id } })),
        Array.map(({ status }) => status),
      );
      yield* asked(() => page.setViewportSize(wide));
      const id = yield* staff.staffBilling.addPayment({
        params: { id: one.id },
        payload: {
          paidOn: one.issuedOn,
          gateway: "banktransfer",
          reference: "T-8001",
          amount: Amount.Positive.make(2100),
          fee: Amount.zero,
          note: "",
          notify: false,
        },
      });

      yield* asked(() => page.goto(at(`/admin/transactions/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("heading", { name: "Payment T-8001", exact: true }).waitFor());
      yield* asked(() => main.getByRole("heading", { name: "Settlement" }).waitFor());
      yield* asked(() => main.getByRole("rowheader", { name: "Paid by the customer" }).waitFor());
      yield* asked(() => main.getByRole("link", { name: `${one.number}` }).waitFor());
      yield* asked(() => main.getByText("Added to credit").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      const receipt = yield* asked(() =>
        Promise.all([page.waitForEvent("download"), main.getByRole("link", { name: "Receipt" }).click()]),
      );
      assert.isTrue(String.endsWith(".pdf")(receipt[0].suggestedFilename()));
      // What staff note is saved where it stands.
      const note = main.getByLabel("Internal note");
      yield* asked(() => note.fill("Paid at the desk"));
      yield* asked(() => main.getByRole("button", { name: "Save" }).click());
      yield* asked(() => main.getByRole("button", { name: "Save" }).waitFor({ state: "hidden" }));
      assert.strictEqual((yield* staff.staffBilling.transaction({ params: { id } })).note, "Paid at the desk");
      yield* asked(() => main.getByRole("link", { name: "Edit" }).click());
      yield* asked(() => front.getByLabel("Amount").fill("12"));
      yield* asked(() => front.getByText("Previously €21.00").waitFor());
      yield* asked(() => effects.getByText("€9.00 → €0.00").waitFor());
      yield* asked(() => effects.getByText("Paid", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      // The entry that counts now is another one, and the one before it is told beside it.
      yield* asked(() => page.waitForURL((url) => !String.endsWith(id)(url.pathname) && url.search === ""));
      yield* asked(() => main.getByText("€12.00").first().waitFor());
      assert.deepStrictEqual(yield* statuses, ["paid", "unpaid"]);

      yield* asked(() => main.getByRole("link", { name: "Edit" }).click());
      yield* asked(() => front.getByLabel("For", { exact: true }).selectOption({ label: `Invoice ${two.number}` }));
      yield* asked(() => effects.getByText(`Invoice ${one.number}, unpaid again`).waitFor());
      yield* asked(() => effects.getByText(`Invoice ${two.number}`).waitFor());
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "hidden" }));
      yield* asked(() => main.getByRole("link", { name: `${two.number}` }).waitFor());
      assert.deepStrictEqual(yield* statuses, ["unpaid", "paid"]);

      yield* asked(() => main.getByRole("link", { name: "Edit" }).click());
      yield* asked(() => front.getByRole("button", { name: "Take out of the books" }).click());
      const doubt = page.getByRole("alertdialog");
      yield* asked(() => doubt.getByRole("button", { name: "Take out of the books" }).click());
      yield* asked(() => main.getByText("Taken out of the books").waitFor());
      yield* asked(() => main.getByRole("link", { name: "Edit" }).waitFor({ state: "hidden" }));
      assert.deepStrictEqual(yield* statuses, ["unpaid", "unpaid"]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
