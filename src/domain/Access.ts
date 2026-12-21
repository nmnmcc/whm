/** Who is signed in, and what they may do. */
import { Array, Schema } from "effect";

import { AdminId, ContactId, CustomerId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { CountryCode, CurrencyCode, Email } from "./Text.ts";
import { AfterAnswer, ContactPermission, Permission, StaffNotice } from "./Vocabulary.ts";

/** The two sides of wsctl, each with its own accounts and its own form to sign in. */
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
  signature: Schema.String,
  afterAnswer: AfterAnswer,
});
export type StaffSession = typeof StaffSession.Type;

/** Someone who is signed in to the account of a customer. */
export const CustomerSession = Schema.Struct({
  id: CustomerId,
  /** The name and the address of the account. */
  name: Schema.String,
  email: Email,
  /** Who it is, if it is not the owner. */
  as: Schema.TaggedUnion({
    Owner: {},
    Contact: { id: ContactId, name: Schema.String },
    /** An administrator acts for the customer. */
    Staff: { id: AdminId, name: Schema.String },
  }),
  permissions: Schema.Array(ContactPermission),
  currency: CurrencyCode,
  language: Language,
  region: Schema.NullOr(CountryCode),
  timeZone: Schema.NullOr(Schema.String),
  /** Whether the owner has shown that the address is theirs. */
  isVerified: Schema.Boolean,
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
  disputes: "billing.disputes",
  domains: "services",
};

/** Whether someone who is signed in to an account may do what needs `needed`. Staff who act for it count as its owner. */
export const mayAccess = ({ as, permissions }: CustomerSession, needed: ContactPermission | "any" | "owner"): boolean =>
  needed === "any" || as._tag !== "Contact" || (needed !== "owner" && Array.contains(permissions, needed));
