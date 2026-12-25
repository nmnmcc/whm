import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Schema, String } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";
import { CountryCode, CurrencyCode, HostName } from "#domain/Text";
import * as Format from "#localization/Format";
import { accepted, languageFor, regionFor } from "#localization/Negotiation";

const formatFor = (language: Language, region: string | null = null) =>
  Format.make({
    language,
    region: region === null ? null : CountryCode.make(region),
    timeZone: DateTime.zoneMakeNamedUnsafe("Asia/Tokyo"),
  });

const money = (amount: number, code: string, decimals: number) => ({
  amount: Amount.Amount.make(amount),
  currency: { code: CurrencyCode.make(code), decimals },
});

/** Spaces of all widths read alike. */
const plain = (text: string) => String.replaceAll(/\s/gu, " ")(text);

describe("Format", () => {
  it("writes the size of a file", () => {
    const sizes = [1, 2000, 1024 ** 2, 1.5 * 1024 ** 2, 8 * 1024 ** 2];
    assert.deepStrictEqual(
      Array.map(sizes, (size) => plain(formatFor("de").fileSize(size))),
      ["1 kB", "2 kB", "1 MB", "1,5 MB", "8 MB"],
    );
    assert.strictEqual(plain(formatFor("fr").fileSize(1.5 * 1024 ** 2)), "1,5 Mo");
  });

  it("writes hours of work with their minutes", () => {
    assert.deepStrictEqual(Array.map([0, 5, 424, 60_600], formatFor("de").worked), [
      "0:00",
      "0:05",
      "7:04",
      "1.010:00",
    ]);
  });

  it("reads some time however people write it down", () => {
    const { parseWorked } = formatFor("en");
    const quarter = [
      "1:15",
      "01:15",
      "1 h 15",
      "1h15min",
      "1 Std. 15 Min.",
      "75 min",
      "75分",
      "1時間15分",
      "1小时15分钟",
      "１：１５",
      "1.25",
    ];
    assert.deepStrictEqual(Array.dedupe(Array.map(quarter, parseWorked)), [Option.some(75)]);
    // A number alone counts hours, with the decimals of the reader.
    assert.deepStrictEqual(Array.map(["2", "2 h", "0,5 heures", "1.5"], formatFor("fr").parseWorked), [
      Option.some(120),
      Option.some(120),
      Option.some(30),
      Option.none(),
    ]);
    assert.deepStrictEqual(
      Array.map(["", "1:75", "soon", "1:", "h"], parseWorked),
      Array.makeBy(5, () => Option.none()),
    );
  });

  it("writes amounts as the reader does", () => {
    const told = Array.map(
      [formatFor("en", "IN"), formatFor("de"), formatFor("de", "CH"), formatFor("fr"), formatFor("pt-BR")],
      (format) => plain(format.money(money(1_234_567_50, "EUR", 2))),
    );
    assert.deepStrictEqual(told, [
      "€12,34,567.50",
      "1.234.567,50 €",
      "EUR 1'234'567.50",
      "1 234 567,50 €",
      "€ 1.234.567,50",
    ]);
  });

  it("writes amounts with the decimals of their currency", () => {
    assert.strictEqual(formatFor("ja").money(money(1500, "JPY", 0)), "￥1,500");
    assert.strictEqual(plain(formatFor("en").money(money(1_234_567, "KWD", 3))), "KWD 1,234.567");
  });

  it("keeps every digit of the greatest amounts", () => {
    assert.strictEqual(formatFor("en").amount(money(Number.MAX_SAFE_INTEGER, "EUR", 2)), "90071992547409.91");
  });

  it("writes periods with their last day", () => {
    const period = { start: CalendarDate.make("2027-01-01"), end: CalendarDate.make("2028-01-01") };
    const told = Array.map(Language.literals, (language) => plain(formatFor(language).period(period)));
    for (const text of told) {
      assert.include(text, "2027");
      assert.notInclude(text, "2028");
    }
  });

  it("names days of the week that follow each other", () => {
    // A Monday.
    const from = CalendarDate.make("2001-01-01");
    const week = { from, until: CalendarDate.make("2001-01-05") };
    assert.strictEqual(plain(formatFor("en").weekdays(week)), "Monday – Friday");
    assert.strictEqual(plain(formatFor("de").weekdays({ from, until: from })), "Montag");
  });

  it("says which time zone a moment is in", () => {
    const noon = DateTime.makeUnsafe("2027-03-01T03:00:00Z");
    assert.include(formatFor("ja").instantWithZone(noon), "12");
    assert.match(formatFor("en").instantWithZone(noon), /GMT\+9|UTC\+9|JST/u);
  });

  it("has moments in fields on the clocks of the reader, and reads them back", () => {
    const { localTime, parseLocalTime } = formatFor("en");
    const moment = DateTime.makeUnsafe("2026-01-11T22:30:00Z");
    assert.strictEqual(localTime(moment), "2026-01-12T07:30");
    assert.deepStrictEqual(parseLocalTime("2026-01-12T07:30"), Option.some(moment));
    assert.deepStrictEqual(parseLocalTime(""), Option.none());
  });

  it("shows domains in the script they were registered in", () => {
    assert.strictEqual(formatFor("de").host(HostName.make("xn--bcher-kva.example")), "bücher.example");
  });

  it("does not take the separator of groups for that of decimals", () => {
    const parsed = Array.map(
      [
        formatFor("de").parseAmount("1.234,50", 2),
        formatFor("de").parseAmount("12.50", 2),
        formatFor("en").parseAmount("1,234.50", 2),
        formatFor("en").parseAmount("12,50", 2),
        formatFor("fr").parseAmount("1 234,5", 2),
        formatFor("de", "CH").parseAmount("1'234.50", 2),
        formatFor("en", "IN").parseAmount("1,23,456", 2),
        formatFor("ja").parseAmount("１，２３４", 0),
      ],
      Option.getOrNull,
    );
    assert.deepStrictEqual<ReadonlyArray<number | null>>(parsed, [
      123_450,
      null,
      123_450,
      null,
      123_450,
      123_450,
      12_345_600,
      1234,
    ]);
  });

  const regions = [null, "US", "IN", "CH", "CA", "ZA", "BR", "PT", "HK", "JP", "AT", "SG", "EG"];
  it.effect.prop(
    "reads back what it writes, in every language and region",
    [Schema.Int.check(Schema.isBetween({ minimum: -1e12, maximum: 1e12 })), Schema.Literals([0, 2, 3])],
    ([amount, decimals]) =>
      Effect.sync(() => {
        for (const language of Language.literals) {
          for (const region of regions) {
            const format = formatFor(language, region);
            const written = format.amount(money(amount, "XTS", decimals));
            assert.deepStrictEqual(
              format.parseAmount(written, decimals),
              Option.some(Amount.Amount.make(amount)),
              `${language} ${region ?? ""} ${written}`,
            );
          }
        }
      }),
  );
});

describe("Negotiation", () => {
  it("finds the language that serves a reader best", () => {
    const served = Array.map(
      [
        "zh-TW,zh;q=0.9,en;q=0.8",
        "zh-HK",
        "zh-CN",
        "zh-SG",
        "pt-PT",
        "de-AT",
        "fr-CA,en;q=0.5",
        "ko, ja;q=0.5",
        "*",
        "",
      ],
      (header) => languageFor(accepted(header), "en"),
    );
    assert.deepStrictEqual(served, ["zh-Hant", "zh-Hant", "zh-Hans", "zh-Hans", "pt-BR", "de", "fr", "ja", "en", "en"]);
  });

  it("takes the region from the language that is shown", () => {
    assert.strictEqual(regionFor(accepted("zh-HK,en-GB;q=0.8"), "zh-Hant"), "HK");
    assert.strictEqual(regionFor(accepted("zh-HK,en-GB;q=0.8"), "en"), "GB");
    assert.isNull(regionFor(accepted("zh-HK,en-GB;q=0.8"), "de"));
    assert.isNull(regionFor(accepted("en"), "en"));
  });
});
