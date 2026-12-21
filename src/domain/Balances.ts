/** What payment providers hold for the operator. */
import { Schema } from "effect";

import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";

/** What a payment provider holds in one currency. */
export const Balance = Schema.Struct({
  /** What it can pay out now, if it tells that. */
  available: Schema.NullOr(Money),
  /** All of it, with what is still on its way or held back. */
  total: Money,
});
export type Balance = typeof Balance.Type;

/** What a payment provider told when it was last asked, or why it told nothing. */
export const ProviderBalances = Schema.TaggedUnion({
  Told: { gateway: GatewayName, askedAt: Schema.DateTimeUtc, balances: Schema.Array(Balance) },
  /** What went wrong is in the words of the provider. */
  Untold: { gateway: GatewayName, askedAt: Schema.DateTimeUtc, problem: Schema.String },
});
export type ProviderBalances = typeof ProviderBalances.Type;
