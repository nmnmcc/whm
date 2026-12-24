/** What the operator wants to know about the business: tables that the database computes, and the numbers of today. */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { CreditReason } from "./Credit.ts";
import { Shown } from "./CustomFields.ts";
import { Cycle } from "./Cycle.ts";
import { DailyState } from "./DailyWork.ts";
import { CertificateState, Leading } from "./Hosted.ts";
import { Language } from "./Language.ts";
import { Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { Span } from "./Spans.ts";
import { Suspension } from "./Suspension.ts";
import { CountryCode, HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import {
  EndCause,
  CustomerStatus,
  DocumentKind,
  DomainStatus,
  InvoiceStatus,
  OrderStatus,
  QuoteStage,
  ServiceStatus,
} from "./Vocabulary.ts";

/** How long an invoice is overdue. */
export const Age = Schema.Literals(["not_due", "up_to_30", "up_to_60", "up_to_90", "over_90"]);
export type Age = typeof Age.Type;

/** What is sold again and again. */
export const Source = Schema.Literals(["product", "addon", "domain"]);
export type Source = typeof Source.Type;

/** What a customer answered to the custom field that asks where they found the operator, if anything. */
export const Origin = Schema.Union([Shown, Schema.TaggedStruct("None", {})]);
export type Origin = typeof Origin.Type;

/** How often something is billed: a cycle, or for a domain the number of years for which it is registered. */
export const Term = Schema.Union([Cycle, Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }))]);
export type Term = typeof Term.Type;

/** One value of a table, by what it is, which decides how it is written. */
export const Cell = Schema.TaggedUnion({
  Count: { value: Schema.Int },
  Decimal: { value: Schema.Finite },
  Money: { value: Money },
  Rate: { value: Rate.Rate },
  Day: { value: CalendarDate },
  /** Known by its first day. */
  Month: { value: CalendarDate },
  /** A name, or what someone wrote. */
  Text: { value: Schema.Union([Schema.String, TranslatedLine]) },
  Domain: { value: HostName },
  Country: { value: CountryCode },
  /** The name by which wsctl knows a panel, a registrar or a processor. */
  Module: { value: Schema.String },
  /** A module that takes payments, or something else that money came from. */
  Gateway: { value: Schema.String },
  Registrar: { value: Schema.String },
  Age: { value: Age },
  EndCause: { value: EndCause },
  Source: { value: Source },
  Answer: { value: Schema.Boolean },
  CustomerStatus: { value: CustomerStatus },
  ServiceStatus: { value: ServiceStatus },
  DomainStatus: { value: DomainStatus },
  InvoiceStatus: { value: InvoiceStatus },
  Document: { value: DocumentKind },
  OrderStatus: { value: OrderStatus },
  QuoteStage: { value: QuoteStage },
  Cycle: { value: Cycle },
  Term: { value: Term },
  Origin: { value: Origin },
  Language: { value: Language },
  Leading: { value: Leading },
  Certificate: { value: CertificateState },
  Suspension: { value: Suspension },
  CreditReason: { value: CreditReason },
  /** Nothing is known, or there is no such thing. */
  Nothing: {},
});
export type Cell = typeof Cell.Type;
export type CellKind = Exclude<Cell["_tag"], "Nothing">;

/** A report about a period, or else about the present. */
const about = <Columns extends Readonly<Record<string, CellKind>>>(isDated: boolean, columns: Columns) => ({
  isDated,
  columns,
});

