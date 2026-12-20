/**
 * The messages whm sends. Each names the records it is about, and its
 * template gets those and nothing else.
 */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import {
  CustomerId,
  DeliveryId,
  DomainId,
  FailureId,
  InvoiceId,
  OrderId,
  QuoteId,
  ServiceId,
  TicketId,
  TicketReplyId,
  TodoId,
} from "./Ids.ts";
import { Money } from "./Money.ts";
import { Body, Line } from "./Text.ts";
import { inEach, inSomeLanguage } from "./Translated.ts";
import { type MailKind, ProfileField, type StaffNotice } from "./Vocabulary.ts";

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
  /** A customer wants a service to end. */
  StaffCancellation: { serviceId: ServiceId },
  /** A customer has changed what they say about themselves. */
  StaffProfile: { customerId: CustomerId, changed: Schema.Array(ProfileField) },
  /** Goes to the one to whom a colleague has given a ticket. */
  StaffAssignment: { ticketId: TicketId },
  /** Something that whm was to do by itself has failed for good. */
  StaffFailure: { failureId: FailureId },
  /** Somebody has to do something. */
  StaffTodo: { todoId: TodoId },
  /** What the daily work has done on a day. */
  StaffSummary: { day: CalendarDate },
  /** Goes to the addresses that a hook leads to. */
  StaffEvent: { deliveryId: DeliveryId },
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
  StaffCancellation: "cancellations",
  StaffProfile: "profiles",
  StaffFailure: "failures",
  StaffTodo: "todos",
  StaffSummary: "summary",
} as const satisfies Partial<Record<MessageName, StaffNotice>>;
export type StaffMessage = Extract<Message, { readonly _tag: keyof typeof noticeOf }>;

export const kinds: Record<MessageName, MailKind> = {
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
  StaffCancellation: "staff",
  StaffProfile: "staff",
  StaffFailure: "staff",
  StaffTodo: "staff",
  StaffSummary: "staff",
  StaffEvent: "staff",
};
