/** The taxes of countries and their parts, as staff edit them, and which of them someone pays. */
import { Array, Option, Order, pipe, Predicate, Schema, String, Struct } from "effect";

import type { Address } from "./Address.ts";
import { memberStates } from "./EuropeanUnion.ts";
import { TaxRuleId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { Rate, zero } from "./Rate.ts";
import type { Settings } from "./Settings.ts";
import { isFree, type Level, type Policy } from "./Tax.ts";
import { type Confirmable, confirmed, read } from "./TaxId.ts";
import { CountryCode, Line } from "./Text.ts";
import { type Translated, TranslatedLine } from "./Translated.ts";

/** A place can have two taxes, such as one of the country and one of the province. */
export const TaxLevel = Schema.Literals([1, 2]);
export type TaxLevel = typeof TaxLevel.Type;

/** Whether someone publishes the rate of a place. */
export const canFollow = ({ area, country }: { readonly area: string | null; readonly country: string | null }) =>
  Predicate.isNull(area) && Array.some(memberStates, (state) => state === country);

/** Without a country or an area it is for any. On each level the most specific rule counts. */
export const TaxRuleInput = Schema.Struct({
  level: TaxLevel,
  name: TranslatedLine,
  country: Schema.NullOr(CountryCode),
  /** The area of an address, by its code where its country has a list of them. */
  area: Schema.NullOr(Line),
  rate: Rate,
  /** Whether the rate is changed as soon as the state changes its own. The rates of the European Union are published. */
  follows: Schema.Boolean,
}).check(
  fitting("area", "area_with_country", ({ country, area }) => Predicate.isNull(area) || Predicate.isNotNull(country)),
  fitting("follows", "whole_member_state", ({ area, country, follows }) => !follows || canFollow({ area, country })),
);
export type TaxRuleInput = typeof TaxRuleInput.Type;

export const TaxRuleView = Schema.Struct({ ...TaxRuleInput.fields, id: TaxRuleId });
export type TaxRuleView = typeof TaxRuleView.Type;

/** What rules for the European Union can be added: those of the states that have none, by the usual name of the tax. */
export const UnionProposal = Schema.Struct({ name: TranslatedLine, countries: Schema.Array(CountryCode) });
export const UnionRules = UnionProposal.mapFields(Struct.pick(["name"]));

/** What decides which taxes someone pays. */
export interface Taxed extends Confirmable {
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

/**
 * How the operator charges taxes: the rules, and what is set for all of them.
 * `reverseCharge` is what the law wants an invoice to say if its buyer owes
 * the tax.
 */
export const taxation = (
  all: ReadonlyArray<Rule>,
  {
    companyAddress,
    taxCompound: compound,
    taxes,
    taxInclusive,
    taxPerLine: perLine,
  }: Pick<Settings, "taxCompound" | "taxes" | "taxInclusive" | "taxPerLine"> & {
    /** Whose taxes prices contain, and whoever has no address pays. */
    readonly companyAddress: Pick<Address, "area" | "country"> | null;
  },
  reverseCharge: Translated,
) => {
  const rules = taxes ? all : [];
  const levelAt = (region: Region, wanted: TaxLevel): Level =>
    pipe(
      Array.filter(rules, ({ level }) => level === wanted),
      Array.filter(isFor(region)),
      specificFirst,
      Array.head,
      Option.match({ onNone: () => none, onSome: ({ name, rate }) => ({ name, rate }) }),
    );
  const home: Region = companyAddress ?? { country: null, area: "" };
  const at = (region: Region): Policy => {
    const levels = { tax1: levelAt(region, 1), tax2: levelAt(region, 2) };
    // Who pays nothing is charged net amounts, whatever the prices in the list contain.
    return { ...levels, compound, perLine, inclusive: taxInclusive && !isFree(levels), reverseCharge: false };
  };
  const exempt: Policy = { tax1: none, tax2: none, compound, perLine, inclusive: false, reverseCharge: false };
  const reversed: Policy = { ...exempt, tax1: { name: reverseCharge, rate: zero }, reverseCharge: true };
  const contained = taxInclusive ? at(home) : null;
  const isAbroad = (country: CountryCode) => home.country !== null && country !== home.country;

  /** Whether someone is a company in another country, with a number of another country, and so owes the tax there. */
  const isReversed = ({ address, ...who }: Taxed): boolean =>
    taxes &&
    Predicate.isNotNull(address) &&
    isAbroad(address.country) &&
    Option.exists(confirmed(who), ({ country }) => isAbroad(country));
  const policyFor = (who: Taxed): Policy =>
    isReversed(who) ? reversed : who.taxExempt ? exempt : at(who.address ?? home);

  return {
    /** The taxes of a company in another country, once its number is confirmed. */
    ofCompanyAbroad: taxes ? reversed : exempt,
    /** The taxes that prices contain, if they do: those of the country of the operator, where the prices were made. */
    contained,
    /** The taxes someone pays. */
    policyFor,
    /** Whether someone pays taxes only because nobody has confirmed their number yet. */
    awaits: (who: Taxed): boolean => {
      const number = read(who.taxId);
      const confirmedTaxId = Option.getOrNull(Option.map(number, ({ text }) => text));
      return !isFree(policyFor(who)) && isReversed({ ...who, confirmedTaxId });
    },
    /** What comes off the prices for someone who pays nothing of what they contain. */
    reliefFor: (policy: Policy): Policy | null => (isFree(policy) ? contained : null),
  };
};
export type Taxation = ReturnType<typeof taxation>;
