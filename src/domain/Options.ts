/**
 * Configurable options that some products share, as staff edit them. An entry
 * with an ID stays what it is and is changed; one without is new; one that is
 * missing is deleted, unless a service has it.
 */
import { Predicate, Schema } from "effect";

import { OptionGroupId, OptionId, OptionValueId, ProductId } from "./Ids.ts";
import { Prices } from "./Prices.ts";
import { expects } from "./Problem.ts";
import { OptionalLine } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

export const ValueInput = Schema.Struct({
  id: Schema.NullOr(OptionValueId),
  name: TranslatedLine,
  /** What the module is told when this is chosen. */
  moduleValue: OptionalLine,
  /** Whether nobody can choose it any more. Who has it keeps it. */
  hidden: Schema.Boolean,
  prices: Prices,
});
export type ValueInput = typeof ValueInput.Type;

const common = {
  id: Schema.NullOr(OptionId),
  name: TranslatedLine,
  /** The name under which the module is told of the choice; empty if it is not told. */
  moduleKey: OptionalLine,
  hidden: Schema.Boolean,
};

const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }));

/** An option of one kind, with what that kind has a price for. An option that exists keeps its kind. */
export const OptionInput = Schema.Union([
  Schema.Struct({ ...common, kind: Schema.Literal("select"), values: Schema.NonEmptyArray(ValueInput) }),
  Schema.Struct({ ...common, kind: Schema.Literal("toggle"), moduleValue: OptionalLine, prices: Prices }),
  Schema.Struct({
    ...common,
    kind: Schema.Literal("quantity"),
    minimum: Quantity,
    /** No limit if there is no number. */
    maximum: Schema.NullOr(Quantity),
    /** What one unit costs. */
    prices: Prices,
  }).check(
    Schema.makeFilter(
      ({ minimum, maximum }) => Predicate.isNull(maximum) || maximum >= minimum,
      expects("maximum_after_minimum"),
    ),
  ),
]);
export type OptionInput = typeof OptionInput.Type;

export const OptionGroupInput = Schema.Struct({
  name: TranslatedLine,
  description: TranslatedNotes,
  /** The products that have these options. */
  products: Schema.UniqueArray(ProductId),
  options: Schema.Array(OptionInput).check(Schema.isMaxLength(100)),
});
export type OptionGroupInput = typeof OptionGroupInput.Type;

export const OptionGroupView = Schema.Struct({ ...OptionGroupInput.fields, id: OptionGroupId });
export type OptionGroupView = typeof OptionGroupView.Type;

/** A line in the list of option groups. */
export const OptionGroupEntry = Schema.Struct({
  id: OptionGroupId,
  name: TranslatedLine,
  /** How many options it has, and how many products have it. */
  options: Schema.Int,
  products: Schema.Int,
});
export type OptionGroupEntry = typeof OptionGroupEntry.Type;
