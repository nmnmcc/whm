import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, String } from "effect";

import { Amount } from "#domain/Amount";
import { BillableId, ProjectTaskId, TimeEntryId } from "#domain/Ids";
import type { ProjectTerms, ProjectView, TimeState } from "#domain/Projects";
import { Rate } from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import { amountsIn, billableIn, minutesOf, sumsOf } from "#staff/pages/projects/Sums";

const now = DateTime.makeUnsafe("2026-12-23T10:00:00Z");
const idOf = (number: number) => `00000000-0000-7000-8000-${String.padStart(12, "0")(`${number}`)}`;
const cents = (value: number) => Amount.make(value);

const worked = (task: number, minutes: number, state: TimeState): ProjectView["time"][number] => ({
  id: TimeEntryId.make(idOf(100 * task + minutes)),
  admin: null,
  taskId: ProjectTaskId.make(idOf(task)),
  span:
    state === "running"
      ? { _tag: "Running", startedAt: DateTime.subtract(now, { minutes }) }
      : { _tag: "Clock", startedAt: DateTime.subtract(now, { minutes }), endedAt: now },
  note: "",
  isCharged: state !== "free",
  billed: state === "billed" ? { billableId: BillableId.make(idOf(task)), amount: cents(100 * minutes) } : null,
});

const none = { name: {}, rate: Rate.make(0) };
const untaxed = { tax1: none, tax2: none, compound: false, inclusive: false, perLine: false, reverseCharge: false };

const project = (terms: ProjectTerms, time: ProjectView["time"], billed = 0) => ({
  billing: {
    currency: { code: CurrencyCode.make("EUR"), decimals: 2 },
    rate: cents(4300),
    billed: cents(billed),
    items: 0,
    nextInvoiceOn: null,
    isPriceBilled: false,
    taxes: untaxed,
  },
  costs: { terms, hours: 8 },
  time,
});

describe("What a project comes to", () => {
  it("tells what was billed from what waits, and from a timer that runs", () => {
    const hourly = project(
      { _tag: "Hours", rate: null },
      [
        worked(1, 45, "billed"),
        worked(2, 90, "billed"),
        worked(3, 125, "unbilled"),
        worked(4, 80, "unbilled"),
        worked(5, 60, "unbilled"),
        worked(5, 24, "running"),
        worked(5, 30, "free"),
      ],
      9675,
    );
    const sums = sumsOf(hourly, now);
    assert.deepStrictEqual(sums, {
      billed: { minutes: 135, amount: cents(9675) },
      // The minutes of each task are rounded up to a hundredth of an hour, as they will be billed.
      unbilled: { minutes: 265, amount: cents(19_049) },
      running: { minutes: 24, amount: cents(1720) },
      free: 30,
    });
    assert.strictEqual(minutesOf(sums), 454);
    assert.deepStrictEqual(Array.map(billableIn(hourly), Array.length), [1, 1, 1]);
    const later = { ...hourly, time: Array.filter(hourly.time, ({ span }) => span._tag === "Running") };
    assert.deepStrictEqual(billableIn(later), []);
  });

  it("does not say what time costs that has no rate, and waits with a price until it is billed", () => {
    const time = [worked(1, 60, "unbilled")];
    const hourly = project({ _tag: "Hours", rate: null }, time);
    const unrated = { ...hourly, billing: { ...hourly.billing, rate: null } };
    assert.deepStrictEqual(sumsOf(unrated, now).unbilled, { minutes: 60, amount: null });
    const fixed = project({ _tag: "Fixed", amount: cents(49_000), invoicing: "done" }, time);
    assert.deepStrictEqual(sumsOf(fixed, now).unbilled, { minutes: 60, amount: cents(49_000) });
    assert.deepStrictEqual(billableIn(fixed), []);
  });

  it("shares what a task comes to among its entries, so that they add up to it", () => {
    const time = [worked(1, 10, "unbilled"), worked(1, 11, "unbilled"), worked(1, 12, "billed"), worked(1, 13, "free")];
    const amounts = amountsIn(project({ _tag: "Hours", rate: null }, time), now);
    assert.deepStrictEqual(
      Array.map(time, ({ id }) => amounts[id]),
      // 21 minutes are 0.35 hours, which cost 15.05.
      [cents(717), cents(788), cents(1200), undefined],
    );
  });
});
