/** What a message is about, if that is one of the things that an account has, and not the account itself. */
import { Effect, Predicate } from "effect";

import { type CustomerId, InvoiceId } from "#domain/Ids";
import { AccountMatter } from "#domain/Matter";
import type { Message } from "#domain/Message";

import { Database } from "../database/Database.ts";

type Id<Name extends AccountMatter["_tag"]> = Extract<AccountMatter, { readonly _tag: Name }>["id"] | null | undefined;

const invoice = (id: Id<"Invoice">) => (Predicate.isNullish(id) ? null : AccountMatter.cases.Invoice.make({ id }));
const service = (id: Id<"Service">) => (Predicate.isNullish(id) ? null : AccountMatter.cases.Service.make({ id }));
const ticket = (id: Id<"Ticket">) => (Predicate.isNullish(id) ? null : AccountMatter.cases.Ticket.make({ id }));
const project = (id: Id<"Project">) => (Predicate.isNullish(id) ? null : AccountMatter.cases.Project.make({ id }));
const quote = (id: Id<"Quote">) => (Predicate.isNullish(id) ? null : AccountMatter.cases.Quote.make({ id }));

/** Messages name records of many kinds. What these belong to is looked up. */
export const matterOf = Effect.fn("Matters.matterOf")(function* (message: Message) {
  const { read } = yield* Database;
  if (message._tag === "Custom") return message.about._tag === "Customer" ? null : message.about;
  if (message._tag === "PaymentReminder") return message.invoices.length === 1 ? invoice(message.invoices[0]) : null;
  if (message._tag === "QuoteMessage" || message._tag === "StaffQuoteMessage") {
    return quote((yield* read.query.quoteMessages.findFirst({ where: { id: message.messageId } }))?.quoteId);
  }
  if ("messageId" in message) {
    return project((yield* read.query.projectMessages.findFirst({ where: { id: message.messageId } }))?.projectId);
  }
  if ("taskId" in message) {
    return project((yield* read.query.projectTasks.findFirst({ where: { id: message.taskId } }))?.projectId);
  }
  if ("projectId" in message) return project(message.projectId);
  if ("invoiceId" in message) return invoice(message.invoiceId);
  // Several invoices that are paid at once are no single thing.
  if ("payableId" in message) {
    return invoice((yield* read.query.invoices.findFirst({ where: { id: InvoiceId.make(message.payableId) } }))?.id);
  }
  if ("correctionId" in message) {
    return invoice((yield* read.query.corrections.findFirst({ where: { id: message.correctionId } }))?.invoiceId);
  }
  if ("orderId" in message) return AccountMatter.cases.Order.make({ id: message.orderId });
  if ("quoteId" in message) return quote(message.quoteId);
  if ("domainId" in message) return AccountMatter.cases.Domain.make({ id: message.domainId });
  if ("serviceId" in message) return service(message.serviceId);
  if ("requestId" in message) {
    return service((yield* read.query.cancelRequests.findFirst({ where: { id: message.requestId } }))?.serviceId);
  }
  if ("meterId" in message) {
    return service((yield* read.query.meters.findFirst({ where: { id: message.meterId } }))?.serviceId);
  }
  if ("fileId" in message) {
    return service((yield* read.query.customerFiles.findFirst({ where: { id: message.fileId } }))?.serviceId);
  }
  if ("ticketId" in message) return ticket(message.ticketId);
  if ("replyId" in message) {
    return ticket((yield* read.query.ticketReplies.findFirst({ where: { id: message.replyId } }))?.ticketId);
  }
  if ("feeId" in message) {
    return ticket((yield* read.query.ticketFees.findFirst({ where: { id: message.feeId } }))?.ticketId);
  }
  return null;
});

/** Whether an account has the thing that a message is about, which can have gone to another account since. */
export const isAboutOwn = Effect.fn("Matters.isAboutOwn")(function* (message: Message, customerId: CustomerId) {
  const matter = yield* matterOf(message);
  if (matter === null) return true;
  const { query } = (yield* Database).read;
  const own = <Name>({ id }: { readonly id: Name }) => ({ where: { id, customerId }, columns: { id: true } }) as const;
  const found = yield* AccountMatter.match(matter, {
    Service: (named) => query.services.findFirst(own(named)),
    Domain: (named) => query.domains.findFirst(own(named)),
    Invoice: (named) => query.invoices.findFirst(own(named)),
    Order: (named) => query.orders.findFirst(own(named)),
    Quote: (named) => query.quotes.findFirst(own(named)),
    Ticket: (named) => query.tickets.findFirst(own(named)),
    Project: (named) => query.projects.findFirst(own(named)),
  });
  return found !== undefined;
});
