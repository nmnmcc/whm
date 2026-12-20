/** The taxes of countries and their parts, as staff edit them, and which of them someone pays. */
import { Array, Option, Order, pipe, Predicate, Schema, String } from "effect";

import type { Address } from "./Address.ts";
import { TaxRuleId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { Rate, zero } from "./Rate.ts";
import type { Settings } from "./Settings.ts";
import { isFree, type Level, type Policy } from "./Tax.ts";
import { CountryCode, Line } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

/** A place can have two taxes, such as one of the country and one of the province. */
export const TaxLevel = Schema.Literals([1, 2]);
export type TaxLevel = typeof TaxLevel.Type;

/** Without a country or an area it is for any. On each level the most specific rule counts. */
export const TaxRuleInput = Schema.Struct({
  level: TaxLevel,
  name: TranslatedLine,
  country: Schema.NullOr(CountryCode),
  /** The area of an address: its ISO 3166-2 code if it has one. */
  area: Schema.NullOr(Line),
  rate: Rate,
}).check(
  fitting("area", "area_with_country", ({ country, area }) => Predicate.isNull(area) || Predicate.isNotNull(country)),
);
export type TaxRuleInput = typeof TaxRuleInput.Type;

export const TaxRuleView = Schema.Struct({ ...TaxRuleInput.fields, id: TaxRuleId });
export type TaxRuleView = typeof TaxRuleView.Type;

/** What decides which taxes someone pays. */
export interface Taxed {
  /** As long as it is not known, they count as someone in the country of the operator. */
  readonly address: Pick<Address, "area" | "country"> | null;
  readonly taxExempt: boolean;
}

interface Region {
  readonly country: CountryCode | null;
  readonly area: string;
}

type Rule = Omit<TaxRuleView, "id">;

const isFor =
  ({ area, country }: Region) =>
  (rule: Rule): boolean =>
    (Predicate.isNull(rule.country) || rule.country === country) &&
    (Predicate.isNull(rule.area) || String.toLowerCase(rule.area) === String.toLowerCase(area));

/** Puts a rule for an area before one for its country, and that before one for everywhere. */
const specificFirst: (rules: ReadonlyArray<Rule>) => ReadonlyArray<Rule> = Array.sortBy(
  Order.mapInput(Order.Boolean, ({ area }: Rule) => Predicate.isNull(area)),
  Order.mapInput(Order.Boolean, ({ country }: Rule) => Predicate.isNull(country)),
);

const none: Level = { name: {}, rate: zero };

/** How the operator charges taxes: the rules, and what is set for all of them. */
export const taxation = (
  rules: ReadonlyArray<Rule>,
  {
    companyCountry,
    taxCompound: compound,
    taxInclusive,
    taxPerLine: perLine,
  }: Pick<Settings, "companyCountry" | "taxCompound" | "taxInclusive" | "taxPerLine">,
) => {
  const levelAt = (region: Region, wanted: TaxLevel): Level =>
    pipe(
      Array.filter(rules, ({ level }) => level === wanted),
      Array.filter(isFor(region)),
      specificFirst,
      Array.head,
      Option.match({ onNone: () => none, onSome: ({ name, rate }) => ({ name, rate }) }),
    );
  const home: Region = { country: companyCountry, area: "" };
  const at = (region: Region): Policy => {
    const levels = { tax1: levelAt(region, 1), tax2: levelAt(region, 2) };
    // Who pays nothing is charged net amounts, whatever the prices in the list contain.
    return { ...levels, compound, perLine, inclusive: taxInclusive && !isFree(levels) };
  };
  const exempt: Policy = { tax1: none, tax2: none, compound, perLine, inclusive: false };
  const contained = taxInclusive ? at(home) : null;
  return {
    /** The taxes that prices contain, if they do: those of the country of the operator, where the prices were made. */
    contained,
    /** The taxes someone pays. */
    policyFor: ({ address, taxExempt }: Taxed): Policy => (taxExempt ? exempt : at(address ?? home)),
    /** What comes off the prices for someone who pays nothing of what they contain. */
    reliefFor: (policy: Policy): Policy | null => (isFree(policy) ? contained : null),
  };
};
export type Taxation = ReturnType<typeof taxation>;