/** Every report with its columns. Amounts in different currencies are in rows of their own and never added up. */
export const reports = {
  /** Months without any income are in it too. */
  income: about(true, {
    month: "Month",
    currency: "Text",
    payments: "Count",
    received: "Money",
    refunded: "Money",
    fees: "Money",
    net: "Money",
  }),
  gateways: about(true, {
    gateway: "Module",
    currency: "Text",
    payments: "Count",
    received: "Money",
    refunded: "Money",
    fees: "Money",
    net: "Money",
  }),
  products: about(true, {
    product: "Text",
    currency: "Text",
    sold: "Count",
    stillActive: "Count",
    firstAmounts: "Money",
    invoiced: "Money",
  }),
  recurring: about(false, {
    source: "Source",
    product: "Text",
    currency: "Text",
    active: "Count",
    monthly: "Money",
  }),
  /** The next twelve months, this one included, by the days on which what renews is due. What is to end is not in it. */
  forecast: about(false, { month: "Month", currency: "Text", renewals: "Count", expected: "Money" }),
  /** Each month beside the same month a year before. Customers and their orders count in the currency of the customer. */
  year_on_year: about(true, {
    month: "Month",
    currency: "Text",
    net: "Money",
    netYearBefore: "Money",
    newCustomers: "Count",
    newCustomersYearBefore: "Count",
    orders: "Count",
    ordersYearBefore: "Count",
  }),
  taxes: about(true, {
    month: "Month",
    tax: "Text",
    rate: "Rate",
    currency: "Text",
    invoices: "Count",
    base: "Money",
    charged: "Money",
  }),
  /** For those who declare in one place what they sold to each state of the European Union. */
  tax_by_country: about(true, {
    country: "Country",
    rate: "Rate",
    currency: "Text",
    invoices: "Count",
    base: "Money",
    charged: "Money",
  }),
  /** For the summary of sales to companies that owe the tax themselves. */
  reverse_charge: about(true, {
    customer: "Text",
    vatNumber: "Text",
    country: "Country",
    currency: "Text",
    invoices: "Count",
    base: "Money",
  }),
  aging: about(false, { age: "Age", currency: "Text", invoices: "Count", outstanding: "Money" }),
  /** Months in which nobody came are in it too. */
  customers: about(true, { month: "Month", newCustomers: "Count", withService: "Count", orders: "Count" }),
  /** Accounts that are not closed, by the country of their address, with the services that run. Add-ons are none. */
  countries: about(false, { country: "Country", customers: "Count", withService: "Count", services: "Count" }),
  /** Customers who registered, by the month and what they answered to the field that asks where they found the operator. */
  origins: about(true, { month: "Month", origin: "Origin", customers: "Count" }),
  /**
   * How many services, add-ons and domains still live, and how many months
   * those that ended lived: from their registration until the day on which
   * they ended. What never ran, such as an order that was withdrawn, is not in it.
   */
  lifetimes: about(false, {
    source: "Source",
    product: "Text",
    cycle: "Term",
    live: "Count",
    ended: "Count",
    averageMonths: "Decimal",
    medianMonths: "Decimal",
  }),
  top_customers: about(true, {
    customer: "Text",
    email: "Text",
    currency: "Text",
    payments: "Count",
    net: "Money",
  }),
  credit: about(false, { customer: "Text", email: "Text", currency: "Text", credit: "Money" }),
  promotions: about(true, { code: "Text", currency: "Text", orders: "Count", ordered: "Money" }),
  affiliates: about(false, {
    customer: "Text",
    email: "Text",
    currency: "Text",
    visitors: "Count",
    referrals: "Count",
    earned: "Money",
    paidOut: "Money",
  }),
  cancellations: about(true, {
    requestedOn: "Day",
    customer: "Text",
    product: "Text",
    domain: "Domain",
    ending: "Day",
    cause: "EndCause",
    reason: "Text",
  }),
  domains: about(false, {
    domain: "Domain",
    customer: "Text",
    registrar: "Module",
    expiresOn: "Day",
    autoRenew: "Answer",
  }),
  /** What happened on each day. */
  daily: about(true, {
    day: "Day",
    newOrders: "Count",
    acceptedOrders: "Count",
    invoicesIssued: "Count",
    invoicesPaid: "Count",
    ticketsOpened: "Count",
    ticketsAnswered: "Count",
    cancellations: "Count",
  }),
  domain_notices: about(true, {
    domain: "Domain",
    customer: "Text",
    expiresOn: "Day",
    daysFromExpiry: "Count",
    recipient: "Text",
    sentOn: "Day",
  }),
  /** Services that are suspended now, those that are so the longest first. */
  suspended: about(false, {
    since: "Day",
    customer: "Text",
    product: "Text",
    domain: "Domain",
    reason: "Suspension",
  }),
  /** What came to the credit of accounts, day by day, and why. What was used of it is not in it. */
  credit_given: about(true, {
    day: "Day",
    customer: "Text",
    reason: "CreditReason",
    currency: "Text",
    amount: "Money",
  }),
  /** Those that need care first. */
  hosted_domains: about(false, {
    domain: "Domain",
    customer: "Text",
    server: "Text",
    leading: "Leading",
    addresses: "Text",
    certificate: "Certificate",
    issuer: "Text",
    validUntil: "Day",
    checkedOn: "Day",
  }),
  /** The money is that of a month, in the currency of the operator. */
  servers: about(false, {
    server: "Text",
    module: "Module",
    active: "Count",
    suspended: "Count",
    pending: "Count",
    limit: "Count",
    income: "Money",
    cost: "Money",
    margin: "Money",
  }),
  /** Sizes are in megabytes, as panels tell them; the shares are of the limits. */
  usage: about(false, {
    customer: "Text",
    product: "Text",
    domain: "Domain",
    server: "Text",
    day: "Day",
    disk: "Count",
    diskShare: "Rate",
    traffic: "Count",
    trafficShare: "Rate",
  }),
  support: about(true, {
    department: "Text",
    tickets: "Count",
    stillOpen: "Count",
    firstReplyHours: "Decimal",
    /** How many of the answers that somebody has said something about were useful. */
    useful: "Rate",
  }),
  tags: about(true, { tag: "Text", tickets: "Count", stillOpen: "Count" }),
  /** What each administrator answered customers, month by month. Notes among staff are not in it. */
  answers: about(true, { month: "Month", administrator: "Text", answers: "Count", tickets: "Count" }),
  scores: about(true, { administrator: "Text", opinions: "Count", rating: "Decimal" }),
  opinions: about(true, { givenOn: "Day", ticket: "Text", customer: "Text", rating: "Decimal", comment: "Text" }),
  /** Scores of two or less, each with the last answer of the one who was scored. */
  low_scores: about(true, {
    givenOn: "Day",
    ticket: "Text",
    administrator: "Text",
    score: "Count",
    comment: "Text",
    answer: "Text",
  }),
  /** Projects that were begun in the period, and how far they have come. */
  projects: about(true, {
    project: "Text",
    customer: "Text",
    responsible: "Text",
    createdOn: "Day",
    dueOn: "Day",
    isDone: "Answer",
    tasks: "Count",
    tasksDone: "Count",
    hours: "Decimal",
  }),
  /** Time that was worked in the period, by whom and on what. */
  project_time: about(true, { administrator: "Text", project: "Text", hours: "Decimal", billedHours: "Decimal" }),
  /** What was paid in the period for time worked on projects. Credit notes count against it. */
  project_money: about(true, { project: "Text", customer: "Text", currency: "Text", invoices: "Count", paid: "Money" }),
} as const;

