/** The own websites of the operator, whose pages may ask the store. */
import { Schema } from "effect";

export const WebsiteView = Schema.Struct({
  /** Its address, as the rule has it. */
  url: Schema.String,
  /** Whether its pages get answers. One that waits in the draft gets none yet. */
  isAllowed: Schema.Boolean,
  /** How often its pages asked the store in the last 30 days. */
  hits: Schema.Int,
  lastAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type WebsiteView = typeof WebsiteView.Type;
