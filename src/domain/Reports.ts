/** What the operator wants to know about the business: tables that the database computes, and the numbers of today. */
import { type Array, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { CreditReason } from "./Credit.ts";
import { Shown } from "./CustomFields.ts";
import { Cycle } from "./Cycle.ts";
import { DailyState } from "./DailyWork.ts";
import { CertificateState, Leading } from "./Hosted.ts";
import { Language } from "./Language.ts";
import { Related } from "./Matter.ts";
import { Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { Span, type SpanName } from "./Spans.ts";
import { Suspension } from "./Suspension.ts";
import { CountryCode, HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import {
  CustomerStatus,
  DocumentKind,
  DomainStatus,
  EndCause,
  InvoiceStatus,
  NewsChoice,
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

/** Why something ended or will end. Of a domain only its registrar says how it went. */
export const LeavingCause = Schema.Literals([...EndCause.literals, "expired", "cancelled", "transferred_away"]);
export type LeavingCause = typeof LeavingCause.Type;

/** What ends if nobody does anything about it. */
export const Expiring = Schema.Literals(["domain", "card"]);
export type Expiring = typeof Expiring.Type;

/** What changed what customers pay again and again. */
export const Movement = Schema.Literals(["new", "changed", "ended"]);
export type Movement = typeof Movement.Type;

/** For what a change of that is waiting: a payment, staff, its setup, the next renewal, or the end that was asked for. */
export const Awaited = Schema.Literals(["payment", "review", "setup", "renewal", "end"]);
export type Awaited = typeof Awaited.Type;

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
  /** From Monday, which is 1, to Sunday. */
  Weekday: { value: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 })) },
  /** A name, or what someone wrote. */
  Text: { value: Schema.Union([Schema.String, TranslatedLine]) },
  /** What a record is called, and the record, if there is a page about it. */
  Record: {
    value: Schema.Struct({ name: Schema.Union([Schema.String, TranslatedLine]), about: Schema.NullOr(Related) }),
  },
  Domain: { value: HostName },
  Country: { value: CountryCode },
  /** The name by which wsctl knows a panel, a registrar or a processor. */
  Module: { value: Schema.String },
  /** A module that takes payments, or something else that money came from. */
  Gateway: { value: Schema.String },
  Registrar: { value: Schema.String },
  Age: { value: Age },
  Cause: { value: LeavingCause },
  Source: { value: Source },
  Expiring: { value: Expiring },
  Movement: { value: Movement },
  Awaited: { value: Awaited },
  Answer: { value: Schema.Boolean },
  NewsChoice: { value: NewsChoice },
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

/** A report about a period, with the one that it is about unless somebody asks for another, or else about the present. */
const about = <Columns extends Readonly<Record<string, CellKind>>>(span: SpanName | null, columns: Columns) => ({
  span,
  columns,
});

/** Every report with its columns. Amounts in different currencies are in rows of their own and never added up. */
export const reports = {
  /** Months without any income are in it too. */
  income: about("this_month", {
    month: "Month",
    currency: "Text",
    payments: "Count",
    received: "Money",
    refunded: "Money",
    fees: "Money",
    net: "Money",
  }),
  gateways: about("this_month", {
    gateway: "Module",
    currency: "Text",
    payments: "Count",
    received: "Money",
    refunded: "Money",
    fees: "Money",
    net: "Money",
  }),
  /** Every payment, and what was paid back. One that paid several invoices names all of them. */
  payments: about("this_month", {
    customer: "Record",
    day: "Day",
    invoice: "Record",
    gateway: "Module",
    currency: "Text",
    received: "Money",
    fees: "Money",
    net: "Money",
  }),
  products: about("this_month", {
    product: "Text",
    currency: "Text",
    sold: "Count",
    stillActive: "Count",
    firstAmounts: "Money",
    invoiced: "Money",
  }),
  recurring: about(null, {
    source: "Source",
    product: "Text",
    currency: "Text",
    active: "Count",
    monthly: "Money",
    /** Of all that is in the same currency. */
    share: "Rate",
  }),
  /** The same at the end of each month, as the daily work found it then. */
  recurring_months: about("twelve_months", { month: "Month", currency: "Text", monthly: "Money" }),
  /** What began, what ended, and which plans changed. What ended counts below zero. */
  recurring_changes: about("this_month", {
    movement: "Movement",
    source: "Source",
    product: "Text",
    currency: "Text",
    items: "Count",
    difference: "Money",
  }),
  /** What will change it, as far as that is known: orders that are not set up, plans that change, and ends that were asked for. */
  recurring_planned: about(null, {
    customer: "Record",
    item: "Record",
    awaited: "Awaited",
    ending: "Day",
    currency: "Text",
    difference: "Money",
  }),
  /** The next twelve months, this one included, by the days on which what renews is due. What is to end is not in it. */
  forecast: about(null, { month: "Month", currency: "Text", renewals: "Count", expected: "Money" }),
  /** What was expected of each month before it began, and what of the renewals that were due in it has been paid by now. */
  renewals_received: about("twelve_months", {
    month: "Month",
    currency: "Text",
    expected: "Money",
    received: "Money",
    share: "Rate",
  }),
  /** Each month beside the same month a year before. Customers and their orders count in the currency of the customer. */
  year_on_year: about("this_year", {
    month: "Month",
    currency: "Text",
    net: "Money",
    netYearBefore: "Money",
    newCustomers: "Count",
    newCustomersYearBefore: "Count",
    orders: "Count",
    ordersYearBefore: "Count",
  }),
  taxes: about("this_quarter", {
    month: "Month",
    tax: "Text",
    rate: "Rate",
    currency: "Text",
    invoices: "Count",
    base: "Money",
    charged: "Money",
  }),
  /** For those who declare in one place what they sold to each state of the European Union. */
  tax_by_country: about("this_quarter", {
    country: "Country",
    rate: "Rate",
    currency: "Text",
    invoices: "Count",
    base: "Money",
    charged: "Money",
  }),
  /** For the summary of sales to companies that owe the tax themselves. */
  reverse_charge: about("this_quarter", {
    customer: "Record",
    vatNumber: "Text",
    country: "Country",
    currency: "Text",
    invoices: "Count",
    base: "Money",
  }),
  /** The invoices, and what corrects them, that the taxes of the period are from. */
  tax_documents: about("this_quarter", {
    document: "Record",
    customer: "Record",
    day: "Day",
    country: "Country",
    rate: "Rate",
    currency: "Text",
    base: "Money",
    charged: "Money",
  }),
  aging: about(null, { age: "Age", currency: "Text", invoices: "Count", outstanding: "Money" }),
  /** What each customer owes, by how long it is overdue. */
  debtors: about(null, {
    customer: "Record",
    currency: "Text",
    notDue: "Money",
    upTo30: "Money",
    upTo60: "Money",
    upTo90: "Money",
    over90: "Money",
    outstanding: "Money",
  }),
  unpaid_invoices: about(null, {
    invoice: "Record",
    customer: "Record",
    dueOn: "Day",
    daysLate: "Count",
    notices: "Count",
    remindedOn: "Day",
    currency: "Text",
    outstanding: "Money",
  }),
  /** What was overdue at the end of each month, as the daily work found it then. */
  overdue_months: about("twelve_months", { month: "Month", currency: "Text", overdue: "Money" }),
  /** Months in which nobody came are in it too. */
  customers: about("this_month", { month: "Month", newCustomers: "Count", withService: "Count", orders: "Count" }),
  /** Accounts that are not closed, by the country of their address, with the services that run. Add-ons are none. */
  countries: about(null, { country: "Country", customers: "Count", withService: "Count", services: "Count" }),
  /** Customers who registered, by the month and what they answered to the field that asks where they found the operator. */
  origins: about("this_month", { month: "Month", origin: "Origin", customers: "Count" }),
  /**
   * How many services, add-ons and domains still live, and how many months
   * those that ended lived: from their registration until the day on which
   * they ended. What never ran, such as an order that was withdrawn, is not in it.
   */
  lifetimes: about(null, {
    source: "Source",
    product: "Text",
    cycle: "Term",
    live: "Count",
    ended: "Count",
    averageMonths: "Decimal",
    medianMonths: "Decimal",
  }),
  top_customers: about("this_month", {
    customer: "Record",
    email: "Text",
    currency: "Text",
    payments: "Count",
    net: "Money",
  }),
  credit: about(null, { customer: "Record", email: "Text", currency: "Text", credit: "Money" }),
  promotions: about("this_month", { code: "Text", currency: "Text", orders: "Count", ordered: "Money" }),
  affiliates: about(null, {
    customer: "Record",
    email: "Text",
    currency: "Text",
    visitors: "Count",
    referrals: "Count",
    earned: "Money",
    paidOut: "Money",
  }),
  /** Services and domains that ended in the period, and those whose end is asked for, by the day of their end. */
  leaving: about("this_month", {
    customer: "Record",
    item: "Record",
    startedOn: "Day",
    requestedOn: "Day",
    ending: "Day",
    cause: "Cause",
    reason: "Text",
    isEnded: "Answer",
    currency: "Text",
    monthly: "Money",
  }),
  /** Domains that end within 30 days as nobody has them renewed or has paid for that, and cards that end or have ended. */
  expiring: about(null, {
    item: "Record",
    customer: "Record",
    kind: "Expiring",
    expiresOn: "Day",
    autoRenew: "Answer",
    invoice: "Record",
    toldOn: "Day",
  }),
  /** Why services end. */
  causes: about("this_month", { cause: "Cause", items: "Count" }),
  /** How many of the services and domains that were there when a month began ended in it. Add-ons are not counted. */
  churn: about("this_year", { month: "Month", atStart: "Count", ended: "Count", share: "Rate" }),
  domains: about(null, {
    domain: "Domain",
    customer: "Record",
    registrar: "Module",
    expiresOn: "Day",
    autoRenew: "Answer",
  }),
  /** What happened on each day. */
  daily: about("this_month", {
    day: "Day",
    newOrders: "Count",
    acceptedOrders: "Count",
    invoicesIssued: "Count",
    invoicesPaid: "Count",
    ticketsOpened: "Count",
    ticketsAnswered: "Count",
    cancellations: "Count",
  }),
  domain_notices: about("this_month", {
    domain: "Domain",
    customer: "Record",
    expiresOn: "Day",
    daysFromExpiry: "Count",
    recipient: "Text",
    sentOn: "Day",
  }),
  /** Services that are suspended now, those that are so the longest first. */
  suspended: about(null, {
    since: "Day",
    customer: "Record",
    product: "Text",
    domain: "Domain",
    reason: "Suspension",
  }),
  /** What came to the credit of accounts, day by day, and why. What was used of it is not in it. */
  credit_given: about("this_month", {
    day: "Day",
    customer: "Record",
    reason: "CreditReason",
    currency: "Text",
    amount: "Money",
  }),
  /** Those that need care first. */
  hosted_domains: about(null, {
    domain: "Domain",
    customer: "Record",
    server: "Record",
    leading: "Leading",
    addresses: "Text",
    certificate: "Certificate",
    issuer: "Text",
    validUntil: "Day",
    checkedOn: "Day",
  }),
  /** The money is that of a month, in the currency of the operator. */
  servers: about(null, {
    server: "Record",
    module: "Module",
    active: "Count",
    suspended: "Count",
    pending: "Count",
    limit: "Count",
    income: "Money",
    cost: "Money",
    margin: "Money",
    /** Of the income. */
    marginShare: "Rate",
    /** From how many services on its cost is earned, if they bring as much as those that it has. */
    breakEven: "Count",
    /** What would be left if it had as many as it takes. */
    marginFull: "Money",
  }),
  server_products: about(null, {
    server: "Record",
    product: "Text",
    active: "Count",
    suspended: "Count",
    income: "Money",
  }),
  /** Sizes are in megabytes, as panels tell them; the shares are of the limits. */
  usage: about(null, {
    customer: "Record",
    product: "Text",
    domain: "Domain",
    server: "Record",
    day: "Day",
    disk: "Count",
    diskShare: "Rate",
    traffic: "Count",
    trafficShare: "Rate",
  }),
  support: about("this_quarter", {
    department: "Text",
    tickets: "Count",
    stillOpen: "Count",
    firstReplyHours: "Decimal",
    /** How many of the answers that somebody has said something about were useful. */
    useful: "Rate",
    rating: "Decimal",
  }),
  /** How long customers wait for the first reply, by the day of the week on which they have written. */
  reply_days: about("this_quarter", { weekday: "Weekday", tickets: "Count", firstReplyHours: "Decimal" }),
  tags: about("this_quarter", { tag: "Text", tickets: "Count", stillOpen: "Count" }),
  /** What each administrator answered customers, month by month. Notes among staff are not in it. */
  answers: about("this_quarter", { month: "Month", administrator: "Text", answers: "Count", tickets: "Count" }),
  scores: about("this_quarter", { administrator: "Text", opinions: "Count", rating: "Decimal" }),
  opinions: about("this_quarter", {
    givenOn: "Day",
    ticket: "Record",
    customer: "Record",
    rating: "Decimal",
    comment: "Text",
  }),
  /** Scores of two or less, each with the last answer of the one who was scored. */
  low_scores: about("this_quarter", {
    givenOn: "Day",
    ticket: "Record",
    customer: "Record",
    administrator: "Text",
    score: "Count",
    comment: "Text",
    answer: "Text",
  }),
  /** Projects that were begun in the period, and how far they have come. */
  projects: about("this_month", {
    project: "Record",
    customer: "Record",
    responsible: "Text",
    createdOn: "Day",
    dueOn: "Day",
    isDone: "Answer",
    tasks: "Count",
    tasksDone: "Count",
    hours: "Decimal",
  }),
  /** Time that was worked in the period, by whom and on what. */
  project_time: about("this_month", {
    administrator: "Text",
    project: "Record",
    hours: "Decimal",
    billedHours: "Decimal",
  }),
  /** What was paid in the period for time worked on projects. Credit notes count against it. */
  project_money: about("this_month", {
    project: "Record",
    customer: "Record",
    currency: "Text",
    invoices: "Count",
    paid: "Money",
  }),
} as const;

export const ReportName = Schema.Literals(Struct.keys(reports));
export type ReportName = typeof ReportName.Type;

/** The columns of a report, and of all of them if none is named. */
export type ColumnName<Name extends ReportName = ReportName> = {
  readonly [N in Name]: keyof (typeof reports)[N]["columns"];
}[Name];

/** The columns of each report whose sums say the most. Of some there is nothing to be added up. */
export const totals: Readonly<Record<ReportName, ReadonlyArray<ColumnName>>> = {
  income: ["received", "refunded", "fees", "net"],
  gateways: ["received", "refunded", "fees", "net"],
  payments: ["received", "fees", "net"],
  products: ["sold", "invoiced"],
  recurring: ["monthly", "active"],
  recurring_months: [],
  recurring_changes: ["difference"],
  recurring_planned: ["difference"],
  forecast: ["expected", "renewals"],
  renewals_received: ["expected", "received"],
  year_on_year: ["net", "newCustomers", "orders"],
  taxes: ["charged", "base"],
  tax_by_country: ["charged", "base"],
  reverse_charge: ["base", "invoices"],
  tax_documents: ["charged", "base"],
  aging: ["outstanding", "invoices"],
  debtors: ["outstanding"],
  unpaid_invoices: ["outstanding"],
  overdue_months: [],
  customers: ["newCustomers", "withService", "orders"],
  countries: ["customers", "withService", "services"],
  origins: ["customers"],
  lifetimes: ["live", "ended"],
  top_customers: ["net", "payments"],
  credit: ["credit"],
  promotions: ["ordered", "orders"],
  affiliates: ["earned", "paidOut", "referrals", "visitors"],
  leaving: ["monthly"],
  expiring: [],
  causes: ["items"],
  churn: ["ended"],
  domains: [],
  domain_notices: [],
  suspended: [],
  credit_given: ["amount"],
  hosted_domains: [],
  daily: ["newOrders", "invoicesIssued", "invoicesPaid", "ticketsOpened", "cancellations"],
  servers: ["income", "cost", "margin", "active"],
  server_products: ["income", "active"],
  usage: [],
  support: ["tickets", "stillOpen"],
  reply_days: ["tickets"],
  tags: ["tickets", "stillOpen"],
  answers: ["answers"],
  scores: ["opinions"],
  opinions: [],
  low_scores: [],
  projects: ["tasks", "tasksDone", "hours"],
  project_time: ["hours", "billedHours"],
  project_money: ["paid", "invoices"],
};

/**
 * How one number comes from the rows of a report: what the columns add up to,
 * how many different values a column has, its largest one, its mean, for which
 * each row counts as often as another column says, or how many rows there are.
 */
export type Tally =
  | { readonly by: "sum"; readonly of: Array.NonEmptyReadonlyArray<ColumnName> }
  | { readonly by: "kinds" | "most"; readonly of: ColumnName }
  | { readonly by: "mean"; readonly of: ColumnName; readonly each: ColumnName }
  | { readonly by: "rows" };

/** The number that stands beside the name of each report. What is only read together with another report has none. */
export const tallies = {
  income: { by: "sum", of: ["net"] },
  recurring: { by: "sum", of: ["monthly"] },
  forecast: { by: "sum", of: ["expected"] },
  aging: { by: "sum", of: ["outstanding"] },
  gateways: { by: "kinds", of: "gateway" },
  year_on_year: { by: "sum", of: ["net"] },
  taxes: { by: "sum", of: ["charged"] },
  tax_by_country: { by: "kinds", of: "country" },
  reverse_charge: { by: "sum", of: ["base"] },
  credit: { by: "sum", of: ["credit"] },
  credit_given: { by: "sum", of: ["amount"] },
  project_money: { by: "sum", of: ["paid"] },
  customers: { by: "sum", of: ["newCustomers"] },
  leaving: { by: "rows" },
  causes: { by: "kinds", of: "cause" },
  churn: { by: "sum", of: ["ended"] },
  products: { by: "sum", of: ["sold"] },
  top_customers: { by: "most", of: "net" },
  lifetimes: { by: "mean", of: "averageMonths", each: "ended" },
  countries: { by: "kinds", of: "country" },
  origins: { by: "kinds", of: "origin" },
  promotions: { by: "sum", of: ["orders"] },
  affiliates: { by: "rows" },
  servers: { by: "sum", of: ["margin"] },
  usage: { by: "most", of: "diskShare" },
  suspended: { by: "rows" },
  domains: { by: "rows" },
  expiring: { by: "rows" },
  domain_notices: { by: "rows" },
  hosted_domains: { by: "rows" },
  support: { by: "sum", of: ["tickets"] },
  tags: { by: "kinds", of: "tag" },
  answers: { by: "sum", of: ["answers"] },
  scores: { by: "mean", of: "rating", each: "opinions" },
  opinions: { by: "rows" },
  low_scores: { by: "rows" },
  daily: {
    by: "sum",
    of: ["newOrders", "acceptedOrders", "invoicesIssued", "invoicesPaid", "ticketsOpened", "ticketsAnswered"],
  },
  projects: { by: "rows" },
  project_time: { by: "sum", of: ["hours"] },
} as const satisfies Partial<Record<ReportName, Tally>>;

export const TalliedReport = Schema.Literals(Struct.keys(tallies));
export type TalliedReport = typeof TalliedReport.Type;

/** What a report comes to, for the days that it is about unless somebody asks for others. */
export const ReportFigure = Schema.Struct({
  name: TalliedReport,
  /** Money is in the default currency, at the rates of the operator. */
  value: Cell,
});
export type ReportFigure = typeof ReportFigure.Type;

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
  /** For whoever may see orders. */
  pendingOrders: Schema.optionalKey(Schema.Int),
  /** For whoever may see billing. */
  overdueInvoices: Schema.optionalKey(Schema.Int),
  /** For whoever may see services, as all that is about services and domains here. */
  cancelRequests: Schema.optionalKey(Schema.Int),
  pendingServices: Schema.optionalKey(Schema.Int),
  /** Differences at registrars that staff have not decided about yet. */
  domainFindings: Schema.optionalKey(Schema.Int),
  activeServices: Schema.optionalKey(Schema.Int),
  activeDomains: Schema.optionalKey(Schema.Int),
  /** For whoever may see customers. */
  activeCustomers: Schema.optionalKey(Schema.Int),
  /** For whoever may read the logs, as what the daily work has done. */
  failures: Schema.optionalKey(Schema.Int),
  daily: Schema.optionalKey(DailyState),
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
