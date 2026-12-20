/** What customers bought, and the books. */
import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import * as Amount from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { Choices } from "#domain/Choice";
import { CreditReason } from "#domain/Credit";
import type { Agreed } from "#domain/Discount";
import type {
  AdminId,
  AffiliateId,
  CancelRequestId,
  CommissionId,
  CreditEntryId,
  CustomerId,
  DomainId,
  InvoiceId,
  InvoiceItemId,
  OrderId,
  OrderLabelId,
  PayoutId,
  ProductId,
  PromotionId,
  QuoteId,
  QuoteItemId,
  ReferralId,
  ServerId,
  ServiceId,
  TransactionId,
  UpgradeId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { GatewayName, RegistrarName } from "#domain/Modules";
import { Party } from "#domain/Party";
import { Prospect } from "#domain/Quotes";
import type { Rate } from "#domain/Rate";
import { Registrant } from "#domain/Registrant";
import { CustomItem } from "#domain/Services";
import { Suspension } from "#domain/Suspension";
import { type CurrencyCode, type Extension, HostName } from "#domain/Text";
import { TranslatedNotes } from "#domain/Translated";
import {
  CancelKind,
  DomainKind,
  DomainStatus,
  type Hue,
  InvoiceItemKind,
  InvoiceStatus,
  OrderStatus,
  QuoteStage,
  ServiceStatus,
} from "#domain/Vocabulary";

import { bytes, day, id, instant, json } from "../columns.ts";
import { currencies, cycle, products, promotions, servers, tlds } from "./catalog.ts";
import { customers } from "./customers.ts";
import { admins } from "./system.ts";

export const cancelKind = pgEnum("cancel_kind", CancelKind.literals);
export const domainKind = pgEnum("domain_kind", DomainKind.literals);
export const domainStatus = pgEnum("domain_status", DomainStatus.literals);
export const invoiceItemKind = pgEnum("invoice_item_kind", InvoiceItemKind.literals);
export const invoiceStatus = pgEnum("invoice_status", InvoiceStatus.literals);
export const orderStatus = pgEnum("order_status", OrderStatus.literals);
export const quoteStage = pgEnum("quote_stage", QuoteStage.literals);
export const serviceStatus = pgEnum("service_status", ServiceStatus.literals);

/** The statuses that the operator gives to orders. Each counts as one that wsctl knows. */
export const orderLabels = snakeCase.table(
  "order_labels",
  {
    id: id<OrderLabelId>(),
    name: text().notNull(),
    hue: text().$type<Hue>(),
    status: orderStatus().notNull(),
    position: integer().notNull(),
  },
  (t) => [unique("order_labels_name_taken").on(t.name), unique("order_labels_status").on(t.id, t.status)],
);

/** What a customer bought at once. */
export const orders = snakeCase.table(
  "orders",
  {
    id: id<OrderId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    promotionId: uuid()
      .$type<PromotionId>()
      .references(() => promotions.id),
    number: text().notNull(),
    status: orderStatus().notNull().default("pending"),
    labelId: uuid().$type<OrderLabelId>(),
    total: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    placedOn: day().notNull(),
    ip: text().notNull().default(""),
    notes: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique().on(t.number),
    // The status of the operator is one for the status that the order has.
    foreignKey({
      name: "orders_label",
      columns: [t.labelId, t.status],
      foreignColumns: [orderLabels.id, orderLabels.status],
    }),
    index().on(t.customerId),
    index().on(t.promotionId),
    index().on(t.labelId),
    index("orders_pending")
      .on(t.id)
      .where(sql`${t.status} = 'pending'`),
  ],
);

/**
 * A bill. What it holds is `paid + credit`, the sums of the transactions and
 * credit entries that name it. Triggers keep both sums and tie them to the
 * status and the total.
 */
export const invoices = snakeCase.table(
  "invoices",
  {
    id: id<InvoiceId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    /**
     * Whether the customer owes it, as for the renewal of what is running.
     * What is only ordered is not delivered before it is paid, so nobody is
     * charged for it unasked, nor fined for paying late.
     */
    owed: boolean().notNull(),
    /** The order it is the first payment of. */
    orderId: uuid()
      .$type<OrderId>()
      .references(() => orders.id, { onDelete: "set null" }),
    /** Given when the invoice is issued, without gaps. */
    number: text(),
    status: invoiceStatus().notNull(),
    issuedOn: day().notNull(),
    dueOn: day().notNull(),
    paidAt: instant(),
    /** The language in which it is written. */
    language: text().$type<Language>().notNull(),
    /** Who issued it and who pays it, as they were when it was issued. */
    seller: json(Party).notNull(),
    buyer: json(Party).notNull(),
    subtotal: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    tax1: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    tax2: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    total: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    /** In every language that the operator wrote them in. The invoice shows one of them, and a report adds up all. */
    tax1Name: json(TranslatedNotes).notNull(),
    tax2Name: json(TranslatedNotes).notNull(),
    tax1Rate: bigint({ mode: "number" }).$type<Rate>().notNull(),
    tax2Rate: bigint({ mode: "number" }).$type<Rate>().notNull(),
    taxCompound: boolean().notNull(),
    taxInclusive: boolean().notNull(),
    taxPerLine: boolean().notNull(),
    /** The buyer owes the tax. */
    reverseCharge: boolean().notNull(),
    /** Money received less what was paid back. */
    paid: bigint({ mode: "number" }).$type<Amount.Amount>().notNull().default(Amount.zero),
    /** What came from the customer's credit less what went there. */
    credit: bigint({ mode: "number" }).$type<Amount.Amount>().notNull().default(Amount.zero),
    gateway: text(),
    notes: text().notNull().default(""),
    /** How many of the notices about it were sent, and how many attempts to charge it were made. */
    remindersSent: integer().notNull().default(0),
    chargesTried: integer().notNull().default(0),
    lateFeeAdded: boolean().notNull().default(false),
    /** Whether it was cancelled and the customer has the time that it was for without paying. */
    waived: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("invoices_number_taken").on(t.number),
    unique().on(t.orderId),
    index().on(t.customerId, t.id),
    index("invoices_due")
      .on(t.dueOn)
      .where(sql`${t.status} = 'unpaid'`),
    check("invoices_total", sql`${t.total} >= 0 and ${t.total} = ${t.subtotal} + ${t.tax1} + ${t.tax2}`),
    check(
      "invoices_reverse_charge",
      sql`not ${t.reverseCharge} or (${t.tax1Rate} = 0 and ${t.tax2Rate} = 0 and ${t.tax1} = 0 and ${t.tax2} = 0)`,
    ),
    check("invoices_paid", sql`${t.paid} >= 0 and ${t.paid} + ${t.credit} >= 0`),
    check("invoices_numbered", sql`${t.number} is not null or ${t.status} in ('draft', 'cancelled')`),
    check("invoices_paid_at", sql`(${t.paidAt} is not null) = (${t.status} in ('paid', 'refunded'))`),
    check("invoices_waived", sql`not ${t.waived} or ${t.status} = 'cancelled'`),
  ],
);

/**
 * What is billed has an amount for the first period and one for each further
 * period. The days up to which it is paid for and invoiced are known if, and
 * only if, it is billed regularly.
 */
const billed = (
  table: string,
  t: Record<"cycle" | "firstAmount" | "recurringAmount" | "anchorDay" | "nextDue" | "nextInvoice", SQLWrapper>,
) => {
  const recurring: SQL = sql`(${t.cycle} not in ('free', 'onetime'))`;
  return [
    check(`${table}_amounts`, sql`${t.firstAmount} >= 0 and ${t.recurringAmount} >= 0`),
    check(`${table}_anchor_day`, sql`${t.anchorDay} between 1 and 31`),
    check(
      `${table}_due`,
      sql`(${t.nextDue} is not null) = ${recurring} and (${t.nextInvoice} is not null) = ${recurring}`,
    ),
  ];
};

/**
 * A product a customer has. An add-on is a service below another one, which
 * has the same customer. A trigger sees to it that there is nothing below an
 * add-on.
 */
export const services = snakeCase.table(
  "services",
  {
    id: id<ServiceId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    parentId: uuid().$type<ServiceId>(),
    orderId: uuid()
      .$type<OrderId>()
      .references(() => orders.id, { onDelete: "set null" }),
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id),
    /** What it is, if it is none of the products. */
    custom: json(CustomItem),
    quantity: integer().notNull().default(1),
    serverId: uuid()
      .$type<ServerId>()
      .references(() => servers.id),
    /** Set while the promotion lowers the recurring amount. */
    promotionId: uuid()
      .$type<PromotionId>()
      .references(() => promotions.id),
    status: serviceStatus().notNull().default("pending"),
    domain: text().$type<HostName>(),
    username: text().notNull().default(""),
    password: bytes(),
    ip: text().notNull().default(""),
    cycle: cycle().notNull(),
    firstAmount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    recurringAmount: bigint({ mode: "number" }).$type<Agreed>().notNull(),
    anchorDay: integer().notNull(),
    registeredOn: day().notNull(),
    /** The first day that is not paid for. */
    nextDue: day(),
    /** The first day that is not invoiced. */
    nextInvoice: day(),
    /** No period is billed that begins on this day or later. */
    completesOn: day(),
    /** The day on which it ends by itself, whatever was paid. */
    endsOn: day(),
    terminatedOn: day(),
    /** Why it is suspended, if it is. */
    suspension: json(Suspension),
    overdueExempt: boolean().notNull().default(false),
    /** The last day on which it is not suspended for not paying. */
    spareUntil: day(),
    /** The number of a subscription at a payment provider, by which staff find it there. */
    subscription: text().notNull().default(""),
    /** How its customer likes to pay for it. Each invoice still leaves the choice. */
    gateway: text().$type<GatewayName>(),
    /** What was chosen for the options of the product. A trigger keeps the values it names from being deleted. */
    choices: json(Choices).notNull(),
    /** What the module keeps. */
    moduleData: json(Schema.Record(Schema.String, Schema.String)).notNull().default({}),
    notes: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("services_owner").on(t.id, t.customerId),
    // So an add-on moves to another customer together with its service.
    foreignKey({ name: "services_parent", columns: [t.parentId, t.customerId], foreignColumns: [t.id, t.customerId] })
      .onUpdate("cascade")
      .onDelete("cascade"),
    index().on(t.parentId),
    index().on(t.customerId),
    index().on(t.orderId),
    index().on(t.productId),
    index().on(t.serverId),
    index("services_choices").using("gin", t.choices.op("jsonb_path_ops")),
    index("services_next_invoice")
      .on(t.nextInvoice)
      .where(sql`${t.status} in ('active', 'suspended')`),
    index("services_next_due")
      .on(t.nextDue)
      .where(sql`${t.status} in ('active', 'suspended')`),
    index("services_ends_on").on(t.endsOn),
    check("services_item", sql`num_nonnulls(${t.productId}, ${t.custom}) = 1`),
    check("services_quantity", sql`${t.quantity} >= 1`),
    check("services_completes_on", sql`${t.completesOn} is null or ${t.nextDue} is not null`),
    ...billed("services", t),
  ],
);

