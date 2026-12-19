/** What staff write to one customer or to many. */
import { Schema, Struct } from "effect";

import { CustomerGroupId, CustomerId, ProductId, ServerId } from "./Ids.ts";
import { Message } from "./Message.ts";

/** The customers a message goes to. Closed accounts are never among them. */
export const Audience = Schema.TaggedUnion({
  Customer: { id: CustomerId },
  Group: { id: CustomerGroupId },
  /** Those who have a running service of a product. */
  Product: { id: ProductId },
  /** Those who have a running service on a server. */
  Server: { id: ServerId },
  Everyone: {},
});
export type Audience = typeof Audience.Type;

/** A message, and whom it is for. */
export const Mailing = Schema.Struct({
  audience: Audience,
  ...Struct.pick(Message.cases.Custom.fields, ["draft", "isMarketing"]),
});
export type Mailing = typeof Mailing.Type;

/** How many customers get it. */
export const Mailed = Schema.Struct({ customers: Schema.Int });
