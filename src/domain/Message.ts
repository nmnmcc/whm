/**
 * The messages whm sends. Each names the records it is about, and its
 * template gets those and nothing else.
 */
import { Schema, Struct } from "effect";

import {
  ContactId,
  CustomerId,
  DomainId,
  FailureId,
  InvoiceId,
  OrderId,
  QuoteId,
  ServiceId,
  TicketId,
  TicketReplyId,
} from "./Ids.ts";
import { Money } from "./Money.ts";
import { Body, Line } from "./Text.ts";
import { inEach, inSomeLanguage } from "./Translated.ts";
import { LockableField, type MailKind, SignInChange, type StaffNotice } from "./Vocabulary.ts";

/** What someone writes to be sent. Variables in it are filled in for each reader. */
export const Draft = Schema.Struct({ subject: Line, body: Body });
export type Draft = typeof Draft.Type;

/** Drafts in any number of languages. A reader whose language is missing gets something else. */
export const Drafts = inEach(Draft);
export type Drafts = typeof Drafts.Type;

export const TranslatedDraft = Drafts.check(inSomeLanguage);

const Link = Schema.String;

export const Message = Schema.TaggedUnion({
  Welcome: {},
  VerifyEmail: { link: Link },
  ResetPassword: { link: Link },
  /** Someone else made an account for them; the link lets them choose a password. */
  Invitation: { link: Link },
  /** The owner of an account asks a contact to come in. */
  AccountInvitation: { contactId: ContactId, link: Link },
  /** Goes to the address with which someone signed in before. */
  EmailChanged: { email: Schema.String },
  /** Goes to the one whose sign-in was changed. */
  SignInChanged: { change: SignInChange },
  /** Goes to where everything about an account was sent before. */
  AddressChanged: { email: Schema.String },
  /** Goes to both the former owner of an account and the new one. */
  OwnerChanged: { customerId: CustomerId },
  OrderConfirmation: { orderId: OrderId },
  InvoiceCreated: { invoiceId: InvoiceId },
  InvoiceReminder: { invoiceId: InvoiceId },
  InvoiceOverdue: { invoiceId: InvoiceId },
  InvoicePaid: { invoiceId: InvoiceId },
  PaymentFailed: { invoiceId: InvoiceId },
  ServiceWelcome: { serviceId: ServiceId },
  ServiceSuspended: { serviceId: ServiceId },
  ServiceUnsuspended: { serviceId: ServiceId },
  DomainRegistered: { domainId: DomainId },
  DomainTransferred: { domainId: DomainId },
  DomainRenewed: { domainId: DomainId },
  TicketOpened: { replyId: TicketReplyId },
  TicketReplied: { replyId: TicketReplyId },
  QuoteDelivered: { quoteId: QuoteId },
  CommissionPaid: { amount: Money },
  /** Written by staff for one occasion. */
  Custom: {
    draft: TranslatedDraft,
    /** News and offers, which only those get who want them. */
    isMarketing: Schema.Boolean,
  },
  StaffNewOrder: { orderId: OrderId },
  StaffTicket: { replyId: TicketReplyId },
  /** Goes to the one to whom a colleague has given a ticket. */
  StaffAssignment: { ticketId: TicketId },
  /** A customer has changed what they say about themselves. */
  StaffProfileChanged: {
    customerId: CustomerId,
    changes: Schema.Array(Schema.Struct({ field: LockableField, before: Schema.String, after: Schema.String })),
  },
  /** Something that whm was to do by itself has failed for good. */
  StaffFailure: { failureId: FailureId },
  /** Someone has tried to sign in as an administrator, and cannot go on for a while. */
  StaffVisitorBlocked: { network: Schema.String, email: Schema.String, until: Schema.DateTimeUtc },
});
export type Message = typeof Message.Type;

export const MessageName = Schema.Literals(Struct.keys(Message.cases));
export type MessageName = typeof MessageName.Type;

/** A message whose link lets its reader into an account. Nobody else may get it. */
export type PrivateMessage = Extract<Message, { readonly link: string }>;
export type OpenMessage = Exclude<Message, PrivateMessage>;

/** The messages that go to whoever among the staff wants them, and what that is. */
export const noticeOf = {
  StaffNewOrder: "orders",
  StaffTicket: "tickets",
  StaffProfileChanged: "customers",
  StaffFailure: "failures",
  StaffVisitorBlocked: "security",
} as const satisfies Partial<Record<MessageName, StaffNotice>>;
export type StaffMessage = Extract<Message, { readonly _tag: keyof typeof noticeOf }>;

export const kinds: Record<MessageName, MailKind> = {
  Welcome: "general",
  VerifyEmail: "general",
  ResetPassword: "general",
  Invitation: "general",
  AccountInvitation: "general",
  EmailChanged: "general",
  SignInChanged: "general",
  AddressChanged: "general",
  OwnerChanged: "general",
  OrderConfirmation: "product",
  InvoiceCreated: "invoice",
  InvoiceReminder: "invoice",
  InvoiceOverdue: "invoice",
  InvoicePaid: "invoice",
  PaymentFailed: "invoice",
  ServiceWelcome: "product",
  ServiceSuspended: "product",
  ServiceUnsuspended: "product",
  DomainRegistered: "domain",
  DomainTransferred: "domain",
  DomainRenewed: "domain",
  TicketOpened: "support",
  TicketReplied: "support",
  QuoteDelivered: "invoice",
  CommissionPaid: "affiliate",
  Custom: "general",
  StaffNewOrder: "staff",
  StaffTicket: "staff",
  StaffAssignment: "staff",
  StaffProfileChanged: "staff",
  StaffFailure: "staff",
  StaffVisitorBlocked: "staff",
};
