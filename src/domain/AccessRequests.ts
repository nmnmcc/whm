/** How administrators ask for what their role does not let them do. */
import { Schema } from "effect";

import { Need } from "./Permission.ts";
import { Colleague } from "./Support.ts";

/** What a page needs that is not for the one who asks. */
export const AccessInput = Schema.Struct({
  needs: Schema.Array(Need).check(Schema.isMinLength(1), Schema.isMaxLength(10)),
});

/** The same in an address, where one alone is no list. */
export const AccessFilter = Schema.Struct({ needs: Schema.ArrayEnsure(Need) });

/** How the one who asks could get to do something. */
export const AccessView = Schema.Struct({
  /** What their role is called. */
  role: Schema.String,
  /** Those who may give it to them. */
  granters: Schema.Array(Colleague),
  /** What they have asked for already, of everything. */
  asked: Schema.Array(Need),
});
