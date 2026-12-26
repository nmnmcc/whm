/** How staff note work that is no service, decide when it is invoiced, and change it. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { given } from "#demo/Browser";
import * as Amount from "#domain/Amount";
import { BillableInput } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";

import { owing } from "./owing.ts";
import { asked, cutOff, listenTo, narrow, obstacles, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const blank = { taxable: false, note: "" };

layer(services, { timeout: "2 minutes", excludeTestServices: true })("Billable items", (it) => {
  it.effect("are noted by the hour, planned together, and gone through in parts", () =>
    Effect.gen(function* () {
      const customer = { name: "Mira Falk", email: "mira@example.com" };
      const { id, staff } = yield* owing(customer, []);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at(`/admin/customers/${id}/new-billable`), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("textbox", { name: "Description" }).fill("Archive tidied up"));
      yield* asked(() => main.getByRole("radio", { name: "By the hour" }).check());
      yield* asked(() => main.getByRole("textbox", { name: "Hours" }).fill("1.5"));
      yield* asked(() => main.getByRole("textbox", { name: "Price per hour" }).fill("60"));
      yield* asked(() => main.getByText("€90.00", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => main.getByRole("button", { name: "Save" }).click());
      yield* asked(() => main.getByRole("heading", { level: 1, name: "Archive tidied up" }).waitFor());
      yield* asked(() => main.getByText("Not planned", { exact: true }).first().waitFor());

      yield* staff.staffBilling.addBillable({
        params: { id },
        payload: yield* given(BillableInput, {
          ...blank,
          description: "Forwarding set up",
          worth: { _tag: "Fixed", amount: 1000 },
          plan: { _tag: "Held" },
        }),
      });
      yield* asked(() => page.goto(at(`/admin/billables?customerId=${id}&state=open`), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("link", { name: "Not planned 2" }).waitFor());
      yield* asked(() => main.getByText("€100.00").waitFor());
      yield* asked(() => main.getByText("1.5 hours").waitFor());
      const bar = page.getByRole("group", { name: "Selection" });
      yield* asked(() => page.getByRole("checkbox", { name: "Select all" }).click());
      yield* asked(() => bar.getByText("2 selected", { exact: true }).waitFor());
      yield* asked(() => bar.getByRole("link", { name: "On a day" }).click());
      yield* asked(() => front.getByLabel("Payment term").fill("30"));
      yield* asked(() => front.getByLabel("Notify the customer by mail").uncheck());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => main.getByRole("link", { name: "Planned 2" }).waitFor());
      const { entries } = yield* staff.staffBilling.billables({ query: { customerId: id } });
      assert.deepStrictEqual(
        Array.map(entries, ({ plan }) => (plan?._tag === "On" ? [plan.daysToPay, plan.notify] : null)),
        [
          [30, false],
          [30, false],
        ],
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say what they were before a change, and what comes after it", () =>
    Effect.gen(function* () {
      const { id, staff, today } = yield* owing({ name: "Kanzlei Aydın", email: "elif@example.com" }, []);
      const billable = yield* staff.staffBilling.addBillable({
        params: { id },
        payload: yield* given(BillableInput, {
          ...blank,
          description: "Security check",
          worth: { _tag: "Fixed", amount: 3000 },
          plan: {
            _tag: "Every",
            day: CalendarDate.addDays(today, 10),
            every: 3,
            step: "month",
            left: null,
            daysToPay: 14,
            notify: true,
          },
        }),
      });
      yield* staff.staffBilling.invoiceBillables({ payload: { billables: [billable] } });
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at(`/admin/billables/${billable}`), { waitUntil: "networkidle" }));
      yield* settled(page);
      // Once before, today, and three times ahead.
      const steps = main.locator(".timeline > li");
      assert.strictEqual(yield* asked(() => steps.count()), 5);
      yield* asked(() => main.locator(".figures").getByText("every 3 months").waitFor());
      yield* asked(() => main.getByRole("button", { name: "Stop" }).waitFor());
      assert.strictEqual(yield* asked(() => main.getByRole("button", { name: "Delete" }).count()), 0);

      yield* asked(() => main.getByRole("link", { name: "Edit", exact: true }).click());
      yield* asked(() => front.getByLabel("Send mail to elif@example.com").waitFor());
      yield* asked(() => front.getByRole("textbox", { name: "Amount" }).fill("35"));
      yield* asked(() => front.getByText("Previously 30.00").waitFor());
      yield* asked(() => front.getByRole("textbox", { name: "Remaining times" }).fill("2"));
      yield* asked(() => front.getByText("Previously no end").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "hidden" }));
      yield* asked(() => main.getByText("€30.00 → €35.00").waitFor());
      assert.strictEqual(yield* asked(() => steps.count()), 4);

      yield* asked(() => main.getByRole("button", { name: "Stop" }).click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Stop" }).click());
      yield* asked(() => main.getByText("Invoiced", { exact: true }).first().waitFor());
      const { ahead, cost, plan } = yield* staff.staffBilling.billable({ params: { id: billable } });
      assert.deepStrictEqual([ahead, cost.amount, plan], [[], Amount.Amount.make(3500), null]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
