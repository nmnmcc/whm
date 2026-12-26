/** Who is signed in, and what they may do. */
import { Array, Schema } from "effect";

import { AdminId, ContactId, CustomerId, ErrandId, PortraitId, RoleId, UserId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { GatewayName } from "./Modules.ts";
import { includes, Permission } from "./Permission.ts";
import { System } from "./Sessions.ts";
import { CountryCode, CurrencyCode, Email, HostName } from "./Text.ts";
import { AfterAnswer, ContactPermission, DigestHour, NoticeWays, QueueLook, type StaffNotice } from "./Vocabulary.ts";

/** The two sides of wsctl, each with its own people and its own form to sign in. */
export const Realm = Schema.Literals(["customer", "staff"]);
export type Realm = typeof Realm.Type;

/** An administrator who is signed in. */
export const StaffSession = Schema.Struct({
  id: AdminId,
  name: Schema.String,
  email: Email,
  language: Language,
  timeZone: Schema.NullOr(Schema.String),
  permissions: Schema.Array(Permission),
  /** The role as which they look at everything, if it is another than their own. They change nothing meanwhile. */
  looksAs: Schema.NullOr(Schema.Struct({ id: RoleId, name: Schema.String })),
  /** What they want mails about, and at which hour of their day the one comes that gathers some of them. */
  notices: NoticeWays,
  digestHour: DigestHour,
  /** Whether they have to set up a second step before anything else. */
  needsSecondStep: Schema.Boolean,
  signature: Schema.String,
  afterAnswer: AfterAnswer,
  queueLook: QueueLook,
  /** The picture that stands for them, if they have put one up. */
  picture: Schema.NullOr(PortraitId),
  /** What the device runs on which they have signed in, as far as its browser said so. A program has none. */
  system: Schema.NullOr(System),
});
export type StaffSession = typeof StaffSession.Type;

/** Someone who is signed in on the side of customers, whether or not they have chosen an account. */
export const UserSession = Schema.Struct({
  id: UserId,
  name: Schema.String,
  email: Email,
  language: Language,
  /** Whether they have shown that the address is theirs. */
  isVerified: Schema.Boolean,
  /** How many accounts they can get into. */
  accounts: Schema.Int,
  /** Whether they have to set up a second step before anything else. */
  needsSecondStep: Schema.Boolean,
  /** When the password alone will be enough, if staff have seen to that. */
  secondStepsEndAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type UserSession = typeof UserSession.Type;

/** What staff are in the account of a customer for, as long as it lasts. */
export const Errand = Schema.Struct({
  id: ErrandId,
  /** Who is there. */
  staff: Schema.Struct({ id: AdminId, name: Schema.String }),
  /** Whether they may change something. Otherwise they only look. */
  mayChange: Schema.Boolean,
  /** When they are out again, whatever they do. */
  endsAt: Schema.DateTimeUtc,
});
export type Errand = typeof Errand.Type;

/** The account of a customer that someone works in. */
export const CustomerSession = Schema.Struct({
  id: CustomerId,
  /** The name and the address of the account. */
  name: Schema.String,
  email: Email,
  /** As whom it is worked in, which decides what there is to see and to do. */
  as: Schema.TaggedUnion({
    Owner: { id: UserId, name: Schema.String },
    Contact: { id: ContactId, userId: UserId, name: Schema.String },
  }),
  /** What staff are there for, if it is not that person themselves. */
  errand: Schema.NullOr(Errand),
  permissions: Schema.Array(ContactPermission),
  /** The only website that they get to, if they do not get to all of the account. */
  website: Schema.NullOr(HostName),
  currency: CurrencyCode,
  language: Language,
  region: Schema.NullOr(CountryCode),
  timeZone: Schema.NullOr(Schema.String),
  /** What is proposed first for paying. */
  gateway: Schema.NullOr(GatewayName),
  /** Whether there are projects for the account, and the operator shows customers theirs. */
  hasProjects: Schema.Boolean,
});
export type CustomerSession = typeof CustomerSession.Type;

/** The person as whom somebody works in the account. */
export const personIn = ({ as }: Pick<CustomerSession, "as">): UserId => (as._tag === "Contact" ? as.userId : as.id);

/** Who works in the account, whichever account it is: that person, or the administrator who is there for them. */
export const actorIn = (session: CustomerSession): UserId | AdminId => session.errand?.staff.id ?? personIn(session);

/** The permission without which an administrator has no mails about something, as they could not look at it either. */
export const noticeNeeds: Record<StaffNotice, Permission> = {
  tickets: "support",
  orders: "orders",
  cancellations: "services",
  customers: "customers",
  failures: "logs",
  mails: "logs",
  servers: "settings",
  todos: "services",
  summary: "logs",
  disputes: "billing.disputes",
  einvoices: "billing",
  security: "all",
  domains: "services",
};

/** Whether these permissions include all of those. */
export const includesAll = <P extends string>(permissions: ReadonlyArray<P>, needed: ReadonlyArray<P>): boolean =>
  Array.every(needed, (each) => includes(permissions, each));

/**
 * What is needed to do something in an account. Nobody but its owner does
 * what needs `owner`, nobody who gets to one website only does what needs `whole`, and for `self` no account is needed.
 */
export type CustomerNeed = ContactPermission | "any" | "owner" | "self" | "whole";

/** Whether staff are in an account in the place of its customer. */
export const isOnErrand = (session: CustomerSession | null): boolean => session !== null && session.errand !== null;

/** Whether it is the owner of an account themselves, and no staff in their place. */
export const isOwner = (session: CustomerSession | null): boolean =>
  session !== null && session.as._tag === "Owner" && session.errand === null;

/** Whether someone in an account may do what needs `needed`. Staff see it as somebody else does, but are not that person. */
export const mayAccess = ({ as, errand, permissions, website }: CustomerSession, needed: CustomerNeed): boolean => {
  if (needed === "self") return errand === null;
  if (needed === "any" || as._tag === "Owner") return true;
  return needed === "whole" ? website === null : needed !== "owner" && includes(permissions, needed);
};
