/** What staff write to one customer or to many. */
import { Schema, Struct } from "effect";

import { AccountFileView } from "./CustomerFiles.ts";
import { CustomerFileId, CustomerGroupId, CustomerId, OrderId, ProductId, ServerId } from "./Ids.ts";
import { Addressee } from "./Job.ts";
import { matters, Message, Topic } from "./Message.ts";
import { some } from "./Several.ts";
import { maxAttachments } from "./Support.ts";
import { Email } from "./Text.ts";

/** What a mail to one customer can have besides. */
const ofOne = {
  /** Those of the account who get it, in place of those who get such mails. */
  to: Schema.optionalKey(Schema.NonEmptyArray(Addressee).check(Schema.isUnique())),
  /** Files of the account that go along. */
  files: Schema.optionalKey(Schema.Array(CustomerFileId).check(Schema.isMaxLength(maxAttachments), Schema.isUnique())),
};

/** The customers a message goes to. Closed accounts are never among them. */
export const Audience = Schema.TaggedUnion({
  /** The one whom that concerns. */
  Customer: { ...matters.Customer, ...ofOne },
  Service: { ...matters.Service, ...ofOne },
  Domain: { ...matters.Domain, ...ofOne },
  Invoice: { ...matters.Invoice, ...ofOne },
  Project: { ...matters.Project, ...ofOne },
  Group: { id: CustomerGroupId },
  /** Those who have a running service of a product. */
  Product: { id: ProductId },
  /** Those who have a running service on a server. */
  Server: { id: ServerId },
  /** Those whom staff have chosen one by one. */
  Customers: { ids: some(CustomerId) },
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

/** Whom a message is for, before there is a message. */
export const Meant = Schema.Struct(Struct.pick(Mailing.fields, ["audience", "isMarketing"]));
export type Meant = typeof Meant.Type;

/** How many customers get it. */
export const Mailed = Schema.Struct({ customers: Schema.Int });

/** Who would get it: how many, and the names of the first. */
export const Reach = Schema.Struct({ ...Mailed.fields, names: Schema.Array(Schema.String) });
export type Reach = typeof Reach.Type;

/** Somebody of the account that a mail is about, and whether they get such mails without being chosen. */
export const Addressed = Schema.Struct({
  addressee: Addressee,
  /** Whoever was invited has none until they have come. */
  name: Schema.NullOr(Schema.String),
  email: Email,
  isUsual: Schema.Boolean,
});
export type Addressed = typeof Addressed.Type;

/** What a mail about something can take from its account: whom it goes to, and what goes along. */
export const Belongings = Schema.Struct({ people: Schema.Array(Addressed), files: Schema.Array(AccountFileView) });
export type Belongings = typeof Belongings.Type;