/** A change of plan, cycle or options. One that costs something is made when its invoice is paid. */
export const upgrades = snakeCase.table(
  "upgrades",
  {
    id: id<UpgradeId>(),
    serviceId: uuid()
      .$type<ServiceId>()
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id),
    cycle: cycle().notNull(),
    quantity: integer().notNull().default(1),
    choices: json(Choices).notNull(),
    recurringAmount: bigint({ mode: "number" }).$type<Agreed>().notNull(),
    /** The day of the month on which the service is billed then. */
    anchorDay: integer().notNull(),
    applied: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.serviceId)],
);

/** Asks for the end of a service. */
export const cancelRequests = snakeCase.table(
  "cancel_requests",
  {
    id: id<CancelRequestId>(),
    serviceId: uuid()
      .$type<ServiceId>()
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    kind: cancelKind().notNull(),
    reason: text().notNull().default(""),
    done: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    uniqueIndex("cancel_requests_one_open")
      .on(t.serviceId)
      .where(sql`not ${t.done}`),
  ],
);

/** A domain name a customer has. */
export const domains = snakeCase.table(
  "domains",
  {
    id: id<DomainId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    orderId: uuid()
      .$type<OrderId>()
      .references(() => orders.id, { onDelete: "set null" }),
    name: text().$type<HostName>().notNull(),
    /** What follows the first label of the name. */
    extension: text()
      .$type<Extension>()
      .generatedAlwaysAs(sql`substring(name from position('.' in name))`)
      .references(() => tlds.tld),
    registrar: text().$type<RegistrarName>(),
    kind: domainKind().notNull(),
    status: domainStatus().notNull().default("pending"),
    years: integer().notNull(),
    firstAmount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    recurringAmount: bigint({ mode: "number" }).$type<Agreed>().notNull(),
    registeredOn: day().notNull(),
    expiresOn: day(),
    /** The first day that is not paid for. */
    nextDue: day().notNull(),
    /** The first day that is not invoiced. */
    nextInvoice: day().notNull(),
    autoRenew: boolean().notNull().default(true),
    /** How its customer likes to pay for it. Each invoice still leaves the choice. */
    gateway: text().$type<GatewayName>(),
    idProtection: boolean().notNull().default(false),
    authCode: bytes(),
    registrant: json(Registrant).notNull(),
    nameservers: json(Schema.Array(HostName)).notNull(),
    notes: text().notNull().default(""),
    syncedAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.customerId),
    index().on(t.orderId),
    uniqueIndex("domains_name_taken")
      .on(t.name)
      .where(sql`${t.status} in ('pending', 'pending_transfer', 'active', 'grace')`),
    index("domains_next_invoice")
      .on(t.nextInvoice)
      .where(sql`${t.status} in ('active', 'grace')`),
    check("domains_name_lower", sql`${t.name} = lower(${t.name})`),
    check("domains_years", sql`${t.years} between 1 and 10`),
    check("domains_amounts", sql`${t.firstAmount} >= 0 and ${t.recurringAmount} >= 0`),
  ],
);

