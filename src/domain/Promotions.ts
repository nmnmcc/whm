/** Discounts for a code, as staff edit them. */
import { Effect, Predicate, Schema, SchemaTransformation, String, Struct } from "effect";

import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { Discount } from "./Discount.ts";
import { CustomerGroupId, ProductId, PromotionId } from "./Ids.ts";
import { expects, fitting } from "./Problem.ts";
import { Extension, Notes, OptionalLine } from "./Text.ts";
import { DomainKind } from "./Vocabulary.ts";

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

const ordered = fitting<{ readonly startsOn: CalendarDate | null; readonly endsOn: CalendarDate | null }>(
  "endsOn",
  "end_after_start",
  ({ startsOn, endsOn }) => Predicate.isNull(startsOn) || Predicate.isNull(endsOn) || !isBefore(endsOn, startsOn),
);

const Count = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

/** The domains that a promotion is for. In each list, none means all. */
export const DomainsInPromotion = Schema.Struct({
  extensions: Schema.UniqueArray(Extension).check(Schema.isMaxLength(500)),
  /** Whether they are registered or brought from another registrar. */
  kinds: Schema.UniqueArray(DomainKind),
  years: Schema.UniqueArray(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }))),
});
export type DomainsInPromotion = typeof DomainsInPromotion.Type;

export const PromotionInput = Schema.Struct({
  code: PromotionCode,
  discount: Discount,
  /** Whether renewals are discounted too, and how many if not all of them. */
  recurring: Schema.Boolean,
  renewals: Schema.NullOr(Count),
  /** The cycles and products it is for; none means all. */
  cycles: Schema.UniqueArray(Cycle),
  products: Schema.UniqueArray(ProductId),
  /**
   * With it, the promotion is for domains and for no products. It lowers what the order costs, and neither renewals nor
   * names for which the registry asks more.
   */
  domains: Schema.NullOr(DomainsInPromotion).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  startsOn: Schema.NullOr(CalendarDate),
  endsOn: Schema.NullOr(CalendarDate),
  maxUses: Schema.NullOr(Count),
  oncePerCustomer: Schema.Boolean,
  newCustomersOnly: Schema.Boolean,
  /** Whether only those can use it who have an active service. */
  presentCustomersOnly: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
  /** The groups whose customers can use it; none means all. */
  groups: Schema.UniqueArray(CustomerGroupId).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  notes: Notes,
}).check(ordered);
export type PromotionInput = typeof PromotionInput.Type;

/** Many codes at once that nobody can guess, each for one order. */
export const PromotionBatch = Schema.Struct({
  /** What all of them begin with, and by which they are found together. A hyphen follows it. */
  prefix: PromotionCode.check(Schema.isMaxLength(40)),
  count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  /** What each of them gives, and to whom. */
  promotion: Schema.Struct(Struct.omit(PromotionInput.fields, ["code", "maxUses"])).check(ordered),
});
export type PromotionBatch = typeof PromotionBatch.Type;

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

/** Whether a promotion can be used: not yet, now, or no more, as its days are over or it was used often enough. */
export const PromotionState = Schema.Literals(["planned", "running", "ended"]);
export type PromotionState = typeof PromotionState.Type;

export const PromotionFilter = Schema.Struct({
  state: Schema.optionalKey(PromotionState),
  /** Part of a code. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(PromotionId),
});
export type PromotionFilter = typeof PromotionFilter.Type;
