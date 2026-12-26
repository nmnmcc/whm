/** One question to everything that the staff may see. */
import { Schema, Struct } from "effect";

import { Cycle } from "./Cycle.ts";
import { DisputeState } from "./Disputes.ts";
import {
  BillableId,
  ContactId,
  DisputeId,
  DomainId,
  ProjectId,
  QuoteId,
  ServerId,
  TicketId,
  TransactionId,
} from "./Ids.ts";
import { MistakeEntry } from "./Logs.ts";
import { RecordId } from "./Matter.ts";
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
  Service: {
    service: ServiceName,
    status: ServiceStatus,
    /** What it costs in each period from now on. */
    recurring: Money,
    cycle: Cycle,
    customer: CustomerName,
  },
  Domain: {
    id: DomainId,
    name: HostName,
    status: DomainStatus,
    /** What it costs for so many years. */
    recurring: Money,
    years: Schema.Int,
    customer: CustomerName,
  },
  Invoice: { invoice: InvoiceName, total: Money, customer: CustomerName },
  Order: { order: OrderName, status: OrderStatus, total: Money, customer: CustomerName },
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
  Billable: { id: BillableId, description: Schema.String, amount: Money, customer: CustomerName },
  /** A payment that somebody disputes at the bank, by the name that the provider has for that. */
  Dispute: { id: DisputeId, reference: Schema.String, state: DisputeState, amount: Money, customer: CustomerName },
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
  Billable: "billing",
  Dispute: "billing",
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

/**
 * How well something fits: 0 if it says just what is looked for, 1 if it begins with that, 2 if one of its words
 * does, and 3 if it is anywhere in it. With 4 it is the customer who fits, and not what they have.
 */
export const Closeness = Schema.Literals(["0", "1", "2", "3", "4"]);

/** A place among all that is found. What comes next fits less well, is of a later kind, or is older. */
const SearchPlace = Schema.TemplateLiteralParser([Closeness, "~", HitKind, "~", RecordId]);
export type SearchPlace = typeof SearchPlace.Type;

export const SearchFilter = Schema.Struct({
  q: Search.fields.q,
  kind: Schema.optionalKey(HitKind),
  before: Schema.optionalKey(SearchPlace),
});
export type SearchFilter = typeof SearchFilter.Type;

/** Of each kind no more than this many are looked for and counted. */
export const mostOfKind = 1000;

/** All that is found, of every kind, with what fits best first. */
export const SearchList = Schema.Struct({
  /** How many there are of each kind of which there are any, whatever kind is asked for. */
  counts: Schema.Array(Schema.Struct({ kind: HitKind, count: Schema.Int })),
  entries: Schema.Array(
    Schema.Struct({
      hit: Hit,
      /** When something was last done with it or, for a customer, with anything of theirs. */
      changedAt: Schema.DateTimeUtc,
    }),
  ),
  next: Schema.NullOr(SearchPlace),
});
export type SearchList = typeof SearchList.Type;
