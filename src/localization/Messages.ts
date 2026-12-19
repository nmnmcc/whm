/**
 * The texts of whm in one language. Those that name a fact of the domain are
 * keyed by it, so that a language which lacks one of them does not compile.
 *
 * Whoever calls a message formats its numbers, amounts and dates beforehand.
 * A number that decides the form of a word is passed as a `Count`.
 */
import type { Activity } from "#domain/Activity";
import type { CreditReason } from "#domain/Credit";
import type { Cycle } from "#domain/Cycle";
import type { Rule } from "#domain/Errors";
import type { Task } from "#domain/Job";
import type { Suspension } from "#domain/Suspension";
import type {
  ActorKind,
  CancelKind,
  ContactPermission,
  CustomerStatus,
  DomainKind,
  DomainStatus,
  InvoiceStatus,
  IssueKind,
  IssueStatus,
  MailKind,
  OptionKind,
  OrderStatus,
  PayType,
  Permission,
  Priority,
  ProductKind,
  QuoteStage,
  ServiceStatus,
  Setup,
  TicketStatus,
} from "#domain/Vocabulary";

import type { Format } from "./Format.ts";
import type { Count } from "./Plural.ts";

/** A text for each case of a union, made from what the case holds. */
export type Cases<Union extends { readonly _tag: string }> = {
  readonly [Tag in Union["_tag"]]: (value: Extract<Union, { readonly _tag: Tag }>) => string;
};

/** The words on invoices. */
export interface InvoiceWords {
  /** What the payment of an invoice is called at the processor and on the statement of the customer. */
  readonly payment: (number: string, company: string) => string;
  /** A service or add-on together with the domain it is for. */
  readonly named: (name: string, domain: string) => string;
  readonly during: (what: string, period: string) => string;
  /** A configurable option and what was chosen. */
  readonly option: (name: string, choice: string) => string;
  readonly setupFee: (name: string) => string;
  readonly promotion: (code: string, name: string) => string;
  readonly registration: (domain: string, years: Count) => string;
  readonly transfer: (domain: string, years: Count) => string;
  readonly renewal: (domain: string, years: Count) => string;
  readonly change: (from: string, to: string) => string;
  readonly changedOptions: (name: string) => string;
  readonly quote: (number: string, subject: string) => string;
  readonly lateFee: string;
  readonly funds: string;
}

/** A name for each of the words that records use for their kinds and states. */
type Names<Word extends string> = Readonly<Record<Word, string>>;

export interface Vocabulary {
  readonly cycle: Names<Cycle>;
  readonly customerStatus: Names<CustomerStatus>;
  readonly contactPermission: Names<ContactPermission>;
  readonly permission: Names<Permission>;
  readonly productKind: Names<ProductKind>;
  readonly payType: Names<PayType>;
  readonly setup: Names<Setup>;
  readonly optionKind: Names<OptionKind>;
  readonly invoiceStatus: Names<InvoiceStatus>;
  readonly quoteStage: Names<QuoteStage>;
  readonly orderStatus: Names<OrderStatus>;
  readonly serviceStatus: Names<ServiceStatus>;
  readonly cancelKind: Names<CancelKind>;
  readonly domainKind: Names<DomainKind>;
  readonly domainStatus: Names<DomainStatus>;
  readonly ticketStatus: Names<TicketStatus>;
  readonly priority: Names<Priority>;
  readonly issueKind: Names<IssueKind>;
  readonly issueStatus: Names<IssueStatus>;
  readonly mailKind: Names<MailKind>;
  readonly actorKind: Names<ActorKind>;
  readonly task: Names<Task>;
}

export interface Messages {
  readonly vocabulary: Vocabulary;
  readonly invoice: InvoiceWords;
  /** Why credit changed. */
  readonly credit: (format: Format) => Cases<CreditReason>;
  /** What the log says. */
  readonly activity: (format: Format) => Cases<Activity>;
  /** Why a service is suspended. */
  readonly suspension: Cases<Suspension>;
  /** Why something was not done. */
  readonly rule: Readonly<Record<Rule, string>>;
}
