/** What whm does by itself, later and outside of transactions, and how it fails. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Rule } from "./Errors.ts";
import { CustomerId, DomainId, InvoiceId, ServiceId } from "./Ids.ts";
import { Message } from "./Message.ts";
import { Email } from "./Text.ts";

/**
 * What is done to the account of a service, and why. The reason is looked at
 * again when the work begins: who has paid meanwhile, for example, is not
 * suspended.
 */
export const ServiceJob = Schema.Literals([
  "create",
  "change",
  "suspendOverdue",
  "unsuspendPaid",
  "terminateOverdue",
  "terminateRequested",
  "terminateWithdrawn",
]);
export type ServiceJob = typeof ServiceJob.Type;

export const DomainJob = Schema.Literals(["register", "transfer", "renew", "sync"]);
export type DomainJob = typeof DomainJob.Type;

/** Who gets a message: a customer and the contacts who asked for copies, or the addresses given. */
export const Recipient = Schema.TaggedUnion({
  Customer: { id: CustomerId },
  Addresses: { customerId: Schema.NullOr(CustomerId), to: Schema.Array(Email) },
  Staff: {},
});
export type Recipient = typeof Recipient.Type;

export const Job = Schema.TaggedUnion({
  Provision: { serviceId: ServiceId, work: ServiceJob },
  Registrar: { domainId: DomainId, work: DomainJob },
  /** Pays an invoice with the payment method kept for it. */
  Charge: { invoiceId: InvoiceId },
  Mail: { recipient: Recipient, message: Message },
  Daily: { day: CalendarDate },
});
export type Job = typeof Job.Type;

/** Every kind of work, by the name under which people read about it. */
export const Task = Schema.Literals([...ServiceJob.literals, ...DomainJob.literals, "charge", "mail", "daily"]);
export type Task = typeof Task.Type;

export const taskOf = Job.match({
  Provision: ({ work }): Task => work,
  Registrar: ({ work }): Task => work,
  Charge: (): Task => "charge",
  Mail: (): Task => "mail",
  Daily: (): Task => "daily",
});

/** Why a job was given up. */
export const Trouble = Schema.TaggedUnion({
  /** A rule of whm stands against it. */
  Rule: { rule: Rule, detail: Schema.NullOr(Schema.String) },
  /** Another system did not do it, in its own words. */
  Elsewhere: { detail: Schema.String },
  /** Something in whm is broken. */
  Fault: { detail: Schema.String },
});
export type Trouble = typeof Trouble.Type;
