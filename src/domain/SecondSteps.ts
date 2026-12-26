/** How many people show more than a password when they sign in, before that is demanded of all of them. */
import { Schema } from "effect";

const Share = Schema.Struct({ some: Schema.Int, all: Schema.Int });

export const SecondStepShares = Schema.Struct({
  /** Of the administrators whose account is not locked. */
  staff: Share,
  /** Of the people who sign in as customers or for them. */
  customers: Share,
});
export type SecondStepShares = typeof SecondStepShares.Type;