/** A line of a bill. Its kind says which of the things it may name it pays for. */
export const invoiceItems = snakeCase.table(
  "invoice_items",
  {
    id: id<InvoiceItemId>(),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    kind: invoiceItemKind().notNull(),
    /** These are forgotten with the records, which are only deleted if the invoice was cancelled. */
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "set null" }),
    domainId: uuid()
      .$type<DomainId>()
      .references(() => domains.id, { onDelete: "set null" }),
    upgradeId: uuid()
      .$type<UpgradeId>()
      .references(() => upgrades.id, { onDelete: "set null" }),
    description: text().notNull(),
    amount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    taxable: boolean().notNull(),
    periodStart: day(),
    periodEnd: day(),
  },
  (t) => [
    index().on(t.invoiceId),
    index().on(t.serviceId, t.periodStart),
    index().on(t.domainId, t.periodStart),
    index().on(t.upgradeId),
    check("invoice_items_service", sql`${t.serviceId} is null or ${t.kind} in ('service', 'setup', 'promo')`),
    check(
      "invoice_items_domain",
      sql`${t.domainId} is null or ${t.kind} in ('domain_register', 'domain_transfer', 'domain_renew')`,
    ),
    check("invoice_items_upgrade", sql`${t.upgradeId} is null or ${t.kind} = 'upgrade'`),
    check("invoice_items_funds", sql`${t.kind} <> 'funds' or (not ${t.taxable} and ${t.amount} > 0)`),
    check(
      "invoice_items_period",
      sql`num_nonnulls(${t.periodStart}, ${t.periodEnd}) <> 1 and coalesce(${t.periodEnd} > ${t.periodStart}, true)`,
    ),
  ],
);

