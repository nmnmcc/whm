import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import { Amount } from "#domain/Amount";
import { charged } from "#domain/Discount";
import * as Rate from "#domain/Rate";
import { taxation, type Taxed, TaxRuleInput } from "#domain/TaxRules";
import { CountryCode } from "#domain/Text";

const rule = (name: string, percent: number, country: string | null, area: string | null = null, level: 1 | 2 = 1) => ({
  level,
  name: { en: name },
  country: country === null ? null : CountryCode.make(country),
  area,
  rate: Rate.Rate.make(percent * 1000),
});

const rules = [
  rule("Anywhere", 5, null),
  rule("USt.", 19, "DE"),
  rule("GST", 5, "CA"),
  rule("QST", 10, "CA", "QC", 2),
  rule("None of it", 0, "ES", "GC"),
  rule("IVA", 21, "ES"),
];

const region = (country: string, area = "") => ({ country: CountryCode.make(country), area });

const usual = { companyAddress: region("DE"), taxCompound: false, taxes: true, taxInclusive: true, taxPerLine: false };
const reverseCharge = { en: "Reverse charge" };

const at = (country: string, area = ""): Taxed => ({
  address: region(country, area),
  taxExempt: false,
  taxId: "",
  confirmedTaxId: null,
});

const namesFor = (who: Taxed, settings = usual) => {
  const { tax1, tax2 } = taxation(rules, settings, reverseCharge).policyFor(who);
  return [tax1.name.en, tax2.name.en];
};

describe("The taxes someone pays", () => {
  it("are on each level those of the rule that says most about their place", () => {
    assert.deepStrictEqual(namesFor(at("JP")), ["Anywhere", undefined]);
    assert.deepStrictEqual(namesFor(at("CA", "ON")), ["GST", undefined]);
    assert.deepStrictEqual(namesFor(at("CA", "qc")), ["GST", "QST"]);
    assert.deepStrictEqual(namesFor(at("ES", "GC")), ["None of it", undefined]);
    assert.deepStrictEqual(namesFor({ ...at("DE"), taxExempt: true }), [undefined, undefined]);
  });

  it("are those at the address of the operator as long as their place is not known", () => {
    const nowhere = { ...at("DE"), address: null };
    assert.deepStrictEqual(namesFor(nowhere), ["USt.", undefined]);
    assert.deepStrictEqual(namesFor(nowhere, { ...usual, companyAddress: region("FR") }), ["Anywhere", undefined]);
    assert.deepStrictEqual(namesFor(nowhere, { ...usual, companyAddress: region("CA", "QC") }), ["GST", "QST"]);
  });
});

const company = (country: string, taxId: string): Taxed => ({ ...at(country), taxId, confirmedTaxId: taxId });
const policyOf = (who: Taxed, settings = usual) => taxation(rules, settings, reverseCharge).policyFor(who);
const abroad = (settings = usual) => taxation(rules, settings, reverseCharge).ofCompanyAbroad;

