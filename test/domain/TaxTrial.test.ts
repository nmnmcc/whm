import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { Amount } from "#domain/Amount";
import { Rate } from "#domain/Rate";
import { taxation, type TaxRule } from "#domain/TaxRules";
import { buyers, paid } from "#domain/TaxTrial";
import { CountryCode } from "#domain/Text";

const [germany, france, japan] = [CountryCode.make("DE"), CountryCode.make("FR"), CountryCode.make("JP")];

const rule = (country: CountryCode, rate: number): TaxRule => ({
  level: 1,
  name: { en: "VAT" },
  country,
  area: null,
  rate: Rate.make(rate),
});

const taxes = taxation(
  [rule(germany, 19_000), rule(france, 20_000)],
  {
    companyAddress: { country: germany, area: "" },
    taxCompound: false,
    taxes: true,
    taxInclusive: true,
    taxPerLine: false,
  },
  { en: "Reverse charge" },
);

describe("A trial of the taxes", () => {
  it("says what each kind of customer pays for the same price", () => {
    const all = buyers(germany, [germany, france, japan]);
    assert.deepStrictEqual(
      Array.map(all, (buyer) => {
        const { policy, totals } = paid(taxes, buyer, Amount.make(1200));
        return [buyer.country, buyer.kind, policy.tax1.name.en, totals.subtotal, totals.tax1, totals.total];
      }),
      [
        [germany, "person", "VAT", 1008, 192, 1200],
        [france, "person", "VAT", 1000, 200, 1200],
        [france, "checked", "Reverse charge", 1008, 0, 1008],
        [france, "unchecked", "VAT", 1000, 200, 1200],
        [japan, "person", undefined, 1008, 0, 1008],
      ],
    );
  });
});
