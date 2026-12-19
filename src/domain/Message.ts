/**
 * The messages whm sends. Each names the records it is about, and its
 * template gets those and nothing else.
 */
import { Schema } from "effect";

import { DomainId, FailureId, InvoiceId, OrderId, QuoteId, ServiceId, TicketReplyId } from "./Ids.ts";
import { Money } from "./Money.ts";
import type { MailKind } from "./Vocabulary.ts";

const Link = Schema.String;

export const Message = Schema.TaggedUnion({
  Welcome: {},
  VerifyEmail: { link: Link },
  ResetPassword: { link: Link },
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
  Custom: { subject: Schema.String, body: Schema.String },
  StaffNewOrder: { orderId: OrderId },
  StaffTicket: { replyId: TicketReplyId },
  /** Something that whm was to do by itself has failed for good. */
  StaffFailure: { failureId: FailureId },
});
export type Message = typeof Message.Type;
export type MessageName = Message["_tag"];

export const kinds: Record<MessageName, MailKind> = {
  Welcome: "general",
  VerifyEmail: "general",
  ResetPassword: "general",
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
  StaffFailure: "staff",
};