/** Money received for an invoice, or paid back if negative. Transactions are only ever added. */
export const transactions = snakeCase.table(
  "transactions",
  {
    id: id<TransactionId>(),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .notNull()
      .references(() => invoices.id),
    gateway: text().notNull(),
    /** The gateway's name for it, which makes a repeated notification harmless. */
    reference: text().notNull(),
    amount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    fee: bigint({ mode: "number" }).$type<Amount.Amount>().notNull().default(Amount.zero),
    refundOf: uuid()
      .$type<TransactionId>()
      .references((): AnyPgColumn => transactions.id),
    note: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("transactions_reference_taken").on(t.gateway, t.reference),
    index().on(t.invoiceId),
    index().on(t.refundOf),
    index().on(t.createdAt),
    check("transactions_amount", sql`case when ${t.refundOf} is null then ${t.amount} > 0 else ${t.amount} < 0 end`),
  ],
);

/**
 * A change of a customer's credit. With an invoice it moves credit between
 * the two; without one, credit was granted or taken away. Entries are only
 * ever added.
 */
export const creditEntries = snakeCase.table(
  "credit_entries",
  {
    id: id<CreditEntryId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .references(() => invoices.id),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id),
    amount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    reason: json(CreditReason).notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.customerId, t.id),
    index().on(t.invoiceId),
    check("credit_entries_amount", sql`${t.amount} <> 0`),
  ],
);

