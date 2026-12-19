/** Discounts for a code, as staff edit them. */
import { Predicate, Schema, SchemaTransformation, String } from "effect";

import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { Discount } from "./Discount.ts";
import { ProductId, PromotionId } from "./Ids.ts";
import { expects, fitting } from "./Problem.ts";
import { Notes, OptionalLine } from "./Text.ts";

/** A code as customers type it, in capitals of any width. */
export const PromotionCode = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => String.toUpperCase(String.trim(String.normalize("NFKC")(text))),
      encode: (text) => text,
    }),
  ),
)
  .check(Schema.isMaxLength(100), Schema.isPattern(/^[\p{L}\p{M}\p{N}_-]+$/u, expects("promotion_code")))
  .pipe(Schema.brand("PromotionCode"));
export type PromotionCode = typeof PromotionCode.Type;

const Count = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

export const PromotionInput = Schema.Struct({
  code: PromotionCode,
  discount: Discount,
  /** Whether renewals are discounted too, and how many if not all of them. */
  recurring: Schema.Boolean,
  renewals: Schema.NullOr(Count),
  /** The cycles and products it is for; none means all. */
  cycles: Schema.UniqueArray(Cycle),
  products: Schema.UniqueArray(ProductId),
  startsOn: Schema.NullOr(CalendarDate),
  endsOn: Schema.NullOr(CalendarDate),
  maxUses: Schema.NullOr(Count),
  oncePerCustomer: Schema.Boolean,
  newCustomersOnly: Schema.Boolean,
  notes: Notes,
}).check(
  fitting(
    "endsOn",
    "end_after_start",
    ({ startsOn, endsOn }) => Predicate.isNull(startsOn) || Predicate.isNull(endsOn) || !isBefore(endsOn, startsOn),
  ),
);
export type PromotionInput = typeof PromotionInput.Type;

export const PromotionView = Schema.Struct({ ...PromotionInput.fields, id: PromotionId });
export type PromotionView = typeof PromotionView.Type;

/** A line in the list of promotions. */
export const PromotionEntry = Schema.Struct({
  id: PromotionId,
  code: PromotionCode,
  discount: Discount,
  startsOn: Schema.NullOr(CalendarDate),
  endsOn: Schema.NullOr(CalendarDate),
  /** The orders that stand and have used it, and how many there can be. */
  uses: Schema.Int,
  maxUses: Schema.NullOr(Schema.Int),
});
export type PromotionEntry = typeof PromotionEntry.Type;

export const PromotionFilter = Schema.Struct({
  /** Part of a code. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(PromotionId),
});
export type PromotionFilter = typeof PromotionFilter.Type;
