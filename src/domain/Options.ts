/**
 * Configurable options that some products share, as staff edit them. An entry
 * with an ID stays what it is and is changed; one without is new; one that is
 * missing is deleted, unless a service has it.
 */
import { Predicate, Schema } from "effect";

import { OptionGroupId, OptionId, OptionValueId, ProductId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { PaidCycle, Prices } from "./Prices.ts";
import { fitting } from "./Problem.ts";
import { OptionalLine } from "./Text.ts";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "./Translated.ts";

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

const most = 1_000_000;
const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: most }));

/** How many there can be of something. */
const range = {
  minimum: Quantity,
  /** No limit if there is no number. */
  maximum: Schema.NullOr(Quantity),
  /** How far one number is from the next. */
  step: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: most })),
};

/** What is counted by a quantity, and how many there can be. */
export const Range = Schema.Struct(range);
export type Range = typeof Range.Type;

/** Whether there can be so many. */
export const isWithin = ({ maximum, minimum, step }: Range, quantity: number): boolean =>
  quantity >= minimum && (maximum === null || quantity <= maximum) && (quantity - minimum) % step === 0;

/** The highest number that the steps reach, or nothing if there is no limit. */
export const highest = ({ maximum, minimum, step }: Range): number | null =>
  maximum === null ? null : maximum - ((maximum - minimum) % step);

/** How many there can be instead of those that a service has. What can only grow begins there. */
export const rangeFrom = (
  { maximum, minimum, onlyMore, step }: Range & { readonly onlyMore: boolean },
  held: number,
): Range => {
  const least = onlyMore ? Math.max(minimum, held) : minimum;
  return { minimum: least, maximum: maximum === null ? null : Math.max(maximum, least), step };
};

/** An option of one kind, with what that kind has a price for. An option that exists keeps its kind. */
export const OptionInput = Schema.Union([
  Schema.Struct({ ...common, kind: Schema.Literal("select"), values: Schema.NonEmptyArray(ValueInput) }),
  Schema.Struct({ ...common, kind: Schema.Literal("toggle"), moduleValue: OptionalLine, prices: Prices }),
  Schema.Struct({
    ...common,
    kind: Schema.Literal("quantity"),
    ...range,
    /** What is counted, such as gigabytes. Nothing if the name says it. */
    unit: MaybeLine,
    /** Whether a service that has some can only get more, such as of a disk that cannot shrink. */
    onlyMore: Schema.Boolean,
    /** What one unit costs. */
    prices: Prices,
  }).check(
    fitting(
      "maximum",
      "maximum_after_minimum",
      ({ minimum, maximum }) => Predicate.isNull(maximum) || maximum >= minimum,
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

export const OptionGroupView = Schema.Struct({
  ...OptionGroupInput.fields,
  id: OptionGroupId,
  /** How many services have each of the values. Those that nobody has are left out. */
  services: Schema.Record(OptionValueId, Schema.Int),
});
export type OptionGroupView = typeof OptionGroupView.Type;

/** A line in the list of option groups. */
export const OptionGroupEntry = Schema.Struct({
  id: OptionGroupId,
  name: TranslatedLine,
  /** What can be chosen, by the names of the options. */
  options: Schema.Array(TranslatedLine),
  /** The products that have it. */
  products: Schema.Array(ProductId),
  /** How many services have something of it. */
  services: Schema.Int,
  /** What all of it adds to the price in the default currency, at least and at most, in the shortest cycle that has a price. */
  adds: Schema.NullOr(
    Schema.Struct({
      cycle: PaidCycle,
      least: Money,
      /** Nothing if there is no limit to a quantity. */
      most: Schema.NullOr(Money),
    }),
  ),
});
export type OptionGroupEntry = typeof OptionGroupEntry.Type;
