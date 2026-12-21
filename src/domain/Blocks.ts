/** Visitors who are kept out, by where they come from. */
import { Schema } from "effect";

import { BlockId } from "./Ids.ts";
import { Network } from "./Network.ts";
import { OptionalLine } from "./Text.ts";

/** Keeps everyone in a network away from all pages and from the API. */
export const BlockInput = Schema.Struct({
  network: Network,
  /** Why, for colleagues. Who is kept out does not learn it. */
  reason: OptionalLine,
  /** When it ends. Without that it lasts until someone removes it. */
  until: Schema.NullOr(Schema.DateTimeUtc),
});
export type BlockInput = typeof BlockInput.Type;

export const BlockView = Schema.Struct({
  ...BlockInput.fields,
  id: BlockId,
  /** wsctl made it itself after too many failed tries. It only keeps from signing in as staff. */
  isAutomatic: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type BlockView = typeof BlockView.Type;
