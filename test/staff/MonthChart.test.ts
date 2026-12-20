import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { Wording } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { shared } from "#localization/catalogs/en/shared";
import * as Reader from "#localization/Words";
import { isWorthDrawing, MonthChart } from "#staff/pages/reports/MonthChart";

const utc = DateTime.zoneMakeNamedUnsafe("UTC");
const openedAt = DateTime.makeUnsafe("2026-03-01T12:00:00Z");
const words: Wording = {
  ...Reader.make({ language: "en", region: null, timeZone: null }, { language: "en", timeZone: utc }, shared),
  openedAt,
  today: CalendarDate.ofInstant(DateTime.setZone(openedAt, utc)),
  passwordLength: 12,
};

const valueOf = (month: string, value: number) => ({
  month: CalendarDate.CalendarDate.make(month),
  value,
  text: `${value} EUR`,
});

/** More was paid back in January than came in. */
const picture = { title: "Net income", values: [valueOf("2025-12-01", 100), valueOf("2026-01-01", -50)] };

const Chart = Html.component({
  name: "Chart",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
}).make({ init: () => null, update: ($) => $.model, view: (h) => MonthChart(h, words, picture) });

describe("A chart of months", () => {
  it.effect("has bars up and down from zero, as high as their values", () =>
    Effect.gen(function* () {
      const { root } = yield* HtmlScene.make(Chart, {});
      const bars = Array.map(Locator.all(root, Locator.className("chart-bar")), ({ attrs }) => [
        attrs?.["y"],
        attrs?.["height"],
      ]);
      // Four pixels of each are behind zero, where they are cut off.
      assert.deepStrictEqual(bars, [
        ["28", "110.67"],
        ["-4", "57.33"],
      ]);
    }),
  );

  it.effect("names itself, its lines and every month", () =>
    Effect.gen(function* () {
      const { root } = yield* HtmlScene.make(Chart, {});
      assert.strictEqual(Locator.all(root, HtmlLocator.role("img", { name: "Net income" })).length, 1);
      assert.deepStrictEqual(Array.map(Locator.all(root, Locator.tag("text")), Locator.textOf), [
        "-50",
        "0",
        "50",
        "100",
        "December 2025: 100 EUR",
        "Dec",
        "January 2026: -50 EUR",
        "Jan",
        "2026",
      ]);
    }),
  );

  it("is left out where there is nothing to compare", () => {
    assert.isTrue(isWorthDrawing(picture));
    assert.isFalse(isWorthDrawing({ ...picture, values: Array.take(picture.values, 1) }));
    assert.isFalse(isWorthDrawing({ ...picture, values: [valueOf("2026-01-01", 0), valueOf("2026-02-01", 0)] }));
  });
});
