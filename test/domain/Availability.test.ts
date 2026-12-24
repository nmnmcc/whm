import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime } from "effect";

import { availabilityOf, daysShown } from "#domain/Availability";
import type { Disturbance } from "#domain/NetworkIssues";

const at = (text: string) => DateTime.makeUnsafe(text);
const zone = DateTime.zoneMakeNamedUnsafe("Asia/Tokyo");
/** Noon in Tokyo. */
const now = DateTime.setZone(at("2025-04-10T03:00:00Z"), zone);

const between = (kind: Disturbance["kind"], startsAt: string, endsAt: string | null): Disturbance => ({
  kind,
  startsAt: at(startsAt),
  endsAt: endsAt === null ? null : at(endsAt),
});
/** The days on which something was, on the clocks of the reader. */
const troubled = (...disturbances: ReadonlyArray<Disturbance>) =>
  Array.flatMap(availabilityOf(disturbances, now).days, ({ day, state }) => (state === "fine" ? [] : [[day, state]]));
const percent = (...disturbances: ReadonlyArray<Disturbance>) => availabilityOf(disturbances, now).rate / 1000;

describe("The availability of a server", () => {
  it("is looked at for as many days as are shown, up to today", () => {
    const { days, rate } = availabilityOf([], now);
    assert.lengthOf(days, daysShown);
    assert.strictEqual(days[0]?.day, "2025-01-11");
    assert.strictEqual(days.at(-1)?.day, "2025-04-10");
    assert.strictEqual(rate, 100_000);
  });

  it("puts what was into the days of the reader, and ends a day at midnight", () => {
    // From eleven in the evening until midnight in Tokyo.
    assert.deepStrictEqual(troubled(between("outage", "2025-04-01T14:00:00Z", "2025-04-01T15:00:00Z")), [
      ["2025-04-01", "outage"],
    ]);
    assert.deepStrictEqual(troubled(between("outage", "2025-04-01T14:00:00Z", "2025-04-01T15:00:01Z")), [
      ["2025-04-01", "outage"],
      ["2025-04-02", "outage"],
    ]);
    assert.deepStrictEqual(troubled(between("outage", "2025-04-09T14:00:00Z", null)), [
      ["2025-04-09", "outage"],
      ["2025-04-10", "outage"],
    ]);
  });

  it("counts outages, but no planned work", () => {
    const work = between("maintenance", "2025-04-01T00:00:00Z", "2025-04-03T00:00:00Z");
    assert.strictEqual(percent(work), 100);
    assert.deepStrictEqual(troubled(work, between("outage", "2025-04-02T00:00:00Z", "2025-04-02T01:00:00Z")), [
      ["2025-04-01", "maintenance"],
      ["2025-04-02", "outage"],
      ["2025-04-03", "maintenance"],
    ]);
  });

  it("counts what was at the same time once, and only what was within the days", () => {
    const day = between("outage", "2025-04-01T00:00:00Z", "2025-04-02T00:00:00Z");
    const within = between("outage", "2025-04-01T06:00:00Z", "2025-04-01T08:00:00Z");
    const one = percent(day);
    assert.approximately(one, 98.88, 0.005);
    assert.strictEqual(percent(day, within), one);
    assert.strictEqual(percent(day, between("outage", "2024-12-01T00:00:00Z", "2025-01-10T15:00:00Z")), one);
  });

  it("is never whole after an outage, however short", () => {
    assert.strictEqual(percent(between("outage", "2025-04-01T00:00:00Z", "2025-04-01T00:00:10Z")), 99.99);
  });
});
