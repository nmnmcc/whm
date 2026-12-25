/** What staff do with what the bank of the operator tells. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect } from "effect";

import { statement } from "#demo/Bank";
import { given, open, signIn } from "#demo/Browser";
import { staffEmail } from "#demo/Sample";
import { NewCustomer } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceInput } from "#domain/Invoices";

import { Installation } from "./installation.ts";
import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The bank of the operator", (it) => {
  it.effect("tells who has paid, and staff say what for", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const api = yield* open(url);
      yield* signIn(api, "staff", staffEmail);
      const { customers, staffBilling } = api.staff;
      const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
      const id = yield* customers.add({
        payload: yield* given(NewCustomer, {
          name: "Elif Aydın",
          company: "",
          address: null,
          phone: null,
          taxId: "",
          timeZone: null,
          marketing: false,
          email: "elif@example.com",
          language: "de",
          currency: "EUR",
        }),
      });
      const invoiceOf = Effect.fnUntraced(function* (amount: number) {
        const invoiceId = yield* staffBilling.addInvoice({
          params: { id },
          payload: yield* given(InvoiceInput, {
            due: today,
            notes: "",
            lines: [{ description: "Beratung", amount, taxable: false }],
          }),
        });
        yield* staffBilling.issueInvoice({ params: { id: invoiceId }, payload: { announce: false } });
        return yield* staffBilling.invoice({ params: { id: invoiceId } });
      });
      const one = yield* invoiceOf(2000);
      const two = yield* invoiceOf(1500);

      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/transactions/bank?do=upload"), { waitUntil: "networkidle" }));
      const file = statement(
        [
          { on: today, name: "KANZLEI AYDIN", text: `RE ${one.number} ${two.number}`, amount: "34.46" },
          { on: today, name: "Irrläufer", amount: "7.00" },
          { on: today, name: "Miete", amount: "-900.00" },
        ],
        "EUR",
      );
      const upload = page.locator("dialog[open]");
      yield* asked(() =>
        upload
          .locator("input[type=file]")
          .setInputFiles({ name: "statement.xml", mimeType: "application/xml", buffer: Buffer.from(file) }),
      );
      yield* asked(() => upload.getByText("CAMT.053", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => upload.getByRole("button", { name: "Import 2 payments" }).click());
      yield* asked(() => page.getByText("2 imported, 0 matched").waitFor());

      const row = (text: string) => main.locator("tbody tr").filter({ hasText: text });
      const tick = (text: string) => asked(() => row(text).getByRole("checkbox").check());
      yield* tick("KANZLEI AYDIN");
      const share = (number: string | null) => page.getByLabel(`Allocation to ${number}`);
      // Its text names both, and what is missing is missing at the second.
      yield* asked(() => share(one.number).waitFor());
      const shares = Effect.forEach([one, two], ({ number }) => asked(() => share(number).inputValue()));
      assert.deepStrictEqual(yield* shares, ["20.00", "14.46"]);
      yield* asked(() => main.getByText("-€0.54").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // What one gets less is left over, and what is ticked anew gets the rest.
      yield* asked(() => share(one.number).fill("10"));
      yield* asked(() => main.getByText("+€10.00").waitFor());
      yield* asked(() => row(`${two.number}`).getByRole("checkbox").last().uncheck());
      yield* asked(() => main.getByText("+€24.46").waitFor());
      yield* asked(() => share(one.number).fill("20"));
      yield* asked(() => row(`${two.number}`).getByRole("checkbox").last().check());
      assert.deepStrictEqual(yield* shares, ["20.00", "14.46"]);

      yield* asked(() => main.getByRole("radio", { name: "Waive" }).check());
      yield* asked(() => main.getByText(`Invoice ${two.number} reduced`).waitFor());
      yield* asked(() => main.getByRole("button", { name: "Match €34.46" }).click());
      yield* asked(() => row("KANZLEI AYDIN").getByRole("link").waitFor());
      const paid = yield* Effect.forEach([one, two], (invoice) => staffBilling.invoice({ params: { id: invoice.id } }));
      assert.deepStrictEqual(
        Array.map(paid, ({ status }) => status),
        ["paid", "paid"],
      );

      yield* tick("Irrläufer");
      yield* asked(() => main.getByRole("button", { name: "Ignore", exact: true }).click());
      yield* asked(() => row("Irrläufer").getByText("Ignored").waitFor());
      yield* tick("Irrläufer");
      yield* asked(() => main.getByRole("button", { name: "Reopen" }).click());
      yield* asked(() => row("Irrläufer").getByText("Unmatched").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
