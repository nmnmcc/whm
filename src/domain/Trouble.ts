/** Why something that wsctl does by itself has not worked. */
import { Schema } from "effect";

import { Rule } from "./Errors.ts";

/** Why it was given up. */
export const Trouble = Schema.TaggedUnion({
  /** A rule of wsctl stands against it. */
  Rule: { rule: Rule, detail: Schema.NullOr(Schema.String) },
  /** Another system did not do it, in its own words. */
  Elsewhere: { detail: Schema.String },
  /** Something in wsctl is broken. Its cause may hold a secret, so it is not kept. */
  Fault: {},
});
export type Trouble = typeof Trouble.Type;

/** Why a campaign rests, or did not begin, although nobody has stopped it. */
export const Halt = Schema.TaggedUnion({
  /** Too many of its mails did not arrive. The words of the mail server are those about the last one. */
  Failures: { failed: Schema.Int, of: Schema.Int, detail: Schema.String },
  /** The mails for the next customers could not be prepared. */
  Trouble: { trouble: Trouble },
});
export type Halt = typeof Halt.Type;
