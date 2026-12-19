/**
 * What happened, as the log keeps it. An entry is data and not a sentence, so
 * that everyone reads the log in their own language.
 */
import { Schema } from "effect";

import { DomainId, InvoiceId, OrderId, QuoteId, ServiceId, TicketId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { HostName } from "./Text.ts";
import { CancelKind } from "./Vocabulary.ts";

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
  "announcement",
  "apiKey",
  "article",
  "cannedReply",
  "category",
  "contact",
  "currency",
  "customer",
  "customerGroup",
  "department",
  "gateway",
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
  "ticket",
  "tld",
]);
export type RecordKind = typeof RecordKind.Type;

const Text = Schema.String;
const Invoice = { invoiceId: InvoiceId, invoice: Text };
const Order = { orderId: OrderId, order: Text };
const Service = { serviceId: ServiceId, service: Text };
const Domain = { domainId: DomainId, domain: HostName };

export const Activity = Schema.TaggedUnion({
  InvoiceCreated: { ...Invoice, total: Money },
  InvoiceIssued: Invoice,
  InvoiceEdited: Invoice,
  InvoiceReduced: Invoice,
  InvoiceCancelled: Invoice,
  InvoicePaid: Invoice,
  LateFeeAdded: { ...Invoice, fee: Money },
  PaymentReceived: { ...Invoice, amount: Money, gateway: Text, reference: Text },
  PaymentRefunded: { ...Invoice, amount: Money, reference: Text },
  PaymentCredited: { ...Invoice, amount: Money, reference: Text },
  ChargeFailed: { ...Invoice, gateway: Text, reason: Text },
  CreditAdjusted: { amount: Money, note: Text },
  PayMethodKept: { label: Text },
  PayMethodRemoved: { label: Text },

  OrderPlaced: Order,
  OrderAccepted: Order,
  OrderCancelled: Order,
  OrderMarkedFraud: Order,

  ServiceEdited: Service,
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

  QuoteDelivered: { quoteId: QuoteId, quote: Text },
  QuoteAccepted: { quoteId: QuoteId, quote: Text, ...Invoice },

  TicketOpened: { ticketId: TicketId, ticket: Text },

  AccountCreated: {},
  AccountClosed: {},
  ProfileChanged: {},
  EmailChanged: { email: Text },
  EmailVerified: {},
  PasswordChanged: {},
  PasswordResetRequested: {},
  TotpEnabled: {},
  TotpDisabled: {},
  SignedIn: {},
  /** An administrator began to act for the customer. */
  ActingBegun: {},

  RecordSaved: { record: RecordKind, name: Text },
  RecordDeleted: { record: RecordKind, name: Text },
  DailyWorkDone: { failures: Schema.Int },
});
export type Activity = typeof Activity.Type;
