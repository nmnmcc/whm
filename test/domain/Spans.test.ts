import { assert, describe, it } from "@effect/vitest";

import { CalendarDate } from "#domain/CalendarDate";
import { before, usualSpans } from "#domain/Spans";

const span = (from: string, until: string) => ({ from: CalendarDate.make(from), until: CalendarDate.make(until) });

describe("The usual spans", () => {
  it("end today, but for the month that is over", () => {
    assert.deepStrictEqual(usualSpans(CalendarDate.make("2026-02-28")), {
      this_month: span("2026-02-01", "2026-02-28"),
      last_month: span("2026-01-01", "2026-01-31"),
      this_quarter: span("2026-01-01", "2026-02-28"),
      this_year: span("2026-01-01", "2026-02-28"),
      twelve_months: span("2025-03-01", "2026-02-28"),
    });
    assert.deepStrictEqual(usualSpans(CalendarDate.make("2026-01-05")).last_month, span("2025-12-01", "2025-12-31"));
  });
});

describe("The time before a span", () => {
  it("has as many months, whole ones for whole ones", () => {
    assert.deepStrictEqual(before(span("2026-03-01", "2026-03-31")), span("2026-02-01", "2026-02-28"));
    assert.deepStrictEqual(before(span("2026-01-01", "2026-12-31")), span("2025-01-01", "2025-12-31"));
    assert.deepStrictEqual(before(span("2026-10-01", "2026-12-21")), span("2026-07-01", "2026-09-21"));
  });

  it("ends with a month that is shorter", () => {
    assert.deepStrictEqual(before(span("2026-03-01", "2026-03-30")), span("2026-02-01", "2026-02-28"));
  });

  it("has as many days if the span begins within a month", () => {
    assert.deepStrictEqual(before(span("2026-12-10", "2026-12-10")), span("2026-12-09", "2026-12-09"));
    assert.deepStrictEqual(before(span("2026-12-08", "2026-12-14")), span("2026-12-01", "2026-12-07"));
  });
});
