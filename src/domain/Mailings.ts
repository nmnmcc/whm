/** What staff write to one customer or to many. */
import { Schema, Struct } from "effect";

import { CustomerGroupId, OrderId, ProductId, ServerId } from "./Ids.ts";
import { matters, Message, Topic } from "./Message.ts";
import { some } from "./Several.ts";

/** The customers a message goes to. Closed accounts are never among them. */
export const Audience = Schema.TaggedUnion({
  /** The one whom that concerns. */
  ...matters,
  Group: { id: CustomerGroupId },
  /** Those who have a running service of a product. */
  Product: { id: ProductId },
  /** Those who have a running service on a server. */
  Server: { id: ServerId },
  /** Those who placed these orders. */
  Orders: { ids: some(OrderId) },
  Everyone: {},
});
export type Audience = typeof Audience.Type;

const isTopic = Schema.is(Topic);

/** What a mail to an audience is about. To many, it is about each of them. */
export const topicOf = (audience: Audience["_tag"]): Topic => (isTopic(audience) ? audience : "Customer");

/** A message, and whom it is for. */
export const Mailing = Schema.Struct({
  audience: Audience,
  ...Struct.pick(Message.cases.Custom.fields, ["draft", "templateId", "isMarketing"]),
});
export type Mailing = typeof Mailing.Type;

/** How many customers get it. */
export const Mailed = Schema.Struct({ customers: Schema.Int });
