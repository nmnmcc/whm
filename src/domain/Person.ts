/** Someone who signs in, with an address and a password of their own. */
import { Schema } from "effect";

import { AdminId, ContactId, CustomerId } from "./Ids.ts";

export const Person = Schema.TaggedUnion({
  Admin: { id: AdminId },
  /** The owner of an account. */
  Customer: { id: CustomerId },
  /** Someone the owner lets into the account. */
  Contact: { id: ContactId, customerId: CustomerId },
});
export type Person = typeof Person.Type;
