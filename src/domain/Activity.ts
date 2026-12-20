/**
 * What happened, as the log keeps it. An entry is data and not a sentence, so
 * that everyone reads the log in their own language.
 */
import { Schema } from "effect";

import { DomainId, InvoiceId, OrderId, QuoteId, ServiceId, TicketId } from "./Ids.ts";
import { Task } from "./Job.ts";
import { Money } from "./Money.ts";
import { Rate } from "./Rate.ts";
import { CountryCode, HostName } from "./Text.ts";
import { CancelKind, CustomerStatus } from "./Vocabulary.ts";

/** What is done to the account of a service at its panel. */
export const ServiceAction = Schema.Literals([
  "create",
  "suspend",
  "unsuspend",
  "terminate",
  "change",
  "password",
  "login",
]);
export type ServiceAction = typeof ServiceAction.Type;

/** What is done to a domain at its registrar. */
export const DomainAction = Schema.Literals([
  "register",
  "transfer",
  "renew",
  "sync",
  "nameservers",
  "lock",
  "unlock",
  "authCode",
]);
export type DomainAction = typeof DomainAction.Type;

/** What staff keep in lists and edit there. */
export const RecordKind = Schema.Literals([
  "addon",
  "admin",
  "affiliate",
  "announcement",
  "apiKey",
  "article",
  "block",
  "mail_domain",
  "identity_provider",
  "captcha",
  "application",
  "authority",
  "cannedReply",
  "category",
  "contact",
  "currency",
  "customer",
  "customerGroup",
  "department",
  "gateway",
  "mailAccount",
  "mailFilter",
  "networkIssue",
  "optionGroup",
  "product",
  "productGroup",
  "promotion",
  "quote",
  "registrar",
  "role",
  "server",
  "settings",
  "taxRule",
  "template",
  "tld",
  "user",
]);
export type RecordKind = typeof RecordKind.Type;

const Text = Schema.String;
const Invoice = { invoiceId: InvoiceId, invoice: Text };
const Order = { orderId: OrderId, order: Text };
const Service = { serviceId: ServiceId, service: Text };
const Domain = { domainId: DomainId, domain: HostName };
const Ticket = { ticketId: TicketId, ticket: Text };

