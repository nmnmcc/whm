import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarEventInput, CalendarWindow, movedTo, occurrence, type Repetition } from "#domain/Calendar";
import * as CalendarDate from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import * as Cycle from "#domain/Cycle";
import * as Proration from "#domain/Proration";

const between = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const Price = between(0, 10_000_000).pipe(Schema.brand("Amount"));
const DayOfMonth = between(1, 31);
const epoch = CalendarDate.CalendarDate.make("2020-01-01");
const Offset = between(0, 20_000);

const on = (text: string) => CalendarDate.CalendarDate.make(text);

describe("CalendarDate", () => {
  it("does not know days that do not exist", () => {
    const is = Schema.is(CalendarDate.CalendarDate);
    assert.isTrue(is("2024-02-29"));
    assert.isFalse(is("2023-02-29"));
    assert.isFalse(is("2023-2-9"));
    assert.isFalse(is("2023-13-01"));
  });

  it("keeps the day of an anniversary", () => {
    const february = CalendarDate.addMonths(on("2025-01-31"), 1, 31);
    assert.strictEqual(february, "2025-02-28");
    assert.strictEqual(CalendarDate.addMonths(february, 1, 31), "2025-03-31");
    assert.strictEqual(CalendarDate.addMonths(on("2025-03-31"), -1, 31), "2025-02-28");
  });

  it("begins a week with the day with which it begins somewhere", () => {
    // It is a Wednesday.
    const starts = Array.map([0, 1, 3, 4, 6], (first) => CalendarDate.startOfWeek(on("2026-12-23"), first));
    assert.deepStrictEqual(starts, ["2026-12-20", "2026-12-21", "2026-12-23", "2026-12-17", "2026-12-19"]);
  });

  it.effect.prop("counts the days it adds", [Offset, between(-5000, 5000)], ([offset, days]) =>
    Effect.sync(() => {
      const start = CalendarDate.addDays(epoch, offset);
      assert.strictEqual(CalendarDate.daysUntil(start, CalendarDate.addDays(start, days)), days);
    }),
  );
});

describe("Proration", () => {
  it.effect.prop(
    "charges the whole price for the whole period and nothing after it",
    [Price, Offset, DayOfMonth, Cycle.Recurring],
    ([price, offset, anchor, cycle]) =>
      Effect.sync(() => {
        const end = CalendarDate.addMonths(CalendarDate.addDays(epoch, offset), 0, anchor);
        const period = { start: CalendarDate.addMonths(end, -Cycle.monthsOf(cycle), anchor), end };
        assert.strictEqual(Proration.since(price, period, period.start), price);
        assert.strictEqual(Proration.since(price, period, end), 0);
        assert.strictEqual(Proration.remaining(price, cycle, end, anchor, period.start), price);
        const earlier = CalendarDate.addMonths(period.start, -Cycle.monthsOf(cycle), anchor);
        assert.strictEqual(Proration.remaining(price, cycle, end, anchor, earlier), price * 2);
      }),
  );

  it.effect.prop(
    "bills everyone on the same day",
    [Price, Offset, DayOfMonth, Cycle.Recurring, between(0, 31)],
    ([price, offset, billingDay, cycle, chargeNext]) =>
      Effect.sync(() => {
        const start = CalendarDate.addDays(epoch, offset);
        const { amount, period } = Proration.first(price, cycle, start, billingDay, chargeNext);
        assert.strictEqual(period.start, start);
        assert.strictEqual(period.end, CalendarDate.addMonths(period.end, 0, billingDay));
        assert.isAtLeast(Cycle.daysOf(period), Math.min(chargeNext, 28));
        assert.isTrue(amount >= 0 && amount <= price * 2);
      }),
  );

  it("charges the days until the billing day", () => {
    const price = Amount.Amount.make(3100);
    assert.deepStrictEqual(Proration.first(price, "monthly", on("2025-01-22"), 1, 0), {
      amount: Amount.Amount.make(1000),
      period: { start: on("2025-01-22"), end: on("2025-02-01") },
      shares: [{ price, days: 10, of: 31, amount: Amount.Amount.make(1000) }],
    });
    assert.deepStrictEqual(Proration.first(price, "monthly", on("2025-01-22"), 1, 14), {
      amount: Amount.Amount.make(4100),
      period: { start: on("2025-01-22"), end: on("2025-03-01") },
      shares: [
        { price, days: 10, of: 31, amount: Amount.Amount.make(1000) },
        { price, days: 28, of: 28, amount: price },
      ],
    });
  });

  it("charges the days until another due day, which is at most one cycle away", () => {
    const days = ["2025-01-31", "2025-02-01", "2025-02-28", "2025-03-01"];
    const parts = Array.map(days, (day) =>
      Proration.until(Amount.Amount.make(2800), "monthly", on("2025-01-31"), 31, on(day)),
    );
    assert.deepStrictEqual(Array.map(parts, Option.map(Struct.get("amount"))), [
      Option.none(),
      Option.some(Amount.Amount.make(100)),
      Option.some(Amount.Amount.make(2800)),
      Option.none(),
    ]);
  });

  it("goes on from a day that was moved, but keeps to the last day of short months", () => {
    const next = (day: string, anchor: number) => Cycle.next("monthly", on(day), anchor);
    assert.deepStrictEqual(next("2025-02-28", 31), Option.some(on("2025-03-31")));
    assert.deepStrictEqual(next("2025-02-27", 31), Option.some(on("2025-03-27")));
    assert.deepStrictEqual(next("2025-03-01", 15), Option.some(on("2025-04-01")));
  });

  it("has a following due date only if it recurs", () => {
    assert.deepStrictEqual(
      Array.getSomes(Array.map(Cycle.Cycle.literals, (cycle) => Cycle.next(cycle, on("2024-02-29"), 29))),
      Array.map(["2024-03-29", "2024-05-29", "2024-08-29", "2025-02-28", "2026-02-28", "2027-02-28"], on),
    );
  });
});

