/** Who is signed in, and what they may do. */
import { Array, Option, Schema, String } from "effect";

import { AdminId, ContactId, CustomerId, UserId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { CountryCode, CurrencyCode, Email } from "./Text.ts";
import { ContactPermission, Permission, StaffNotice } from "./Vocabulary.ts";

/** The two sides of whm, each with its own people and its own form to sign in. */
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
  /** What they want mails about. */
  notices: Schema.Array(StaffNotice),
  /** Whether they have to set up a second step before anything else. */
  needsSecondStep: Schema.Boolean,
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
});
export type UserSession = typeof UserSession.Type;

/** The account of a customer that someone works in. */
export const CustomerSession = Schema.Struct({
  id: CustomerId,
  /** The name and the address of the account. */
  name: Schema.String,
  email: Email,
  /** Who it is that works in it. */
  as: Schema.TaggedUnion({
    Owner: { id: UserId, name: Schema.String },
    Contact: { id: ContactId, userId: UserId, name: Schema.String },
    /** An administrator acts for the customer. */
    Staff: { id: AdminId, name: Schema.String },
  }),
  permissions: Schema.Array(ContactPermission),
  currency: CurrencyCode,
  language: Language,
  region: Schema.NullOr(CountryCode),
  timeZone: Schema.NullOr(Schema.String),
});
export type CustomerSession = typeof CustomerSession.Type;

/** Whether someone with these permissions may do what needs `needed`. */
export const grants = (permissions: ReadonlyArray<Permission>, needed: Permission): boolean =>
  Array.contains(permissions, "all") || Array.contains(permissions, needed);

/** Whether someone with these permissions may do all that others with `theirs` may. */
export const covers = (permissions: ReadonlyArray<Permission>, theirs: ReadonlyArray<Permission>): boolean =>
  Array.every(theirs, (each) => grants(permissions, each));

/** The permission without which an administrator has no mails about something, as they could not look at it either. */
export const noticeNeeds: Record<StaffNotice, Permission> = {
  tickets: "support",
  orders: "orders",
  failures: "logs",
  security: "all",
};

/** Whether these permissions include one: itself, or one that goes further. */
const includes = <P extends string>(permissions: ReadonlyArray<P>, needed: P): boolean =>
  Array.some(permissions, (each) => each === needed || String.startsWith(`${needed}.`)(each));

/** Whether these permissions include all of those. */
export const includesAll = <P extends string>(permissions: ReadonlyArray<P>, needed: ReadonlyArray<P>): boolean =>
  Array.every(needed, (each) => includes(permissions, each));

/**
 * What a call of the API needs that belongs to an area. To look at something
 * is what the area itself allows. Everything else is its `change`, if there
 * is one, so that nobody has to think of it for each call.
 */
export const neededTo = <P extends string>(all: ReadonlyArray<P>, method: string, area: P): P =>
  method === "GET"
    ? area
    : Option.getOrElse(
        Array.findFirst(all, (each) => each === `${area}.change`),
        () => area,
      );

/**
 * What is needed to do something in an account. Nobody but its owner does
 * what needs `owner`, and for `self` no account is needed at all.
 */
export type CustomerNeed = ContactPermission | "any" | "owner" | "self";

/** Whether someone in an account may do what needs `needed`. Staff who act for it count as its owner, but not as a person. */
export const mayAccess = ({ as, permissions }: CustomerSession, needed: CustomerNeed): boolean =>
  needed === "self"
    ? as._tag !== "Staff"
    : needed === "any" || as._tag !== "Contact" || (needed !== "owner" && includes(permissions, needed));
