/** What the operator wants to know about the business: tables that the database computes, and the numbers of today. */
import { Schema, Struct } from "effect";

import { CalendarDate, max, min } from "./CalendarDate.ts";
import { CertificateState, Leading } from "./Hosted.ts";
import { Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { Span, usualSpans } from "./Spans.ts";
import { CountryCode, HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { CancelKind } from "./Vocabulary.ts";

/** How long an invoice is overdue. */
export const Age = Schema.Literals(["not_due", "up_to_30", "up_to_60", "up_to_90", "over_90"]);
export type Age = typeof Age.Type;

/** What is sold again and again. */
export const Source = Schema.Literals(["product", "addon", "domain"]);
export type Source = typeof Source.Type;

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
  Age: { value: Age },
  Cancellation: { value: CancelKind },
  Source: { value: Source },
  Answer: { value: Schema.Boolean },
  Leading: { value: Leading },
  Certificate: { value: CertificateState },
  /** Nothing is known, or there is no such thing. */
  Nothing: {},
});
export type Cell = typeof Cell.Type;
type Kind = Exclude<Cell["_tag"], "Nothing">;

/** A report about a period, or else about the present. */
const about = <Columns extends Readonly<Record<string, Kind>>>(isDated: boolean, columns: Columns) => ({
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
    ending: "Cancellation",
    reason: "Text",
  }),
  domains: about(false, {
    domain: "Domain",
    customer: "Text",
    registrar: "Module",
    expiresOn: "Day",
    autoRenew: "Answer",
  }),
  domain_notices: about(true, {
    domain: "Domain",
    customer: "Text",
    expiresOn: "Day",
    daysFromExpiry: "Count",
    recipient: "Text",
    sentOn: "Day",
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
  servers: about(false, {
    server: "Text",
    module: "Module",
    active: "Count",
    suspended: "Count",
    pending: "Count",
    limit: "Count",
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
    rating: "Decimal",
  }),
  tags: about(true, { tag: "Text", tickets: "Count", stillOpen: "Count" }),
  scores: about(true, { administrator: "Text", opinions: "Count", rating: "Decimal" }),
  opinions: about(true, { givenOn: "Day", ticket: "Text", customer: "Text", rating: "Decimal", comment: "Text" }),
} as const;

export const ReportName = Schema.Literals(Struct.keys(reports));
export type ReportName = typeof ReportName.Type;

/** The columns of a report, and of all of them if none is named. */
export type ColumnName<Name extends ReportName = ReportName> = {
  readonly [N in Name]: keyof (typeof reports)[N]["columns"];
}[Name];

/** The first and the last day. Without them it is the last twelve months, the current one included. */
export const ReportFilter = Schema.Struct({
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
});
export type ReportFilter = typeof ReportFilter.Type;

/** The time that a report is about. Two days enclose it, whichever is named first. */
export const periodOf = (filter: ReportFilter, today: CalendarDate): Span => {
  const until = filter.until ?? today;
  const from = filter.from ?? usualSpans(until).twelve_months.from;
  return { from: min(from, until), until: max(from, until) };
};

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
});
export type Overview = typeof Overview.Type;

const Earned = Schema.Struct({ today: Money, month: Money });

/** Money received today and in this month, less what was paid back. */
export const Income = Schema.Struct({
  /** In the default currency. */
  total: Earned,
  /** Whether the total holds amounts in other currencies, converted at the rates of the operator. */
  isConverted: Schema.Boolean,
  /** What it consists of. */
  currencies: Schema.Array(Earned),
});
export type Income = typeof Income.Type;