/** The days from one to another on which something takes place. */
const daysOf = (
  course: { startsOn: string; endsOn?: string; repeats?: Repetition; until?: string },
  from: string,
  length: number,
) => {
  const { endsOn, repeats = null, startsOn, until } = course;
  const whole = {
    startsOn: on(startsOn),
    endsOn: on(endsOn ?? startsOn),
    repeats,
    until: until === undefined ? null : on(until),
  };
  return Array.filter(
    Array.makeBy(length, (index) => CalendarDate.addDays(on(from), index)),
    (one) => Option.isSome(occurrence(whole, one)),
  );
};

const isEvent = Schema.is(CalendarEventInput);
const isRight = (values: Partial<typeof CalendarEventInput.Encoded>) =>
  isEvent({
    title: "Meeting",
    text: "",
    startsOn: "2026-01-05",
    endsOn: "2026-01-05",
    startsAt: null,
    endsAt: null,
    repeats: null,
    until: null,
    serverId: null,
    publish: null,
    ...values,
  });

/** When something is, by its days and the times on them. */
const at = (from: string, startsAt: string | null, until: string, endsAt: string | null) => ({
  startsOn: on(from),
  startsAt: startsAt === null ? null : ClockTime.make(startsAt),
  endsOn: on(until),
  endsAt: endsAt === null ? null : ClockTime.make(endsAt),
});

describe("An event that is moved", () => {
  it("takes as long as before", () => {
    const evening = at("2026-01-05", "21:00", "2026-01-06", "01:30");
    assert.deepStrictEqual(
      movedTo(evening, on("2026-01-09"), ClockTime.make("08:15")),
      at("2026-01-09", "08:15", "2026-01-09", "12:45"),
    );
    // What ends at midnight ends on the next day.
    assert.deepStrictEqual(
      movedTo(at("2026-01-05", "09:00", "2026-01-05", "10:00"), on("2026-01-05"), ClockTime.make("23:00")),
      at("2026-01-05", "23:00", "2026-01-06", "00:00"),
    );
  });

  it("stays without an end or a time if it has none", () => {
    assert.deepStrictEqual(
      movedTo(at("2026-01-05", "09:00", "2026-01-05", null), on("2026-01-07"), ClockTime.make("10:00")),
      at("2026-01-07", "10:00", "2026-01-07", null),
    );
    assert.deepStrictEqual(
      movedTo(at("2026-01-30", null, "2026-02-01", null), on("2026-02-27"), null),
      at("2026-02-27", null, "2026-03-01", null),
    );
  });
});

