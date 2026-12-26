/** The taxes of countries and their parts, as staff edit them, and which of them someone pays. */
import { Array, Option, Order, pipe, Predicate, Schema, String } from "effect";

import type { Address } from "./Address.ts";
import { memberStates } from "./EuropeanUnion.ts";
import { TaxRuleId } from "./Ids.ts";
import { expects, fitting } from "./Problem.ts";
import { Rate, zero } from "./Rate.ts";
import type { Settings } from "./Settings.ts";
import { isFree, type Level, type Policy } from "./Tax.ts";
import { type Confirmable, confirmed, read } from "./TaxId.ts";
import { CountryCode, Line } from "./Text.ts";
import { type Translated, TranslatedLine } from "./Translated.ts";

/** A place can have two taxes, such as one of the country and one of the province. */
export const TaxLevel = Schema.Literals([1, 2]);
export type TaxLevel = typeof TaxLevel.Type;

const isMemberState = (country: string): boolean => Array.some(memberStates, (state) => state === country);

/** A country whose usual rate is published. */
export const MemberState = CountryCode.check(Schema.makeFilter(isMemberState, expects("whole_member_state")));

/**
 * Where the rate of a rule comes from: somebody has entered it, or it is the one that a member state of the European
 * Union has published, and changes as soon as the state changes it. That can be another state than the one that the rule
 * is for, such as that of a small company that charges the taxes of its own country everywhere.
 */
export const RateSource = Schema.TaggedUnion({
  Fixed: { rate: Rate },
  Published: { country: MemberState },
});
export type RateSource = typeof RateSource.Type;

/** Without a country or an area it is for any. On each level the most specific rule counts. */
export const TaxRuleInput = Schema.Struct({
  level: TaxLevel,
  name: TranslatedLine,
  country: Schema.NullOr(CountryCode),
  /** The area of an address, by its code where its country has a list of them. */
  area: Schema.NullOr(Line),
  source: RateSource,
}).check(
  fitting("area", "area_with_country", ({ country, area }) => Predicate.isNull(area) || Predicate.isNotNull(country)),
  fitting("source", "whole_member_state", ({ area, source }) => source._tag === "Fixed" || Predicate.isNull(area)),
);
export type TaxRuleInput = typeof TaxRuleInput.Type;

export const TaxRuleView = Schema.Struct({
  ...TaxRuleInput.fields,
  id: TaxRuleId,
  /** The rate that it has now. */
  rate: Rate,
  /** How many accounts are where it applies. Those without an address are where the operator is. */
  customers: Schema.Int,
});
export type TaxRuleView = typeof TaxRuleView.Type;

/** What rules for the European Union can be added, by the usual name of the tax. */
export const UnionProposal = Schema.Struct({
  name: TranslatedLine,
  /** The states that have none. */
  countries: Schema.Array(CountryCode),
  /** The parts of states in which the tax is not charged and that have none. */
  areas: Schema.Array(Schema.Struct({ country: CountryCode, area: Line })),
});
export const UnionRules = Schema.Struct({
  name: UnionProposal.fields.name,
  /**
   * The state whose published rate all of them get, as of a company that sells so little to other states that it charges
   * the taxes of its own. Without one, each gets the rate of the state that it is for.
   */
  rateOf: Schema.NullOr(MemberState),
});
export type UnionRules = typeof UnionRules.Type;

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

/** What of a rule decides what somebody pays. */
export type TaxRule = Pick<TaxRuleView, "area" | "country" | "level" | "name" | "rate">;
type Place = Pick<TaxRule, "area" | "country">;

const isFor =
  ({ area, country }: Region) =>
  (rule: Place): boolean =>
    (Predicate.isNull(rule.country) || rule.country === country) &&
    (Predicate.isNull(rule.area) || String.toLowerCase(rule.area) === String.toLowerCase(area));

/** Puts a rule for an area before one for its country, and that before one for everywhere. */
const specificFirst = Order.combine(
  Order.mapInput(Order.Boolean, ({ area }: Place) => Predicate.isNull(area)),
  Order.mapInput(Order.Boolean, ({ country }: Place) => Predicate.isNull(country)),
);

/** The rule of a level that counts somewhere. */
export const ruleAt = <A extends Pick<TaxRule, "area" | "country" | "level">>(
  rules: ReadonlyArray<A>,
  region: Region,
  wanted: TaxLevel,
): Option.Option<A> =>
  pipe(
    Array.filter(rules, (rule) => rule.level === wanted && isFor(region)(rule)),
    Array.sortBy(specificFirst),
    Array.head,
  );

const none: Level = { name: {}, rate: zero };

/**
 * How the operator charges taxes: the rules, and what is set for all of them.
 * `reverseCharge` is what the law wants an invoice to say if its buyer owes
 * the tax.
 */
export const taxation = (
  all: ReadonlyArray<TaxRule>,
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
    Option.match(ruleAt(rules, region, wanted), {
      onNone: () => none,
      onSome: ({ name, rate }) => ({ name, rate }),
    });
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