describe("Whoever is a company in another country", () => {
  it("owes the tax there, which the invoice says", () => {
    assert.deepStrictEqual(policyOf(company("ES", "ESB12345678")), {
      tax1: { name: reverseCharge, rate: Rate.zero },
      tax2: { name: {}, rate: Rate.zero },
      compound: false,
      perLine: false,
      inclusive: false,
      reverseCharge: true,
    });
    assert.isTrue(policyOf({ ...company("ES", "ESB12345678"), taxExempt: true }).reverseCharge);
  });

  it("is any company of which that is confirmed, wherever it is", () => {
    const untaxed = { ...usual, taxes: false };
    const spanish = company("ES", "ESB12345678");
    assert.deepStrictEqual(abroad(), policyOf(spanish));
    assert.deepStrictEqual(abroad(untaxed), policyOf(spanish, untaxed));
  });

  it("pays it here if the company or its number is from here, or if its number is not confirmed", () => {
    const spanish = company("ES", "ESB12345678");
    assert.deepStrictEqual(
      Array.map(
        [
          company("DE", "DE123456789"),
          company("DE", "ESB12345678"),
          company("ES", "DE123456789"),
          { ...spanish, taxId: "ESB12345679" },
          { ...spanish, confirmedTaxId: null },
          { ...spanish, address: null },
        ],
        (who) => policyOf(who).reverseCharge,
      ),
      Array.makeBy(6, () => false),
    );
    assert.isFalse(policyOf(spanish, { ...usual, taxes: false }).reverseCharge);
  });

  it("awaits that only as long as it pays taxes because of it", () => {
    const { awaits } = taxation(rules, usual, reverseCharge);
    const spanish = { ...at("ES"), taxId: "ESB12345678" };
    assert.deepStrictEqual(
      Array.map(
        [
          spanish,
          { ...spanish, confirmedTaxId: "ESB12345678" },
          { ...spanish, taxExempt: true },
          { ...at("DE"), taxId: "DE123456789" },
        ],
        awaits,
      ),
      [true, false, false, false],
    );
  });
});

/** What someone pays of 11.90, and whether that contains taxes. */
const chargedTo = (who: Taxed, settings = usual, what = { taxable: true }) => {
  const { policyFor, reliefFor } = taxation(rules, settings, reverseCharge);
  const policy = policyFor(who);
  const terms = { discount: Rate.zero, relief: reliefFor(policy) };
  return [charged(Amount.make(1190), terms, what), policy.inclusive];
};

describe("A price that contains the tax of the operator's country", () => {
  it("is charged without it to whoever pays none, and as it is to all others", () => {
    assert.deepStrictEqual(chargedTo(at("DE")), [1190, true]);
    assert.deepStrictEqual(chargedTo(at("ES")), [1190, true]);
    assert.deepStrictEqual(chargedTo(at("ES", "GC")), [1000, false]);
    assert.deepStrictEqual(chargedTo({ ...at("DE"), taxExempt: true }), [1000, false]);
  });

  it("contains none if taxes are added to it, or if the thing is not taxed", () => {
    const exempt = { ...at("DE"), taxExempt: true };
    assert.deepStrictEqual(chargedTo(exempt, { ...usual, taxInclusive: false }), [1190, false]);
    assert.deepStrictEqual(chargedTo(exempt, usual, { taxable: false }), [1190, false]);
  });

  it("loses both taxes, the second of which may be charged on the first", () => {
    const both = [rule("GST", 5, "CA"), rule("QST", 10, "CA", null, 2)];
    const net = (taxCompound: boolean) => {
      const settings = { ...usual, companyAddress: region("CA"), taxCompound };
      const { policyFor, reliefFor } = taxation(both, settings, reverseCharge);
      const relief = reliefFor(policyFor({ ...at("CA"), taxExempt: true }));
      return charged(Amount.make(11_550), { discount: Rate.zero, relief }, { taxable: true });
    };
    assert.deepStrictEqual(Array.map([true, false], net), [10_000, 10_043]);
  });
});

const isAccepted = (place: Pick<TaxRuleInput, "area" | "country">, state = "ES") =>
  Option.isSome(
    Schema.decodeOption(TaxRuleInput)({
      level: 1,
      name: { en: "VAT" },
      source: { _tag: "Published", country: state },
      ...place,
    }),
  );

describe("A rule that follows a published rate", () => {
  it("is for everything but a part of a country, with the rate of any member state of the European Union", () => {
    const spain = CountryCode.make("ES");
    const whole = { country: spain, area: null };
    assert.isTrue(isAccepted(whole));
    assert.isTrue(isAccepted(whole, "DE"));
    assert.isTrue(isAccepted({ country: null, area: null }));
    assert.isFalse(isAccepted({ country: spain, area: "GC" }));
    assert.isFalse(isAccepted(whole, "JP"));
  });
});