/** An offer that becomes an invoice when accepted. */
export const quotes = snakeCase.table(
  "quotes",
  {
    id: id<QuoteId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id),
    /** Whom it is for, if not for a customer, and in which currency. A customer has one in the account. */
    prospect: json(Prospect),
    currency: text()
      .$type<CurrencyCode>()
      .references(() => currencies.code),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .references(() => invoices.id),
    number: text().notNull(),
    subject: text().notNull(),
    stage: quoteStage().notNull().default("draft"),
    validUntil: day().notNull(),
    notes: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique().on(t.number),
    index().on(t.customerId),
    unique().on(t.invoiceId),
    check("quotes_invoice", sql`(${t.invoiceId} is not null) = (${t.stage} = 'accepted')`),
    check(
      "quotes_recipient",
      sql`(${t.customerId} is null) = (${t.prospect} is not null) and (${t.customerId} is null) = (${t.currency} is not null)`,
    ),
  ],
);

export const quoteItems = snakeCase.table(
  "quote_items",
  {
    id: id<QuoteItemId>(),
    quoteId: uuid()
      .$type<QuoteId>()
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    description: text().notNull(),
    quantity: integer().notNull(),
    unitPrice: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    discount: bigint({ mode: "number" }).$type<Rate>().notNull(),
    taxable: boolean().notNull(),
  },
  (t) => [
    index().on(t.quoteId),
    check("quote_items_quantity", sql`${t.quantity} > 0`),
    check("quote_items_discount", sql`${t.discount} between 0 and 100000`),
  ],
);

/**
 * A customer who earns commission on referrals. The balance is what has
 * matured less what was paid out; it is never stored.
 */
export const affiliates = snakeCase.table(
  "affiliates",
  {
    id: id<AffiliateId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    code: text().notNull(),
    commission: json(Charge).notNull(),
    /** Whether renewals earn commission too. */
    recurring: boolean().notNull(),
    visitors: bigint({ mode: "number" }).notNull().default(0),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [unique("affiliates_one_per_customer").on(t.customerId), unique().on(t.code)],
);

/** A service bought through an affiliate. */
export const referrals = snakeCase.table(
  "referrals",
  {
    id: id<ReferralId>(),
    affiliateId: uuid()
      .$type<AffiliateId>()
      .notNull()
      .references(() => affiliates.id, { onDelete: "cascade" }),
    serviceId: uuid()
      .$type<ServiceId>()
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [unique().on(t.serviceId), index().on(t.affiliateId)],
);

/** What an affiliate earned with a payment for a referral. */
export const commissions = snakeCase.table(
  "commissions",
  {
    id: id<CommissionId>(),
    affiliateId: uuid()
      .$type<AffiliateId>()
      .notNull()
      .references(() => affiliates.id, { onDelete: "cascade" }),
    referralId: uuid()
      .$type<ReferralId>()
      .notNull()
      .references(() => referrals.id, { onDelete: "cascade" }),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .notNull()
      .references(() => invoices.id),
    amount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    maturesOn: day().notNull(),
    /** Staff have taken it back, for example because the customer got the money back. */
    reversed: boolean().notNull().default(false),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique().on(t.referralId, t.invoiceId),
    index().on(t.affiliateId),
    check("commissions_amount", sql`${t.amount} > 0`),
  ],
);

/** Commission that the affiliate got. */
export const payouts = snakeCase.table(
  "payouts",
  {
    id: id<PayoutId>(),
    affiliateId: uuid()
      .$type<AffiliateId>()
      .notNull()
      .references(() => affiliates.id, { onDelete: "cascade" }),
    amount: bigint({ mode: "number" }).$type<Amount.Amount>().notNull(),
    /** Under which name staff have paid it by themselves. Without one it became credit. */
    reference: text(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.affiliateId), check("payouts_amount", sql`${t.amount} > 0`)],
);
