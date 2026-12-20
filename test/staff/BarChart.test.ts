import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { Wording } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { shared } from "#localization/catalogs/en/shared";
import * as Reader from "#localization/Words";
import { BarChart, isWorthDrawing, type Picture } from "#staff/BarChart";

const utc = DateTime.zoneMakeNamedUnsafe("UTC");
const openedAt = DateTime.makeUnsafe("2026-03-01T12:00:00Z");
const words: Wording = {
  ...Reader.make({ language: "en", region: null, timeZone: null }, { language: "en", timeZone: utc }, shared),
  openedAt,
  today: CalendarDate.ofInstant(DateTime.setZone(openedAt, utc)),
};

const valueOf = (from: string, value: number) => ({
  from: CalendarDate.CalendarDate.make(from),
  value,
  text: `${value} EUR`,
});

/** More was paid back in January than came in. */
const picture: Picture = {
  title: "Net income",
  step: "month",
  values: [valueOf("2025-12-01", 100), valueOf("2026-01-01", -50)],
};

const chartOf = (drawn: Picture) =>
  Html.component({
    name: "Chart",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: Schema.Never,
  }).make({ init: () => null, update: ($) => $.model, view: (h) => BarChart(h, words, drawn) });

/** What stands in a chart besides the numbers of its lines. */
const told = (step: Picture["step"], values: Picture["values"]) =>
  Effect.map(HtmlScene.make(chartOf({ title: "Orders", step, values }), {}), ({ root }) =>
    Array.filter(Array.map(Locator.all(root, Locator.tag("text")), Locator.textOf), (text) => !/^\d$/.test(text)),
  );

describe("A chart of steps", () => {
  it.effect("has bars up and down from zero, as high as their values", () =>
    Effect.gen(function* () {
      const { root } = yield* HtmlScene.make(chartOf(picture), {});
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
      const { root } = yield* HtmlScene.make(chartOf(picture), {});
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

  it.effect("names days by their month, and years by themselves", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* told("day", [valueOf("2026-02-28", 1), valueOf("2026-03-01", 2)]), [
        "28 Feb 2026: 1 EUR",
        "28",
        "1 Mar 2026: 2 EUR",
        "01",
        "Mar",
      ]);
      assert.deepStrictEqual(yield* told("year", [valueOf("2025-01-01", 1), valueOf("2026-01-01", 2)]), [
        "2025: 1 EUR",
        "2025",
        "",
        "2026: 2 EUR",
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
