/** The taxes of countries and their parts, as staff edit them. */
import { Predicate, Schema } from "effect";

import { TaxRuleId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { Rate } from "./Rate.ts";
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
  Schema.makeFilter(
    ({ country, area }) => Predicate.isNull(area) || Predicate.isNotNull(country),
    expects("area_with_country"),
  ),
);
export type TaxRuleInput = typeof TaxRuleInput.Type;

export const TaxRuleView = Schema.Struct({ ...TaxRuleInput.fields, id: TaxRuleId });
export type TaxRuleView = typeof TaxRuleView.Type;