export const ReportName = Schema.Literals(Struct.keys(reports));
export type ReportName = typeof ReportName.Type;

/** The columns of a report, and of all of them if none is named. */
export type ColumnName<Name extends ReportName = ReportName> = {
  readonly [N in Name]: keyof (typeof reports)[N]["columns"];
}[Name];

/** How many rows are shown. The file has all of them. */
export const mostRows = 500;

export const ReportView = Schema.Struct({
  name: ReportName,
  /** None if the report is about the present. */
  period: Schema.NullOr(Span),
  /** Cells in the order of the columns. */
  rows: Schema.Array(Schema.Array(Cell)),
  isComplete: Schema.Boolean,
});
export type ReportView = typeof ReportView.Type;

/** What waits for the staff, and how much there is of everything. */
export const Overview = Schema.Struct({
  pendingOrders: Schema.Int,
  overdueInvoices: Schema.Int,
  cancelRequests: Schema.Int,
  pendingServices: Schema.Int,
  /** Differences at registrars that staff have not decided about yet. */
  domainFindings: Schema.Int,
  failures: Schema.Int,
  activeServices: Schema.Int,
  activeDomains: Schema.Int,
  activeCustomers: Schema.Int,
  daily: DailyState,
});
export type Overview = typeof Overview.Type;

/** What came in so far, and what had come in by the same time one day, month or year before. */
const Compared = Schema.Struct({ now: Money, before: Money });

const Earned = Schema.Struct({ today: Compared, month: Compared, year: Compared });
export type Earned = typeof Earned.Type;

/** Money received today, in this month and in this year, less what was paid back. */
export const Income = Schema.Struct({
  /** In the default currency. */
  total: Earned,
  /** Whether the total holds amounts in other currencies, converted at the rates of the operator. */
  isConverted: Schema.Boolean,
  /** What it consists of. */
  currencies: Schema.Array(Earned),
});
export type Income = typeof Income.Type;
