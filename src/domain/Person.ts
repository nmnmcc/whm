/** Someone who signs in, with an address and a password of their own. */
import { Schema } from "effect";

import { AdminId, UserId } from "./Ids.ts";

export const Person = Schema.TaggedUnion({
  Admin: { id: AdminId },
  /** Someone who gets into the accounts of customers: those that are theirs, and those whose owners let them in. */
  User: { id: UserId },
});
export type Person = typeof Person.Type;
