/** What payment providers hold for the operator. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DisputeId, TransactionId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { CustomerName } from "./Reference.ts";

/** When a payment provider sends money to the bank account of the operator the next time. */
export const NextPayout = Schema.TaggedUnion({
  On: { day: CalendarDate },
  /** It keeps everything until somebody asks for it there. */
  ByHand: {},
});
export type NextPayout = typeof NextPayout.Type;

/** What a payment provider holds in one currency. The parts of which it tells add up to the total. */
export const Balance = Schema.Struct({
  /** What it can pay out, apart from what it keeps back. */
  available: Schema.NullOr(Money),
  /** What customers have paid and what is ready to be paid out only later. */
  inTransit: Schema.NullOr(Money),
  /** What it keeps back, for a dispute for the most part. It is negative if it is gone from the total already. */
  held: Schema.NullOr(Money),
  total: Money,
  /** Nothing if there is nothing to pay out, or if the provider does not tell. */
  payout: Schema.NullOr(NextPayout),
});
export type Balance = typeof Balance.Type;

/** Money that a payment provider has, or has taken back, and does not pay out now. */
export const Movement = Schema.Struct({
  kind: Schema.Literals(["inTransit", "held"]),
  /** What the provider calls the payment, the refund or the dispute. */
  reference: Schema.String,
  /** The day on which it came or was taken. */
  day: CalendarDate,
  gross: Money,
  /** What the provider takes for it. */
  fee: Money,
  net: Money,
});
export type Movement = typeof Movement.Type;

/** All that a payment provider tells of what it holds. */
export const Holdings = Schema.Struct({
  balances: Schema.Array(Balance),
  /** The newest of what is in transit, and all that it keeps back. */
  movements: Schema.Array(Movement),
});
export type Holdings = typeof Holdings.Type;

/** What a payment provider told of its balances. */
export const ProviderBalances = Schema.Struct({
  gateway: GatewayName,
  /** What it told the last time that it answered. */
  told: Schema.NullOr(Schema.Struct({ at: Schema.DateTimeUtc, balances: Schema.Array(Balance) })),
  /** Why it did not answer when it was last asked, in its own words. */
  problem: Schema.NullOr(Schema.String),
});
export type ProviderBalances = typeof ProviderBalances.Type;

const About = { id: TransactionId, customer: CustomerName };

/** What the payment providers hold, and which payments and disputes keep it there. */
export const ProvidersHoldings = Schema.Struct({
  providers: Schema.Array(ProviderBalances),
  movements: Schema.Array(
    Schema.Struct({
      gateway: GatewayName,
      ...Movement.fields,
      /**
       * What it is in wsctl. Nothing if wsctl does not know it, such as a payment for something else that is sold with
       * the same account, or if whoever asks may not see it.
       */
      source: Schema.NullOr(Schema.TaggedUnion({ Payment: About, Dispute: { id: DisputeId, customer: CustomerName } })),
    }),
  ),
});
export type ProvidersHoldings = typeof ProvidersHoldings.Type;
