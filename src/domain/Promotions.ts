/** Discounts for a code, as staff edit them. */
import { Array, Effect, Predicate, Schema, SchemaTransformation, String, Struct } from "effect";

import { Amount, sum, times, zero } from "./Amount.ts";
import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { Discount, DiscountKind } from "./Discount.ts";
import { Rule } from "./Errors.ts";
import { CustomerGroupId, ProductId, PromotionId } from "./Ids.ts";
import { Currency, Money } from "./Money.ts";
import { expects, fitting } from "./Problem.ts";
import { CurrencyCode, Extension, Notes, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { normalized } from "./Unicode.ts";
import { DomainKind } from "./Vocabulary.ts";

/** A code as customers type it, in capitals of any width. */
export const PromotionCode = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => String.toUpperCase(String.trim(normalized("NFKC")(text))),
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

/**
 * Whether a promotion can be used, and if not, why: its days have not begun or are over, it was used often enough, or
 * staff have stopped it.
 */
export const PromotionStanding = Schema.Literals(["running", "planned", "over", "used_up", "stopped"]);
export type PromotionStanding = typeof PromotionStanding.Type;

const standing = {
  standing: PromotionStanding,
  /** The orders that stand and have used it. */
  uses: Schema.Int,
};

export const PromotionView = Schema.Struct({ ...PromotionInput.fields, id: PromotionId, ...standing });
export type PromotionView = typeof PromotionView.Type;

/** A line in the list of promotions. */
export const PromotionEntry = Schema.Struct({
  ...Struct.pick(PromotionInput.fields, [
    "code",
    "discount",
    "domains",
    "endsOn",
    "maxUses",
    "recurring",
    "renewals",
    "startsOn",
  ]),
  id: PromotionId,
  ...standing,
  /** The names of the products that it is for; none means all. */
  products: Schema.Array(TranslatedLine),
});
export type PromotionEntry = typeof PromotionEntry.Type;

/** The parts of the list: what can be used, what cannot be used yet, and what cannot be used any more. */
export const PromotionState = Schema.Literals(["planned", "running", "ended"]);
export type PromotionState = typeof PromotionState.Type;

/** Which promotions are looked for, in every part of the list. */
export const PromotionCountsFilter = Schema.Struct({
  /** Part of a code. */
  search: Schema.optionalKey(OptionalLine),
  /** Only those that are for this product. One for all products is for each of them. */
  product: Schema.optionalKey(ProductId),
  /** Only those that take off something in this way. */
  kind: Schema.optionalKey(DiscountKind),
});
export type PromotionCountsFilter = typeof PromotionCountsFilter.Type;

export const PromotionFilter = Schema.Struct({
  ...PromotionCountsFilter.fields,
  state: Schema.optionalKey(PromotionState),
  before: Schema.optionalKey(PromotionId),
});
export type PromotionFilter = typeof PromotionFilter.Type;

/** How many promotions match in each part of the list. */
export const PromotionCounts = Schema.Struct({
  all: Schema.Int,
  running: Schema.Int,
  planned: Schema.Int,
  ended: Schema.Int,
});
export type PromotionCounts = typeof PromotionCounts.Type;

/** What came of orders, in the default currency by the rates of now, and before the taxes that are added to prices. */
const brought = {
  /** What services and domains cost at first in those orders that are paid. */
  income: Money,
  /** What the promotion took off in all orders that stand. */
  off: Money,
};

/** What came of a promotion that is in a list. */
export const PromotionIncome = Schema.Struct({ id: PromotionId, ...brought });
export type PromotionIncome = typeof PromotionIncome.Type;

/** What came of a promotion: when it was used, for what, and what that brought in. */
export const PromotionUse = Schema.Struct({
  ...brought,
  /** How many services are still renewed at a lower price. */
  renewing: Schema.Int,
  /** The orders of each day, or of each month if there are many days, without gaps. */
  span: Schema.Struct({
    step: Schema.Literals(["day", "month"]),
    parts: Schema.Array(Schema.Struct({ from: CalendarDate, orders: Schema.Int })),
  }),
  /** What was ordered with it, what sold most first. */
  sold: Schema.Array(
    Schema.Struct({
      /** The product, or nothing for a domain. */
      product: Schema.NullOr(TranslatedLine),
      extension: Schema.NullOr(Extension),
      cycle: Schema.NullOr(Cycle),
      years: Schema.NullOr(Schema.Int),
      orders: Schema.Int,
      ...brought,
    }),
  ),
});
export type PromotionUse = typeof PromotionUse.Type;

/** Whether a promotion is stopped before its last day. */
export const PromotionStop = Schema.Struct({ isStopped: Schema.Boolean });
export type PromotionStop = typeof PromotionStop.Type;

/** What a promotion would do to one thing that somebody orders, before anybody can use it. */
export const PromotionTrial = Schema.Struct({
  promotion: Schema.Struct(
    Struct.pick(PromotionInput.fields, ["cycles", "discount", "domains", "products", "recurring", "renewals"]),
  ),
  item: Schema.TaggedUnion({
    Product: { product: ProductId, cycle: Cycle },
    Domain: { extension: Extension, kind: DomainKind, years: Schema.Int },
  }),
  currency: CurrencyCode,
});
export type PromotionTrial = typeof PromotionTrial.Type;

const Lowered = { listed: Amount, off: Amount, price: Amount };

export const PromotionTrialResult = Schema.Struct({
  currency: Currency,
  /** Why it takes nothing off, if so. */
  rule: Schema.NullOr(Rule),
  /** The price of the first period, with a period of full length. */
  first: Schema.Struct(Lowered),
  /** The setup fee, if there is one. */
  setup: Schema.NullOr(Schema.Struct(Lowered)),
  /** What the renewals cost, counted from 1. Nothing for what is paid once. */
  renewals: Schema.Array(Schema.Struct({ from: Schema.Int, until: Schema.NullOr(Schema.Int), ...Lowered })),
});
export type PromotionTrialResult = typeof PromotionTrialResult.Type;

/** The most that a promotion takes off one such order and all its renewals. Nothing, if that has no end. */
export const mostOff = ({ first, renewals, setup }: PromotionTrialResult): Amount | null =>
  Array.some(renewals, ({ off, until }) => until === null && off > 0)
    ? null
    : Array.reduce(renewals, sum(first.off, setup?.off ?? zero), (total, { from, off, until }) =>
        until === null ? total : sum(total, times(off, until - from + 1)),
      );