export const Activity = Schema.TaggedUnion({
  /** A draft has no number yet. */
  DraftCreated: { invoiceId: InvoiceId, total: Money },
  DraftEdited: { invoiceId: InvoiceId },
  DraftCancelled: { invoiceId: InvoiceId },
  InvoiceCreated: { ...Invoice, total: Money },
  InvoiceIssued: Invoice,
  InvoiceEdited: Invoice,
  InvoiceReduced: Invoice,
  InvoiceCancelled: Invoice,
  /** It was cancelled, and what it was for is free of charge. */
  InvoiceWaived: Invoice,
  InvoicePaid: Invoice,
  LateFeeAdded: { ...Invoice, fee: Money },
  PaymentReceived: { ...Invoice, amount: Money, gateway: Text, reference: Text },
  PaymentRefunded: { ...Invoice, amount: Money, reference: Text },
  PaymentCredited: { ...Invoice, amount: Money, reference: Text },
  ChargeFailed: { ...Invoice, gateway: Text, reason: Text },
  CreditAdjusted: { amount: Money, note: Text },
  PayMethodKept: { label: Text },
  /** It is the one that is charged by itself from now on. */
  PayMethodPreferred: { label: Text },
  PayMethodRemoved: { label: Text },

  OrderPlaced: Order,
  OrderAccepted: Order,
  OrderCancelled: Order,
  OrderMarkedFraud: Order,

  ServiceEdited: Service,
  /** Staff looked up its password. */
  ServicePasswordShown: Service,
  ServiceActed: { ...Service, action: ServiceAction },
  CancellationRequested: { ...Service, kind: CancelKind },
  CancellationDismissed: Service,
  UpgradeApplied: Service,
  AddonOrdered: { ...Service, addon: Text },

  DomainEdited: Domain,
  DomainActed: { ...Domain, action: DomainAction },
  AutoRenewChanged: { ...Domain, on: Schema.Boolean },

  AffiliateJoined: {},
  CommissionPaid: { amount: Money },
  CommissionApproved: { amount: Money },
  CommissionReversed: { amount: Money },
  /** Staff have paid it by themselves. */
  CommissionSettled: { amount: Money, reference: Text },

  QuoteDelivered: { quoteId: QuoteId, quote: Text },
  QuoteAccepted: { quoteId: QuoteId, quote: Text, ...Invoice },
  QuoteDeclined: { quoteId: QuoteId, quote: Text },

  TicketOpened: Ticket,
  TicketReplied: Ticket,
  /** Staff wrote something that only staff see. */
  TicketNoted: Ticket,
  /** Staff let a mail in whose sender had no part in the ticket, or did without it. */
  TicketMailAdmitted: { ...Ticket, sender: Text },
  TicketMailDismissed: { ...Ticket, sender: Text },
  TicketEdited: Ticket,
  TicketClosed: Ticket,

  /** What staff wrote to one customer or to several. */
  MessageSent: { subject: Text, customers: Schema.Int },

  AccountCreated: {},
  AccountClosed: {},
  /** Staff, the daily work or an order has changed whether the customer counts as one that is there. */
  AccountMarked: { status: CustomerStatus.pick(["active", "inactive"]) },
  /** Someone who can get into several accounts went on in this one. */
  AccountEntered: {},
  /** Someone has followed an invitation into the account. */
  AccountJoined: {},
  AccountLeft: {},
  /** The account belongs to somebody else from now on. */
  OwnerChanged: { owner: Text },
  ProfileChanged: {},
  /** Invoices are written to a contact from now on, or to the customer again. */
  PayerChanged: { payer: Schema.NullOr(Text) },
  MailsChosen: {},
  /** They want news and offers, as these words of the operator asked them, or those of wsctl. */
  ConsentGiven: { words: Schema.NullOr(Text) },
  ConsentWithdrawn: {},
  EmailChanged: { email: Text },
  EmailVerified: {},
  /** What an authority said about the number of the customer. */
  TaxIdConfirmed: { taxId: Text },
  TaxIdUnknown: { taxId: Text },
  PasswordChanged: {},
  PasswordResetRequested: {},
  TotpEnabled: {},
  TotpDisabled: {},
  PasskeyAdded: { name: Text },
  PasskeyRemoved: { name: Text },
  RecoveryCodesRenewed: {},
  RecoveryCodeUsed: {},
  /** Staff let someone in who has lost everything that they could show besides the password. */
  SecondStepsRemoved: {},
  SignedIn: {},
  SignInFailed: {},
  /** Someone can come into the account with a link, for some minutes. */
  EntryLinkMade: { name: Text },
  /** An account at another service with which they sign in. */
  IdentityConnected: { name: Text },
  IdentityDisconnected: { name: Text },
  /** Another program of the operator, which learns who they are. */
  ApplicationAllowed: { name: Text },
  ApplicationWithdrawn: { name: Text },
  ApplicationSecretRenewed: { name: Text },
  PhonePinMade: {},
  /** Staff compared what somebody said on the phone with the PIN of this person. */
  PhonePinCompared: { isRight: Schema.Boolean },
  EntryLinksAllowed: { on: Schema.Boolean },
  /** Nobody signs in as staff from there for a while, as too many have failed. */
  VisitorBlocked: { network: Text },
  /** An administrator began to act for the customer. */
  ActingBegun: {},

  RecordSaved: { record: RecordKind, name: Text },
  RecordDeleted: { record: RecordKind, name: Text },
  RecordsArranged: { record: RecordKind },
  /** Rules for the member states of the European Union that had none. */
  UnionRulesAdded: { rules: Schema.Int },
  /** A rule has followed the rate that its state publishes. */
  TaxRateChanged: { country: CountryCode, before: Rate, rate: Rate },
  /** What staff did about a job that was given up. */
  JobRetried: { task: Task, subject: Text },
  JobDismissed: { task: Task, subject: Text },
  DailyWorkOrdered: {},
  DailyWorkDone: { failures: Schema.Int },
});
export type Activity = typeof Activity.Type;
