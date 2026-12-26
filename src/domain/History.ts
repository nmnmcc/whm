/** What happened to something that a customer has, as they may read it. */
import { Record, Schema, Struct } from "effect";

import { Activity } from "./Activity.ts";
import { ActivityId } from "./Ids.ts";
import { RecordId } from "./Matter.ts";
import { ActorKind, type ContactPermission } from "./Vocabulary.ts";

/** Who did something, with the name if whoever reads it may know that one. */
export const Doer = Schema.Struct({ kind: ActorKind, name: Schema.NullOr(Schema.String) });
export type Doer = typeof Doer.Type;

/**
 * What a customer is told of, and what someone must be allowed to see in the account to be told of it. Payments that
 * failed are not among it, as they have the words of the provider, which are for staff.
 */
export const needsOfHistory = {
  AccountCreated: "profile",
  ProfileChanged: "profile",
  EmailChanged: "profile",
  ReceivingChosen: "profile",
  EntryLinksAllowed: "profile",
  PayerChanged: "profile",
  MailsChosen: "profile",
  ConsentGiven: "profile",
  ConsentWithdrawn: "profile",
  TaxIdConfirmed: "profile",
  TaxIdUnknown: "profile",
  AccountOffered: "profile",
  OfferWithdrawn: "profile",
  OfferDeclined: "profile",
  OwnerChanged: "profile",

  OrderPlaced: "orders",
  OrderAccepted: "orders",
  OrderCancelled: "orders",
  OrderReopened: "orders",
  OrderNoted: "orders",

  InvoiceCreated: "billing",
  InvoiceIssued: "billing",
  InvoiceEdited: "billing",
  InvoiceReduced: "billing",
  InvoiceCancelled: "billing",
  InvoiceDeferred: "billing",
  InvoiceReopened: "billing",
  InvoicePaid: "billing",
  LateFeeAdded: "billing",
  CreditNoteIssued: "billing",
  DebitNoteIssued: "billing",
  PaymentReceived: "billing",
  PaymentRefunded: "billing",
  PaymentLinkMade: "billing",
  PaymentLinkWithdrawn: "billing",
  MethodLinkSent: "billing",
  MethodLinkWithdrawn: "billing",
  QuoteMade: "quotes",

  ServiceActed: "services",
  ForwardConsentAsked: "domains",
  ForwardConsentGiven: "domains",
  ForwardConsentDeclined: "domains",
  PassGiven: "services",
  PassWithdrawn: "services",
  PassUsed: "services",
  MailboxMade: "services",
  MailboxChanged: "services",
  MailboxRemoved: "services",
  SiteForwardsChanged: "services",
  SiteBackupOrdered: "services",
  SiteBackupFailed: "services",
  SiteRestoreOrdered: "services",
  SiteRestored: "services",
  SiteRestoreFailed: "services",
  UnmatchedMailChanged: "services",
  AddressNamed: "services",
  CancellationRequested: "services",
  CancellationDismissed: "services",
  UsageLimitSet: "services",
  DueDayMoved: "services",
  UpgradeApplied: "services",
  ChangePlanned: "services",
  ChangeWithdrawn: "services",

  DomainActed: "domains",
  ZoneChanged: "domains",
  AutoRenewChanged: "domains",
  DomainExtraOrdered: "domains",
  DomainExtraEnded: "domains",
  DomainOffered: "domains",
  DomainOfferWithdrawn: "domains",
  DomainOfferDeclined: "domains",
} as const satisfies Partial<Record<Activity["_tag"], ContactPermission>>;

export const HistoryKind = Schema.Literals(Struct.keys(needsOfHistory));
export type HistoryKind = typeof HistoryKind.Type;

export const HistoryEntry = Schema.Struct({
  id: ActivityId,
  by: Doer,
  activity: Schema.Union(Record.values(Struct.pick(Activity.cases, HistoryKind.literals))),
  createdAt: Schema.DateTimeUtc,
});
export type HistoryEntry = typeof HistoryEntry.Type;

/** What somebody has done who was let in to an account. That they came is told as well. */
export const MemberDeed = Schema.Struct({
  id: ActivityId,
  activity: Schema.Union([...HistoryEntry.fields.activity.members, Activity.cases.AccountJoined]),
  createdAt: Schema.DateTimeUtc,
});
export type MemberDeed = typeof MemberDeed.Type;

/** Which part of what they have done: the first, or what comes after an entry. */
export const MemberDeeds = Schema.Struct({ before: Schema.optionalKey(ActivityId) });
export type MemberDeeds = typeof MemberDeeds.Type;

export const HistoryOfOwn = Schema.Struct({
  /** The ID of a service, a domain, an order or an invoice of the account. Without it, it is about the account itself. */
  about: Schema.optionalKey(RecordId),
  /** Only what is of this kind. */
  kind: Schema.optionalKey(HistoryKind),
  before: Schema.optionalKey(ActivityId),
});
export type HistoryOfOwn = typeof HistoryOfOwn.Type;
