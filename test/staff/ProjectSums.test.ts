import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, String } from "effect";

import { Amount } from "#domain/Amount";
import { BillableId, ProjectTaskId, TimeEntryId } from "#domain/Ids";
import type { ProjectTerms, ProjectView } from "#domain/Projects";
import { CurrencyCode } from "#domain/Text";
import { hasBillable, minutesOf, sumsOf } from "#staff/pages/projects/Sums";

const now = DateTime.makeUnsafe("2026-12-23T10:00:00Z");
const idOf = (number: number) => `00000000-0000-7000-8000-${String.padStart(12, "0")(`${number}`)}`;
const cents = (value: number) => Amount.make(value);

const worked = (task: number, minutes: number, state: "billed" | "ended" | "running"): ProjectView["time"][number] => ({
  id: TimeEntryId.make(idOf(100 * task + minutes)),
  admin: null,
  taskId: ProjectTaskId.make(idOf(task)),
  startedAt: DateTime.subtract(now, { minutes }),
  endedAt: state === "running" ? null : now,
  billableId: state === "billed" ? BillableId.make(idOf(task)) : null,
});

const project = (terms: ProjectTerms, time: ProjectView["time"], billed = 0) => ({
  billing: {
    currency: { code: CurrencyCode.make("EUR"), decimals: 2 },
    rate: cents(4300),
    billed: cents(billed),
    items: 0,
    nextInvoiceOn: null,
    isPriceBilled: false,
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
        worked(3, 125, "ended"),
        worked(4, 80, "ended"),
        worked(5, 60, "ended"),
        worked(5, 24, "running"),
      ],
      9675,
    );
    const sums = sumsOf(hourly, now);
    assert.deepStrictEqual(sums, {
      billed: { minutes: 135, amount: cents(9675) },
      // The minutes of each task are rounded up to a hundredth of an hour, as they will be billed.
      unbilled: { minutes: 265, amount: cents(19_049) },
      running: { minutes: 24, amount: cents(1720) },
    });
    assert.strictEqual(minutesOf(sums), 424);
    assert.isTrue(hasBillable(hourly));
    assert.isFalse(hasBillable({ ...hourly, time: Array.filter(hourly.time, ({ endedAt }) => endedAt === null) }));
  });

  it("does not say what time costs that has no rate, and waits with a price until it is billed", () => {
    const time = [worked(1, 60, "ended")];
    const hourly = project({ _tag: "Hours", rate: null }, time);
    const unrated = { ...hourly, billing: { ...hourly.billing, rate: null } };
    assert.deepStrictEqual(sumsOf(unrated, now).unbilled, { minutes: 60, amount: null });
    const fixed = project({ _tag: "Fixed", amount: cents(49_000), invoicing: "done" }, time);
    assert.deepStrictEqual(sumsOf(fixed, now).unbilled, { minutes: 60, amount: cents(49_000) });
    assert.isFalse(hasBillable(fixed));
  });
});
