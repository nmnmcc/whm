/** How it stands with a month of the books. */
import { assert, it } from "@effect/vitest";
import { DateTime } from "effect";

import { type BooksMonth, stateOf } from "#domain/Books";
import { CalendarDate, Month, monthOf } from "#domain/CalendarDate";
import { Rate } from "#domain/Rate";
import { spanOfMonth } from "#domain/Spans";

const today = CalendarDate.make("2026-03-01");
const handedAt = DateTime.makeUnsafe("2026-03-01T08:00:00Z");

const stateWith = (values: Partial<BooksMonth>) =>
  stateOf({ month: Month.make("2026-02"), entries: 3, open: 3, unplaced: [], handedAt: null, ...values }, today);

it("says first what keeps a month from being handed over, and then whether it was", () => {
  const unplaced = [{ rate: Rate.make(20_000), country: null, entries: 1 }];
  assert.strictEqual(stateWith({}), "open");
  assert.strictEqual(stateWith({ month: monthOf(today) }), "running");
  assert.strictEqual(stateWith({ month: monthOf(today), unplaced }), "unplaced");
  assert.strictEqual(stateWith({ open: 0, handedAt }), "handed");
  assert.strictEqual(stateWith({ open: 1, handedAt }), "changed");
  assert.strictEqual(stateWith({ open: 1, handedAt, unplaced }), "unplaced");
});

it("knows the days of a month, also in a leap year", () => {
  assert.deepStrictEqual(spanOfMonth(Month.make("2028-02")), { from: "2028-02-01", until: "2028-02-29" });
  assert.deepStrictEqual(spanOfMonth(Month.make("2026-12")), { from: "2026-12-01", until: "2026-12-31" });
});
