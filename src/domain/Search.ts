/** One question to everything that the staff may see. */
import { Schema, Struct } from "effect";

import { ContactId, DomainId, ProjectId, QuoteId, ServerId, TicketId, TransactionId } from "./Ids.ts";
import { MistakeEntry } from "./Logs.ts";
import { Money } from "./Money.ts";
import type { Permission } from "./Permission.ts";
import { ProjectStatus } from "./Projects.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";
import { HostName } from "./Text.ts";
import { TicketStatus } from "./TicketStatus.ts";
import { CustomerStatus, DomainStatus, OrderStatus, QuoteStage, ServiceStatus } from "./Vocabulary.ts";

/** A record that was found, with what one recognises it by. */
export const Hit = Schema.TaggedUnion({
  Customer: { customer: CustomerName, company: Schema.String, email: Schema.String, status: CustomerStatus },
  Contact: { id: ContactId, name: Schema.String, email: Schema.String, customer: CustomerName },
  Service: { service: ServiceName, status: ServiceStatus, customer: CustomerName },
  Domain: { id: DomainId, name: HostName, status: DomainStatus, customer: CustomerName },
  Invoice: { invoice: InvoiceName, total: Money, customer: CustomerName },
  Order: { order: OrderName, status: OrderStatus, customer: CustomerName },
  Quote: {
    id: QuoteId,
    number: Schema.String,
    subject: Schema.String,
    stage: QuoteStage,
    /** Whom it is for, with an account or without. */
    recipient: Schema.String,
  },
  Ticket: {
    id: TicketId,
    number: TicketNumber,
    subject: Schema.String,
    status: TicketStatus,
    requester: Schema.String,
  },
  Project: {
    id: ProjectId,
    title: Schema.String,
    status: ProjectStatus,
    /** Work that began for nobody yet has none. */
    customer: Schema.NullOr(CustomerName),
  },
  Server: { id: ServerId, name: Schema.String, hostname: HostName },
  Payment: {
    id: TransactionId,
    reference: Schema.String,
    amount: Money,
    customer: CustomerName,
  },
  /** A card that a customer keeps, by its last four digits. */
  Card: { label: Schema.String, customer: CustomerName },
  /** Something at which wsctl has failed, by the code that somebody was told. */
  Mistake: MistakeEntry.fields,
});
export type Hit = typeof Hit.Type;
export const HitKind = Schema.Literals(Struct.keys(Hit.cases));
export type HitKind = typeof HitKind.Type;

/** What somebody must be allowed to see so that records of a kind are found for them. */
export const needsOfHit: Readonly<Record<HitKind, Permission>> = {
  Customer: "customers",
  Contact: "customers",
  Service: "services",
  Domain: "services",
  Invoice: "billing",
  Order: "orders",
  Quote: "billing",
  Ticket: "support",
  Project: "projects",
  Server: "settings",
  Payment: "billing",
  Card: "billing",
  Mistake: "logs",
};

/**
 * Whether a text says enough to look for it. With less, half of all records
 * would be found, and no index helps. A name in Chinese, Japanese or Korean
 * can be complete with two letters.
 */
export const isEnough = (search: string): boolean =>
  /[^\s]{3}/u.test(search) || /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]{2}/u.test(search);

export const Search = Schema.Struct({
  /** Each of its words has to be in the record. */
  q: Schema.String.check(Schema.isMaxLength(200)),
  /** How many of each kind are wanted. */
  each: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 50 })),
  ),
});
export type Search = typeof Search.Type;

/** The kinds in the order of how well the best of each fits, and of each kind the best ones first. */
export const Found = Schema.Array(Schema.Struct({ kind: HitKind, entries: Schema.Array(Hit), isLast: Schema.Boolean }));
export type Found = typeof Found.Type;
