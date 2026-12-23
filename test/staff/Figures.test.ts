import { assert, describe, it } from "@effect/vitest";
import { Array, Option } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Currency } from "#domain/Money";
import type { Cell } from "#domain/Reports";
import { CurrencyCode } from "#domain/Text";
import { changeOf } from "#staff/Change";
import { isUpright, mostBars, picturesOf, type Row, sumsOf } from "#staff/pages/reports/Figures";

const euro: Currency = { code: CurrencyCode.make("EUR"), decimals: 2 };
const yen: Currency = { code: CurrencyCode.make("JPY"), decimals: 0 };

const month = (day: string): Cell => ({ _tag: "Month", value: CalendarDate.make(day) });
const text = (value: string): Cell => ({ _tag: "Text", value });
const count = (value: number): Cell => ({ _tag: "Count", value });
const money = (currency: Currency, amount: number): Cell => ({
  _tag: "Money",
  value: { currency, amount: Amount.Amount.make(amount) },
});

/** What came in within a month, of which nothing was paid back. */
const income = (day: string, currency: Currency, net: number): Row => [
  month(day),
  text(currency.code),
  count(1),
  money(currency, net),
  money(currency, 0),
  money(currency, 0),
  money(currency, net),
];

const rows = [
  income("2026-01-01", euro, 12_000),
  income("2026-01-01", yen, 500),
  income("2026-02-01", euro, -3_050),
  income("2026-02-01", yen, 0),
];

describe("The figures of a report", () => {
  it("are added up for each currency", () => {
    assert.deepStrictEqual(sumsOf("income", rows, "net"), [
      { currency: euro, value: 8_950 },
      { currency: yen, value: 500 },
    ]);
    assert.deepStrictEqual(sumsOf("income", rows, "payments"), [{ currency: null, value: 4 }]);
  });

  it("are drawn for each currency, with the months in their order", () => {
    const [euros, yens] = picturesOf("income", rows);
    assert.deepStrictEqual(euros?.series, [{ column: "net", values: [120, -30.5] }]);
    assert.deepStrictEqual(yens?.series, [{ column: "net", values: [500, 0] }]);
    assert.deepStrictEqual(euros?.categories, [month("2026-01-01"), month("2026-02-01")]);
    assert.isTrue(euros !== undefined && isUpright(euros));
  });

  it("are not drawn when one bar would stand alone", () => {
    assert.deepStrictEqual(picturesOf("income", Array.take(rows, 2)), []);
  });

  it("are drawn from the largest to the smallest, and not all of them", () => {
    const codes = Array.makeBy(mostBars + 2, (index): Row => [
      text(`CODE${index}`),
      text("EUR"),
      count(index),
      money(euro, index),
    ]);
    const [picture] = picturesOf("promotions", codes);
    assert.strictEqual(picture?.categories.length, mostBars);
    assert.isTrue(picture?.isCut);
  });

  it("are compared with what was before, if there was something", () => {
    assert.deepStrictEqual(
      Option.map(changeOf(150, 100), ({ isMore }) => isMore),
      Option.some(true),
    );
    assert.deepStrictEqual(
      Option.map(changeOf(50, 100), ({ isMore }) => isMore),
      Option.some(false),
    );
    assert.deepStrictEqual(changeOf(50, 0), Option.none());
  });
});
