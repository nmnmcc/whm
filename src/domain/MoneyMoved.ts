/**
 * What a payment provider tells of money that has moved. The books follow it.
 * What they cannot take in is kept as it was told, until staff have decided.
 */
import { Schema } from "effect";

import { DisputeState } from "./Disputes.ts";
import { PayableId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Month } from "./Payments.ts";
import { CountryCode } from "./Text.ts";

/** A payment method that the provider keeps for the customer. */
export const Kept = Schema.Struct({
  token: Schema.RedactedFromValue(Schema.String),
  /** What the customer knows it by, such as `Visa •••• 4242`. */
  label: Schema.String,
  /** The last month in which it is valid. A bank account has no end. */
  expires: Schema.NullOr(Month),
});
export type Kept = typeof Kept.Type;

export const MoneyMoved = Schema.TaggedUnion({
  Paid: {
    payableId: PayableId,
    /** The provider's name for the payment. */
    reference: Schema.String,
    /** As the provider counts it. The core refuses another currency than that of the account. */
    amount: Money,
    /** What the provider keeps. */
    fee: Schema.NullOr(Money),
    kept: Schema.NullOr(Kept),
    /**
     * What the customer paid with, as they know it, such as `Visa •••• 4242`. Left out by providers that do not tell it,
     * and where the name of the provider says all.
     */
    method: Schema.optionalKey(Schema.String),
    /** Where the card is from that paid. Left out by providers that do not tell it, and for other ways to pay. */
    cardCountry: Schema.optionalKey(CountryCode),
  },
  Refunded: {
    /** The payment it belongs to. */
    payment: Schema.String,
    reference: Schema.String,
    amount: Money,
  },
  /**
   * The payer questions a payment at their bank or at the provider, or where
   * that stands now. A bank debit that fails after it was paid is one that is
   * lost at once.
   */
  Disputed: {
    /** The payment it is about. */
    payment: Schema.String,
    /** The provider's name for the dispute. */
    reference: Schema.String,
    amount: Money,
    reason: Schema.String,
    state: DisputeState,
    dueBy: Schema.NullOr(Schema.DateTimeUtcFromString),
    /** What the provider kept for it, once it is lost. */
    fee: Schema.NullOr(Money),
    /**
     * Whether losing it takes the payment back. Where the provider tells of a
     * refund instead, the books learn of it from that.
     */
    takesBack: Schema.Boolean,
  },
});
export type MoneyMoved = typeof MoneyMoved.Type;
