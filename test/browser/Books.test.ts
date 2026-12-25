/** What staff do with the books of a month that is over. */
import { assert, layer } from "@effect/vitest";
import { Clock, DateTime, Effect } from "effect";

import { lena } from "#demo/Sample";
import * as CalendarDate from "#domain/CalendarDate";

import { asked, entryIn, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, firstOf, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The books", (it) => {
  it.effect("of a month are handed over, and later entries of it by themselves", () =>
    Effect.gen(function* () {
      const staff = yield* Office;
      const page = yield* opened(staff);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const today = CalendarDate.fromMidnight(DateTime.makeUnsafe(yield* Clock.currentTimeMillis));
      // No other test has money so long ago.
      const paidOn = CalendarDate.addMonths(today, -5, 15);
      const month = CalendarDate.monthOf(paidOn);
      const { id } = yield* firstOf(staff, `customers?search=${lena}`);
      const receive = (reference: string) =>
        asked(() =>
          staff.request.post(at(`/api/staff/customers/${id}/payments`), {
            headers: { "sec-fetch-site": "same-origin" },
            data: {
              paidOn,
              gateway: "Bank",
              reference,
              fee: 0,
              note: "",
              amount: 700,
              invoices: [],
              asCredit: false,
            },
          }),
        );
      const file = (name: string) => page.locator("main tr", { hasText: name }).getByRole("link", { name: "Journal" });

      yield* receive("transfer-one");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at(`/admin/books?month=${month}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: "Mark 1 entry as handed over" }).click());
      yield* asked(() => page.getByRole("button", { name: /^Mark/u }).waitFor({ state: "detached" }));
      yield* asked(() => file("Handed over").waitFor());

      yield* receive("transfer-two");
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("Later entries").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      const address = yield* asked(() => file("Not handed over").getAttribute("href"));
      const answer = yield* asked(() => staff.request.get(address ?? ""));
      const text = yield* asked(() => answer.text());
      assert.include(text, "transfer-two");
      assert.notInclude(text, "transfer-one");
      yield* asked(() => page.getByRole("link", { name: "Not handed over" }).click());
      yield* asked(() => page.getByText("transfer-one").waitFor({ state: "detached" }));
      yield* asked(() => page.getByText("transfer-two").waitFor());

      yield* asked(() => page.locator("main tr", { hasText: "Handed over ·" }).getByRole("button").click());
      yield* asked(() => entryIn(page, "Undo handover").click());
      yield* asked(() => inFront.getByRole("button", { name: "Undo handover" }).click());
      yield* asked(() => page.getByRole("button", { name: "Mark 2 entries as handed over" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("get an account for the revenue of a country where a month lacks one", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/books?do=account&rate=20000&country=FR"), { waitUntil: "networkidle" }));
      yield* asked(() => inFront.getByText("No account for revenue from France at 20%").waitFor());
      yield* asked(() => inFront.getByLabel("Account for revenue").fill("41"));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => inFront.locator(".field-problem").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByLabel("Account for revenue").fill("4130"));
      yield* asked(() => inFront.getByRole("button", { name: "Save" }).click());
      yield* asked(() => inFront.waitFor({ state: "detached" }));

      yield* asked(() => page.goto(at("/admin/settings/books"), { waitUntil: "networkidle" }));
      const country = page.getByLabel("Country or region").last();
      assert.strictEqual(yield* asked(() => country.inputValue()), "FR");
      yield* asked(() => country.selectOption({ label: "Everywhere" }));
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.notStrictEqual(yield* asked(() => page.getByLabel("Country or region").last().inputValue()), "FR");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
