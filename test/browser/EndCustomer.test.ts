/** How staff end an account: they see what is open in it, choose the days, and erase whom it was about. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import * as CalendarDate from "#domain/CalendarDate";

import { owing } from "./owing.ts";
import { asked, cutOff, listenTo, narrow, obstacles, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The end of an account", (it) => {
  it.effect("is planned, taken back, brought about, and followed by erasing the customer", () =>
    Effect.gen(function* () {
      const { id, staff, today } = yield* owing({ name: "Marta Nowak", email: "marta@example.com" }, [5]);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      const front = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at(`/admin/customers/${id}/end`), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("heading", { level: 1, name: "Close account" }).waitFor());
      yield* asked(() => main.getByRole("row", { name: /Invoice/ }).waitFor());
      yield* asked(() => main.getByText("marta@example.com").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // Nothing is erased before the account closes.
      yield* asked(() => main.getByLabel("Closing day").fill(CalendarDate.addDays(today, 20)));
      yield* asked(() => main.getByLabel("Erase data on").fill(CalendarDate.addDays(today, 10)));
      yield* asked(() => main.getByRole("button", { name: "Close account" }).click());
      yield* asked(() => main.getByText("Before the account closes").waitFor());
      yield* asked(() => main.getByLabel("Erase data on").fill(CalendarDate.addDays(today, 40)));
      yield* asked(() => main.getByRole("button", { name: "Close account" }).click());
      yield* asked(() => main.getByText(/^Account closes on/).waitFor());
      const planned = yield* staff.customers.get({ params: { id } });
      assert.strictEqual(planned.closing?.erasesOn, CalendarDate.addDays(today, 40));
      yield* asked(() => main.getByRole("button", { name: "Keep open" }).click());
      yield* asked(() => main.getByText(/^Account closes on/).waitFor({ state: "detached" }));

      yield* asked(() => page.goto(at(`/admin/customers/${id}/end`), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("button", { name: "Close account" }).click());
      yield* asked(() => main.getByRole("button", { name: "Reopen account" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at(`/admin/customers/${id}?form=erasing`), { waitUntil: "networkidle" }));
      yield* settled(page);
      yield* asked(() => front.getByLabel("Erase data on").fill(CalendarDate.addDays(today, 60)));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));

      yield* asked(() => page.goto(at(`/admin/customers/${id}?form=erase`), { waitUntil: "networkidle" }));
      yield* settled(page);
      const erase = front.getByRole("button", { name: "Erase" });
      yield* asked(() => front.getByRole("row", { name: /Invoices 1 Kept/ }).waitFor());
      assert.isTrue(yield* asked(() => erase.isDisabled()));
      yield* asked(() => front.getByLabel("Name of the account").fill("Marta Nowak"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => erase.click());
      yield* asked(() => main.getByRole("heading", { level: 1, name: "Customers" }).waitFor());
      assert.strictEqual((yield* Effect.flip(staff.customers.get({ params: { id } })))._tag, "NotFound");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