describe("An event that is published", () => {
  const serverId = "0190b5f0-7f6e-7cc3-9b1a-0f3e9c1d2a4b";
  const publish = { isMailed: true };

  it("is done once at a server, and says something", () => {
    assert.isTrue(isRight({ text: "New disks", serverId, publish }));
    assert.isFalse(isRight({ text: " ", serverId, publish }));
    assert.isFalse(isRight({ text: "New disks", serverId: null, publish }));
    assert.isFalse(isRight({ text: "New disks", serverId, publish, repeats: "weekly" }));
    assert.isTrue(isRight({ serverId, repeats: "weekly" }));
  });
});

describe("An event", () => {
  it("takes place on all its days, and not beside them", () => {
    assert.deepStrictEqual(daysOf({ startsOn: "2026-02-27", endsOn: "2026-03-01" }, "2026-02-20", 20), [
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
  });

  it("comes again until its last day", () => {
    assert.deepStrictEqual(
      daysOf({ startsOn: "2026-01-05", repeats: "weekly", until: "2026-01-20" }, "2026-01-01", 42),
      ["2026-01-05", "2026-01-12", "2026-01-19"],
    );
    assert.deepStrictEqual(daysOf({ startsOn: "2026-01-05", repeats: "fortnightly" }, "2030-07-01", 28), [
      "2030-07-01",
      "2030-07-15",
    ]);
    // What has begun by the last day still takes place on all its days.
    assert.deepStrictEqual(
      daysOf(
        { startsOn: "2026-01-05", endsOn: "2026-01-07", repeats: "weekly", until: "2026-01-12" },
        "2026-01-11",
        20,
      ),
      ["2026-01-12", "2026-01-13", "2026-01-14"],
    );
  });

  it("at the end of a month stays there", () => {
    assert.deepStrictEqual(daysOf({ startsOn: "2025-12-31", repeats: "monthly" }, "2026-02-20", 42), [
      "2026-02-28",
      "2026-03-31",
    ]);
    assert.deepStrictEqual(daysOf({ startsOn: "2025-11-30", repeats: "quarterly" }, "2026-02-20", 42), ["2026-02-28"]);
    assert.deepStrictEqual(daysOf({ startsOn: "2024-02-29", repeats: "yearly" }, "2027-02-15", 42), ["2027-02-28"]);
    assert.deepStrictEqual(daysOf({ startsOn: "2024-02-29", repeats: "yearly" }, "2028-02-15", 42), ["2028-02-29"]);
  });

  it("is on from the year before over New Year", () => {
    assert.deepStrictEqual(
      daysOf({ startsOn: "2024-12-30", endsOn: "2025-01-02", repeats: "yearly" }, "2026-01-01", 10),
      ["2026-01-01", "2026-01-02"],
    );
  });

  it("ends after its beginning", () => {
    assert.isTrue(isRight({}));
    assert.isTrue(isRight({ startsAt: "09:00" }));
    assert.isTrue(isRight({ startsAt: "09:00", endsAt: "10:30" }));
    assert.isTrue(isRight({ startsAt: "22:00", endsOn: "2026-01-06", endsAt: "02:00" }));
    assert.isFalse(isRight({ startsAt: "10:30", endsAt: "09:00" }));
    assert.isFalse(isRight({ endsAt: "09:00" }));
    assert.isFalse(isRight({ startsAt: "24:00" }));
    assert.isFalse(isRight({ endsOn: "2026-01-04" }));
    assert.isFalse(isRight({ repeats: "daily", until: "2026-01-04" }));
  });

  it("is shown for six weeks at most", () => {
    const isWindow = Schema.is(CalendarWindow);
    assert.isTrue(isWindow({ from: "2026-01-01", to: "2026-02-11" }));
    assert.isFalse(isWindow({ from: "2026-01-01", to: "2026-02-12" }));
    assert.isFalse(isWindow({ from: "2026-01-02", to: "2026-01-01" }));
  });
});
