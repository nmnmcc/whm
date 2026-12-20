/**
 * The messages wsctl sends. Each names the records it is about, and its
 * template gets those and nothing else.
 */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import {
  CustomerId,
  DomainId,
  FailureId,
  InvoiceId,
  OrderId,
  QuoteId,
  ServiceId,
  TaxIdCheckId,
  TemplateId,
  TicketId,
  TicketReplyId,
} from "./Ids.ts";
import { Money } from "./Money.ts";
import { Body, Line } from "./Text.ts";
import { inEach, inSomeLanguage } from "./Translated.ts";
import { type MailKind, RefusedMail, type StaffNotice } from "./Vocabulary.ts";

/** What someone writes to be sent. Variables in it are filled in for each reader. */
export const Draft = Schema.Struct({ subject: Line, body: Body });
export type Draft = typeof Draft.Type;

/** Drafts in any number of languages. A reader whose language is missing gets something else. */
export const Drafts = inEach(Draft);
export type Drafts = typeof Drafts.Type;

export const TranslatedDraft = Drafts.check(inSomeLanguage);

export const matters = {
  /** A customer, and all that they have. */
  Customer: { id: CustomerId },
  Service: { id: ServiceId },
  Domain: { id: DomainId },
  Invoice: { id: InvoiceId },
};

/** What a mail that staff write is about. Its text can name the facts of that. */
export const Matter = Schema.TaggedUnion(matters);
export type Matter = typeof Matter.Type;

export const Topic = Schema.Literals(Struct.keys(Matter.cases));
export type Topic = typeof Topic.Type;

const Link = Schema.String;

export const Message = Schema.TaggedUnion({
  Welcome: {},
  VerifyEmail: { link: Link },
  ResetPassword: { link: Link },
  /** Someone else made an account for them; the link lets them choose a password. */
  Invitation: { link: Link },
  /** Goes to the address that an account had before. */
  EmailChanged: { email: Schema.String },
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
  DomainTransferBegun: { domainId: DomainId },
  DomainTransferred: { domainId: DomainId },
  /** It did not come, for a reason in the words of the registrar. */
  DomainTransferFailed: { domainId: DomainId, reason: Schema.String },
  DomainRenewed: { domainId: DomainId },
  /** Before a domain expires, after it has, and when nobody can renew it any more. */
  DomainExpiring: { domainId: DomainId },
  DomainExpired: { domainId: DomainId },
  DomainEnded: { domainId: DomainId },
  TicketOpened: { replyId: TicketReplyId },
  TicketReplied: { replyId: TicketReplyId },
  /** Nobody has got what someone wrote to a department. */
  MailRefused: { subject: Schema.String, reason: RefusedMail },
  QuoteDelivered: { quoteId: QuoteId },
  CommissionPaid: { amount: Money },
  /** An authority says that the tax number of the customer is not valid. */
  TaxIdUnknown: { checkId: TaxIdCheckId },
  /** Written by staff for one occasion. */
  Custom: {
    draft: TranslatedDraft,
    about: Matter,
    /** The template that it began with, which says who sends it and what goes along. */
    templateId: Schema.NullOr(TemplateId),
    /** News and offers, which only those get who want them. */
    isMarketing: Schema.Boolean,
  },
  StaffNewOrder: { orderId: OrderId },
  StaffTicket: { replyId: TicketReplyId },
  /** Someone has written to a ticket in which they have no part. */
  StaffHeldMail: { replyId: TicketReplyId },
  /** Goes to the one to whom a colleague has given a ticket. */
  StaffAssignment: { ticketId: TicketId },
  /** Something that wsctl was to do by itself has failed for good. */
  StaffFailure: { failureId: FailureId },
  /** Where registrars knew something else of domains than what was recorded here, as it was summed up on a day. */
  StaffDomains: { day: CalendarDate },
});
export type Message = typeof Message.Type;

export const MessageName = Schema.Literals(Struct.keys(Message.cases));
export type MessageName = typeof MessageName.Type;

/** The messages that tell of the expiry of a domain. Registrars have to prove that they were sent. */
export const ExpiryMessage = MessageName.pick(["DomainExpiring", "DomainExpired", "DomainEnded"]);
export type ExpiryMessage = typeof ExpiryMessage.Type;

/** A message whose link lets its reader into an account. Nobody else may get it. */
export type PrivateMessage = Extract<Message, { readonly link: string }>;
export type OpenMessage = Exclude<Message, PrivateMessage>;

/** The messages that go to whoever among the staff wants them, and what that is. */
export const noticeOf = {
  StaffNewOrder: "orders",
  StaffTicket: "tickets",
  StaffHeldMail: "tickets",
  StaffFailure: "failures",
  StaffDomains: "domains",
} as const satisfies Partial<Record<MessageName, StaffNotice>>;
export type StaffMessage = Extract<Message, { readonly _tag: keyof typeof noticeOf }>;

/** What words are for: a message of wsctl, or whatever staff write about a topic. */
export type Purpose = Exclude<MessageName, "Custom"> | Topic;

export const purposeOf = (message: Message): Purpose => (message._tag === "Custom" ? message.about._tag : message._tag);

export const kinds: Record<Purpose, MailKind> = {
  Welcome: "general",
  VerifyEmail: "general",
  ResetPassword: "general",
  Invitation: "general",
  EmailChanged: "general",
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
  DomainTransferBegun: "domain",
  DomainTransferred: "domain",
  DomainTransferFailed: "domain",
  DomainRenewed: "domain",
  DomainExpiring: "domain",
  DomainExpired: "domain",
  DomainEnded: "domain",
  TicketOpened: "support",
  TicketReplied: "support",
  MailRefused: "support",
  QuoteDelivered: "invoice",
  CommissionPaid: "affiliate",
  TaxIdUnknown: "invoice",
  Customer: "general",
  Service: "product",
  Domain: "domain",
  Invoice: "invoice",
  StaffNewOrder: "staff",
  StaffTicket: "staff",
  StaffHeldMail: "staff",
  StaffAssignment: "staff",
  StaffFailure: "staff",
  StaffDomains: "staff",
};
