/** What is on sale, where it is set up, and what it costs. */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import { ProductCommission } from "#domain/Affiliates";
import type { Amount } from "#domain/Amount";
import { Asked, Cost, Kind, PriceRule } from "#domain/Costs";
import { Cycle } from "#domain/Cycle";
import { Discount } from "#domain/Discount";
import { Lookup } from "#domain/Extensions";
import type {
  AdminId,
  CustomerGroupId,
  CostChangeId,
  ExtensionCategoryId,
  OptionGroupId,
  OptionId,
  OptionValueId,
  PriceId,
  ProductGroupId,
  ProductId,
  PromotionId,
  ServerId,
  TaxRuleId,
  TldFeeId,
  TldPriceId,
  TemplateId,
  TraitId,
  TrialId,
} from "#domain/Ids";
import type { Quantity, Scheme, UnitPrice } from "#domain/Metering";
import type { PanelName, RegistrarName } from "#domain/Modules";
import { type Measure, PackageLimits } from "#domain/Packages";
import type { PaidCycle } from "#domain/Prices";
import { Feature, type ProductPart } from "#domain/Products";
import { DomainsInPromotion, type PromotionCode } from "#domain/Promotions";
import type { Rate } from "#domain/Rate";
import { DaysAhead } from "#domain/Renewals";
import { noSearchTexts, SearchTexts } from "#domain/SearchTexts";
import { Filling, type Fingerprint, Storage } from "#domain/Servers";
import type { TaxLevel } from "#domain/TaxRules";
import { type CountryCode, type CurrencyCode, type Extension, HostName, type Slug } from "#domain/Text";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "#domain/Translated";
import { StepTaken, type TrialResult } from "#domain/Trials";
import {
  ExchangeBy,
  ExtensionLabel,
  type Hue,
  Metric,
  OptionKind,
  PayType,
  ProductKind,
  ProductStatus,
  type PublishedProductStatus,
  Quantities,
  ServerCheck,
  Setup,
} from "#domain/Vocabulary";

import type { KnownArea, KnownCountry } from "../../Places.ts";
import { address, bytes, day, id, instant, json, ownAmount } from "../columns.ts";
import { panels, registrars } from "./drivers.ts";
import { admins, mailTemplates } from "./system.ts";

export const cycle = pgEnum("cycle", Cycle.literals);
export const metric = pgEnum("metric", Metric.literals);
export const optionKind = pgEnum("option_kind", OptionKind.literals);
export const exchangeBy = pgEnum("exchange_by", ExchangeBy.literals);
export const payType = pgEnum("pay_type", PayType.literals);
export const productKind = pgEnum("product_kind", ProductKind.literals);
export const productStatus = pgEnum("product_status", ProductStatus.literals);
export const quantities = pgEnum("quantities", Quantities.literals);
export const serverCheck = pgEnum("server_check", ServerCheck.literals);
export const setup = pgEnum("setup", Setup.literals);
export const costKind = pgEnum("cost_kind", Kind.literals);
export const extensionLabel = pgEnum("extension_label", ExtensionLabel.literals);

/**
 * A currency on offer. Its rate is what one unit of the default currency is
 * worth in it. Triggers see to it that one currency is the default, and that
 * the decimals of a currency stay as they are once amounts are in it.
 */
export const currencies = snakeCase.table(
  "currencies",
  {
    code: text().$type<CurrencyCode>().primaryKey(),
    decimals: integer().notNull(),
    rate: doublePrecision().notNull().default(1),
    isDefault: boolean().notNull().default(false),
    /** What one euro is worth in it, as the central bank has published it last, and on which day. */
    published: doublePrecision(),
    publishedOn: day(),
  },
  (t) => [
    uniqueIndex("currencies_one_default")
      .on(t.isDefault)
      .where(sql`${t.isDefault}`),
    check("currencies_code", sql`${t.code} ~ '^[A-Z]{3}$'`),
    check("currencies_decimals", sql`${t.decimals} between 0 and 4`),
    check("currencies_rate", sql`${t.rate} > 0 and (${t.rate} = 1 or not ${t.isDefault})`),
    check("currencies_published", sql`${t.published} > 0`),
    check("currencies_published_whole", sql`num_nulls(${t.published}, ${t.publishedOn}) in (0, 2)`),
  ],
);

/** A section of the store. */
export const productGroups = snakeCase.table(
  "product_groups",
  {
    id: id<ProductGroupId>(),
    name: json(TranslatedLine).notNull(),
    slug: text().$type<Slug>().notNull(),
    headline: json(TranslatedNotes).notNull().default({}),
    /** What search engines show. */
    searchTexts: json(SearchTexts).notNull().default(noSearchTexts),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [unique("product_groups_slug_taken").on(t.slug)],
);

/** Where services are set up, through the panel or hypervisor its module speaks to. */
export const servers = snakeCase.table(
  "servers",
  {
    id: id<ServerId>(),
    name: text().notNull(),
    module: text()
      .$type<PanelName>()
      .notNull()
      .references(() => panels.name),
    hostname: text().$type<HostName>().notNull(),
    ip: text().notNull().default(""),
    /** The module's own port if none is given. */
    port: integer(),
    /** Whether its certificate must be valid. */
    verified: boolean().notNull().default(true),
    /** Where it need not be, the certificate that staff trust, as wsctl takes no other. */
    fingerprint: text().$type<Fingerprint>(),
    /** Empty if the secret is a key that lets wsctl in by itself. Which panels have such keys their drivers say. */
    username: text().notNull(),
    secret: bytes().notNull(),
    nameservers: json(Schema.Array(HostName)).notNull(),
    maxAccounts: integer(),
    disabled: boolean().notNull().default(false),
    groupName: text().notNull().default(""),
    location: text().notNull().default(""),
    monthlyCost: ownAmount(),
    /** Customers do not see the server among the others without one. */
    publicName: text().notNull().default(""),
    statusUrl: address(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.module),
    check("servers_fingerprint", sql`not ${t.verified} or ${t.fingerprint} is null`),
    check("servers_port", sql`${t.port} between 1 and 65535`),
    check("servers_max_accounts", sql`${t.maxAccounts} >= 0`),
    check("servers_monthly_cost", sql`${t.monthlyCost} >= 0`),
  ],
);

export const filling = pgEnum("filling", Filling.literals);

/** How the servers of a group take new services. A group without a row here fills the emptiest first. */
export const serverGroups = snakeCase.table(
  "server_groups",
  {
    name: text().primaryKey(),
    filling: filling().notNull(),
    /** The server that took the latest service, after which the next one comes in turn. */
    latestServerId: uuid()
      .$type<ServerId>()
      .references(() => servers.id, { onDelete: "set null" }),
  },
  (t) => [check("server_groups_name", sql`${t.name} <> ''`)],
);

/** What is asked of each server whether it answers, and what came of it as soon as that is known. */
export const serverChecks = snakeCase.table(
  "server_checks",
  {
    serverId: uuid()
      .$type<ServerId>()
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    check: serverCheck().notNull(),
    isAnswering: boolean(),
    /** When that began. */
    since: instant(),
  },
  (t) => [
    primaryKey({ columns: [t.serverId, t.check] }),
    check("server_checks_since", sql`(${t.isAnswering} is null) = (${t.since} is null)`),
  ],
);

/**
 * How often a server took connections in each half hour of the last day, and how often it did not. The half hours are
 * counted from 1970 on.
 */
export const serverSoundings = snakeCase.table(
  "server_soundings",
  {
    serverId: uuid()
      .$type<ServerId>()
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    check: serverCheck().notNull(),
    slot: integer().notNull(),
    answered: integer().notNull(),
    missed: integer().notNull(),
    /** When it was asked the last time, and how many milliseconds that took. */
    at: instant().notNull(),
    took: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.serverId, t.check, t.slot] })],
);

/** What servers have told about themselves. One that does not answer has no row. */
export const serverVitals = snakeCase.table(
  "server_vitals",
  {
    serverId: uuid()
      .$type<ServerId>()
      .primaryKey()
      .references(() => servers.id, { onDelete: "cascade" }),
    load: doublePrecision().notNull(),
    startedAt: instant().notNull(),
    storage: json(Storage),
  },
  (t) => [check("server_vitals_load", sql`${t.load} >= 0`)],
);

/** How many differences the last comparison found between the accounts of a server and the services here. */
export const accountChecks = snakeCase.table(
  "account_checks",
  {
    serverId: uuid()
      .$type<ServerId>()
      .primaryKey()
      .references(() => servers.id, { onDelete: "cascade" }),
    at: instant().notNull(),
    accounts: integer().notNull(),
    differences: integer().notNull(),
  },
  (t) => [check("account_checks_counts", sql`${t.accounts} >= 0 AND ${t.differences} >= 0`)],
);

/** The packages of each server with what they hold, as its panel last told. */
export const serverPackages = snakeCase.table(
  "server_packages",
  {
    serverId: uuid()
      .$type<ServerId>()
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    limits: json(PackageLimits).notNull(),
  },
  (t) => [primaryKey({ columns: [t.serverId, t.name] })],
);

/** What is on sale. An add-on is a product that has no place in the store and is sold with others. */
export const products = snakeCase.table(
  "products",
  {
    id: id<ProductId>(),
    /** Where it stands in the store: the section, and the address there. */
    groupId: uuid()
      .$type<ProductGroupId>()
      .references(() => productGroups.id),
    slug: text().$type<Slug>(),
    name: json(TranslatedLine).notNull(),
    description: json(TranslatedNotes).notNull().default({}),
    /** What search engines show. */
    searchTexts: json(SearchTexts).notNull().default(noSearchTexts),
    kind: productKind().notNull(),
    /** What sets it up. Without one there is nothing to set up, or staff do. */
    module: text()
      .$type<PanelName>()
      .references(() => panels.name),
    /** What the module is told, by its schema. */
    moduleSettings: json(Schema.Json).notNull().default({}),
    serverGroup: text().notNull().default(""),
    /** What an add-on sets at the account of the service that it is for, if it has no account of its own. */
    feature: json(Feature),
    /** Whether the service that it is for is suspended as well as long as it is not paid. */
    suspendsParent: boolean().notNull().default(false),
    payType: payType().notNull(),
    quantities: quantities().notNull().default("one"),
    setup: setup().notNull(),
    requireDomain: boolean().notNull().default(false),
    /** The name below which its customers can choose a temporary address. */
    temporaryUnder: text().$type<HostName>(),
    /** How many are left; no limit if there is no number. */
    stock: integer(),
    /** The day on which there will be more of it, once it is sold out. */
    arrivesOn: day(),
    taxable: boolean().notNull().default(true),
    status: productStatus().notNull().default("listed"),
    /** The first day on which nobody can order it any more, and what its address in the store leads to from then on. */
    retiresOn: day(),
    replacementId: uuid()
      .$type<ProductId>()
      .references((): AnyPgColumn => products.id, { onDelete: "set null" }),
    /** The day of the month on which everyone is billed, if it is the same one. */
    billingDay: integer(),
    /** If the first period has fewer days than this, the next one is charged with it. */
    chargeNextDays: integer().notNull().default(0),
    /** What welcomes the customer to it, if not the usual message. */
    welcomeTemplateId: uuid()
      .$type<TemplateId>()
      .references(() => mailTemplates.id),
    /** After how many periods it is paid for in full; never without a number. */
    periods: integer(),
    /** How early customers can renew it, if not as early as the settings say. */
    renewAhead: json(DaysAhead),
    /** After how many days it ends by itself; never without a number. */
    termDays: integer(),
    /** What the customer reads when it has ended, if not the usual message. */
    farewellTemplateId: uuid()
      .$type<TemplateId>()
      .references(() => mailTemplates.id),
    position: integer().notNull().default(0),
    /** What affiliates earn with it, if not what they earn with the others. */
    commission: json(ProductCommission),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("products_slug_taken").on(t.slug),
    // What belongs to a product as one of its section goes by both.
    unique().on(t.id, t.groupId),
    index().on(t.groupId),
    check("products_place", sql`num_nonnulls(${t.groupId}, ${t.slug}) <> 1`),
    check("products_feature", sql`${t.feature} is null or (${t.module} is null and ${t.groupId} is null)`),
    check("products_in_stock", sql`${t.stock} >= 0`),
    check("products_billing_day", sql`${t.billingDay} between 1 and 31`),
    check("products_charge_next_days", sql`${t.chargeNextDays} >= 0`),
    check("products_periods", sql`${t.periods} is null or (${t.periods} >= 1 and ${t.payType} = 'recurring')`),
    check("products_renew_ahead", sql`${t.renewAhead} is null or ${t.payType} = 'recurring'`),
    check("products_term_days", sql`${t.termDays} >= 1`),
    check(
      "products_replacement",
      sql`${t.replacementId} is null or (${t.replacementId} <> ${t.id} and ${t.retiresOn} is not null)`,
    ),
  ],
);

/** What the products of a section are compared by, such as their storage. */
export const traits = snakeCase.table(
  "traits",
  {
    id: id<TraitId>(),
    groupId: uuid()
      .$type<ProductGroupId>()
      .notNull()
      .references(() => productGroups.id, { onDelete: "cascade" }),
    /** The usual one is not written down. */
    name: json(MaybeLine).notNull(),
    /** The limit of its package that says how much a product has of it. */
    measure: text().$type<Measure>(),
    position: integer().notNull(),
  },
  (t) => [
    unique().on(t.id, t.groupId),
    index().on(t.groupId),
    check("traits_named", sql`${t.measure} is not null or ${t.name} <> '{}'`),
  ],
);

/** What a product has of the traits of its section, and of no other one. */
export const productTraits = snakeCase.table(
  "product_traits",
  {
    productId: uuid().$type<ProductId>().notNull(),
    traitId: uuid().$type<TraitId>().notNull(),
    groupId: uuid().$type<ProductGroupId>().notNull(),
    /** How much it has of it. Without a text it simply has it. */
    value: json(MaybeLine).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.traitId] }),
    index().on(t.traitId),
    foreignKey({ columns: [t.productId, t.groupId], foreignColumns: [products.id, products.groupId] }).onDelete(
      "cascade",
    ),
    foreignKey({ columns: [t.traitId, t.groupId], foreignColumns: [traits.id, traits.groupId] }).onDelete("cascade"),
  ],
);

/** What a part of a product is to be once somebody publishes it. */
export const productDrafts = snakeCase.table(
  "product_drafts",
  {
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    part: text().$type<ProductPart>().notNull(),
    /** Some parts can be without a value, which is `null` here as well. */
    value: json(Schema.Json),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    changedAt: instant().notNull(),
    /** When it is published by itself, and who wanted that. */
    publishAt: instant(),
    publisherId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.part] }),
    index().on(t.adminId),
    index().on(t.publisherId),
    index().on(t.publishAt),
  ],
);

/** Products as they once were, with all of their parts each time. One that was never published has none. */
export const productVersions = snakeCase.table(
  "product_versions",
  {
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    status: productStatus().$type<PublishedProductStatus>().notNull(),
    /** Those that are different from the version before. */
    parts: text().$type<ProductPart>().array().notNull(),
    value: json(Schema.Json).notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    publishedAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.number] }), index().on(t.adminId)],
);

/** Accounts that were set up to try a product. The records of the last ones stay when the accounts are gone. */
export const productTrials = snakeCase.table(
  "product_trials",
  {
    id: id<TrialId>(),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id),
    /** Neither the product nor the server is deleted while an account may be there. */
    serverId: uuid()
      .$type<ServerId>()
      .notNull()
      .references(() => servers.id),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** What the product said to the panel then, so that the account can be deleted whatever it says now. */
    moduleSettings: json(Schema.Json).notNull(),
    options: json(Schema.Record(Schema.String, Schema.String)).notNull(),
    domain: text().$type<HostName>().notNull(),
    username: text().notNull(),
    /** Sealed, and forgotten together with the account. */
    password: bytes(),
    moduleData: json(Schema.Record(Schema.String, Schema.String)).notNull().default({}),
    steps: json(Schema.Array(StepTaken)).notNull().default([]),
    startedAt: instant().notNull(),
    result: text().$type<TrialResult>(),
    /** When the account is to be deleted, until that is ordered. */
    endsAt: instant(),
    /** Since when nothing is left at the server. */
    goneAt: instant(),
  },
  (t) => [
    index().on(t.productId, t.startedAt),
    index().on(t.serverId),
    index().on(t.adminId),
    index()
      .on(t.endsAt)
      .where(sql`${t.endsAt} is not null`),
  ],
);

/** The products a product may be exchanged for. */
export const productUpgrades = snakeCase.table(
  "product_upgrades",
  {
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    upgradeId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    by: exchangeBy().notNull().default("customer"),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.upgradeId] }),
    check("product_upgrades_other", sql`${t.productId} <> ${t.upgradeId}`),
  ],
);

/** The products that can be had with a product. */
export const productAddons = snakeCase.table(
  "product_addons",
  {
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    addonId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** Whether the store shows it while the product is ordered. */
    atOrder: boolean().notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.addonId] }),
    index().on(t.addonId),
    check("product_addons_other", sql`${t.productId} <> ${t.addonId}`),
  ],
);

/** Configurable options that some products share. */
export const optionGroups = snakeCase.table("option_groups", {
  id: id<OptionGroupId>(),
  name: json(TranslatedLine).notNull(),
  description: json(TranslatedNotes).notNull().default({}),
});

export const optionGroupProducts = snakeCase.table(
  "option_group_products",
  {
    groupId: uuid()
      .$type<OptionGroupId>()
      .notNull()
      .references(() => optionGroups.id, { onDelete: "cascade" }),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.productId] }), index().on(t.productId)],
);

export const options = snakeCase.table(
  "options",
  {
    id: id<OptionId>(),
    groupId: uuid()
      .$type<OptionGroupId>()
      .notNull()
      .references(() => optionGroups.id, { onDelete: "cascade" }),
    name: json(TranslatedLine).notNull(),
    kind: optionKind().notNull(),
    minimum: integer().notNull().default(0),
    maximum: integer(),
    step: integer().notNull().default(1),
    /** What a quantity counts. */
    unit: json(MaybeLine).notNull().default({}),
    /** Whether a service that has some of a quantity can only get more. */
    onlyMore: boolean().notNull().default(false),
    /** The name under which the module gets the choice. */
    moduleKey: text().notNull().default(""),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [
    index().on(t.groupId),
    check(
      "options_quantities",
      sql`${t.minimum} >= 0 and (${t.maximum} is null or ${t.maximum} >= ${t.minimum}) and ${t.step} >= 1`,
    ),
  ],
);

export const optionValues = snakeCase.table(
  "option_values",
  {
    id: id<OptionValueId>(),
    optionId: uuid()
      .$type<OptionId>()
      .notNull()
      .references(() => options.id, { onDelete: "cascade" }),
    name: json(TranslatedLine).notNull(),
    moduleValue: text().notNull().default(""),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [index().on(t.optionId)],
);

/** What one product or option value costs in a currency and cycle. That of a quantity is for one unit. */
export const prices = snakeCase.table(
  "prices",
  {
    id: id<PriceId>(),
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id, { onDelete: "cascade" }),
    valueId: uuid()
      .$type<OptionValueId>()
      .references(() => optionValues.id, { onDelete: "cascade" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    cycle: cycle().$type<PaidCycle>().notNull(),
    price: bigint({ mode: "number" }).$type<Amount>().notNull(),
    setupFee: bigint({ mode: "number" }).$type<Amount>().notNull(),
  },
  (t) => [
    unique().on(t.productId, t.currency, t.cycle),
    unique().on(t.valueId, t.currency, t.cycle),
    check("prices_owner", sql`num_nonnulls(${t.productId}, ${t.valueId}) = 1`),
    check("prices_not_free", sql`${t.cycle} <> 'free'`),
    check("prices_not_negative", sql`${t.price} >= 0 and ${t.setupFee} >= 0`),
  ],
);

/** What a product costs by how much of something is used: how that is counted. */
export const usageTerms = snakeCase.table(
  "usage_terms",
  {
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    metric: metric().notNull(),
    included: bigint({ mode: "number" }).$type<Quantity>().notNull(),
    scheme: text().$type<Scheme>().notNull(),
    /** The day on which it began to cost something. What runs already is metered from the month after that. */
    introducedOn: day().notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.metric] }), check("usage_terms_included", sql`${t.included} >= 0`)],
);

/** What a unit costs from a quantity on. */
export const usagePrices = snakeCase.table(
  "usage_prices",
  {
    productId: uuid().$type<ProductId>().notNull(),
    metric: metric().notNull(),
    fromQuantity: bigint({ mode: "number" }).$type<Quantity>().notNull(),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    price: bigint({ mode: "number" }).$type<UnitPrice>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.metric, t.fromQuantity, t.currency] }),
    foreignKey({
      columns: [t.productId, t.metric],
      foreignColumns: [usageTerms.productId, usageTerms.metric],
    }).onDelete("cascade"),
    check("usage_prices_not_negative", sql`${t.fromQuantity} >= 0 and ${t.price} >= 0`),
  ],
);

/** What holds for several customers alike, such as a discount. */
export const customerGroups = snakeCase.table(
  "customer_groups",
  {
    id: id<CustomerGroupId>(),
    name: text().notNull(),
    hue: text().$type<Hue>(),
    discount: bigint({ mode: "number" }).$type<Rate>().notNull(),
    overdueExempt: boolean().notNull().default(false),
    separateInvoices: boolean().notNull().default(false),
    separateLines: boolean().notNull().default(false),
  },
  (t) => [
    unique("customer_groups_name_taken").on(t.name),
    check("customer_groups_discount", sql`${t.discount} between 0 and 100000`),
  ],
);

/** A domain extension on sale. */
export const tlds = snakeCase.table(
  "tlds",
  {
    tld: text().$type<Extension>().primaryKey(),
    /** The module that registers its domains; staff do if there is none. */
    registrar: text()
      .$type<RegistrarName>()
      .references(() => registrars.name),
    /** Whether customers can get domains with it. Those that they have are renewed either way. */
    isOnSale: boolean().notNull().default(true),
    authCodeRequired: boolean().notNull().default(true),
    /** Whether a domain waits until its order is accepted, beside its payment. */
    acceptanceRequired: boolean().notNull().default(false),
    /** How long an expired domain can still be renewed, and after that be bought back. Without a number it is as usual. */
    graceDays: integer(),
    redemptionDays: integer(),
    /** From how many days before its expiry a domain can be renewed by its customer. Without a number it is as usual. */
    renewDaysBefore: integer(),
    /** How many characters names have before the extension, to be registered. */
    shortest: integer().notNull().default(1),
    longest: integer().notNull().default(63),
    /** Where wsctl asks about names itself. Without it, IANA's list of RDAP servers says where. */
    lookup: json(Lookup),
    label: extensionLabel(),
    /** What a year costs the operator, as long as no registrar says so. */
    cost: ownAmount(),
    /** How its prices are made from what it costs. Without a rule they are set by hand. */
    rule: json(PriceRule),
    position: integer().notNull().default(0),
  },
  (t) => [
    check("tlds_cost", sql`${t.cost} >= 0`),
    check("tlds_days", sql`least(${t.graceDays}, ${t.redemptionDays}, ${t.renewDaysBefore}) >= 0`),
    check("tlds_lengths", sql`1 <= ${t.shortest} and ${t.shortest} <= ${t.longest} and ${t.longest} <= 63`),
  ],
);

/** What extensions have in common, such as a country. Customers look for extensions by it. */
export const extensionCategories = snakeCase.table("extension_categories", {
  id: id<ExtensionCategoryId>(),
  name: json(TranslatedLine).notNull(),
  position: integer().notNull().default(0),
});

export const tldCategories = snakeCase.table(
  "tld_categories",
  {
    tld: text()
      .$type<Extension>()
      .notNull()
      .references(() => tlds.tld, { onDelete: "cascade" }),
    categoryId: uuid()
      .$type<ExtensionCategoryId>()
      .notNull()
      .references(() => extensionCategories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.tld, t.categoryId] }), index().on(t.categoryId)],
);

/** What a domain costs for a number of years. Without a price it is not offered. */
export const tldPrices = snakeCase.table(
  "tld_prices",
  {
    id: id<TldPriceId>(),
    tld: text()
      .$type<Extension>()
      .notNull()
      .references(() => tlds.tld, { onDelete: "cascade" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    years: integer().notNull(),
    /** The group whose customers it is for; everyone if there is none. */
    groupId: uuid()
      .$type<CustomerGroupId>()
      .references(() => customerGroups.id, { onDelete: "cascade" }),
    register: bigint({ mode: "number" }).$type<Amount>(),
    transfer: bigint({ mode: "number" }).$type<Amount>(),
    renew: bigint({ mode: "number" }).$type<Amount>(),
  },
  (t) => [
    unique().on(t.tld, t.currency, t.years, t.groupId).nullsNotDistinct(),
    index().on(t.groupId),
    check("tld_prices_years", sql`${t.years} between 1 and 10`),
    check("tld_prices_not_negative", sql`least(${t.register}, ${t.transfer}, ${t.renew}) >= 0`),
  ],
);

/** What is charged for the domains of an extension beside their years. `DomainFees` says what it means if there is none. */
export const tldFees = snakeCase.table(
  "tld_fees",
  {
    id: id<TldFeeId>(),
    tld: text()
      .$type<Extension>()
      .notNull()
      .references(() => tlds.tld, { onDelete: "cascade" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    /** The group whose customers it is for; everyone if there is none. */
    groupId: uuid()
      .$type<CustomerGroupId>()
      .references(() => customerGroups.id, { onDelete: "cascade" }),
    idProtection: bigint({ mode: "number" }).$type<Amount>(),
    records: bigint({ mode: "number" }).$type<Amount>(),
    forwards: bigint({ mode: "number" }).$type<Amount>(),
    grace: bigint({ mode: "number" }).$type<Amount>(),
    redemption: bigint({ mode: "number" }).$type<Amount>(),
  },
  (t) => [
    unique().on(t.tld, t.currency, t.groupId).nullsNotDistinct(),
    index().on(t.groupId),
    check(
      "tld_fees_not_negative",
      sql`least(${t.idProtection}, ${t.records}, ${t.forwards}, ${t.grace}, ${t.redemption}) >= 0`,
    ),
  ],
);

/** What a registrar asked for an extension the last time, whether or not it is sold here. */
export const registrarCosts = snakeCase.table(
  "registrar_costs",
  {
    registrar: text()
      .$type<RegistrarName>()
      .notNull()
      .references(() => registrars.name),
    tld: text().$type<Extension>().notNull(),
    costs: json(Asked).notNull(),
  },
  (t) => [primaryKey({ columns: [t.registrar, t.tld] })],
);

/** When a registrar told its costs the last time, whether or not there was anything new. */
export const costReadings = snakeCase.table("cost_readings", {
  registrar: text()
    .$type<RegistrarName>()
    .primaryKey()
    .references(() => registrars.name),
  readAt: instant().notNull(),
});

/** A cost that a registrar has changed. What it tells for the first time is no change. */
export const costChanges = snakeCase.table(
  "cost_changes",
  {
    id: id<CostChangeId>(),
    registrar: text()
      .$type<RegistrarName>()
      .notNull()
      .references(() => registrars.name),
    tld: text().$type<Extension>().notNull(),
    kind: costKind().notNull(),
    /** Nothing if it was not offered. */
    before: json(Cost),
    after: json(Cost),
    changedAt: instant().notNull(),
  },
  (t) => [index().on(t.registrar, t.tld)],
);

/** A discount for a code. How often it was used is the number of orders that name it. */
export const promotions = snakeCase.table(
  "promotions",
  {
    id: id<PromotionId>(),
    code: text().$type<PromotionCode>().notNull(),
    discount: json(Discount).notNull(),
    /** Whether renewals are discounted too, and how many if not all of them. */
    recurring: boolean().notNull().default(false),
    renewals: integer(),
    /** The cycles it is for; none means all. */
    cycles: json(Schema.Array(Cycle)).notNull(),
    /** The domains it is for, if it is for those and not for products. */
    domains: json(DomainsInPromotion),
    startsOn: day(),
    endsOn: day(),
    maxUses: integer(),
    oncePerCustomer: boolean().notNull().default(false),
    newCustomersOnly: boolean().notNull().default(false),
    presentCustomersOnly: boolean().notNull().default(false),
    /** Whether staff have ended it before its last day. */
    isStopped: boolean().notNull().default(false),
    notes: text().notNull().default(""),
  },
  (t) => [
    unique("promotions_code_taken").on(t.code),
    check("promotions_code_upper", sql`${t.code} = upper(${t.code})`),
    check("promotions_dates", sql`${t.endsOn} >= ${t.startsOn}`),
    check("promotions_limits", sql`coalesce(${t.renewals} > 0, true) and coalesce(${t.maxUses} > 0, true)`),
  ],
);

/** The products a promotion is for; none means all. A product is not deleted as long as one is for it. */
export const promotionProducts = snakeCase.table(
  "promotion_products",
  {
    promotionId: uuid()
      .$type<PromotionId>()
      .notNull()
      .references(() => promotions.id, { onDelete: "cascade" }),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id),
  },
  (t) => [primaryKey({ columns: [t.promotionId, t.productId] })],
);

/** The groups of customers that a promotion is for; none means all. A group is not deleted as long as one is for it. */
export const promotionGroups = snakeCase.table(
  "promotion_groups",
  {
    promotionId: uuid()
      .$type<PromotionId>()
      .notNull()
      .references(() => promotions.id, { onDelete: "cascade" }),
    groupId: uuid()
      .$type<CustomerGroupId>()
      .notNull()
      .references(() => customerGroups.id),
  },
  (t) => [primaryKey({ columns: [t.promotionId, t.groupId] })],
);

/** A tax of a region. Without a country or an area it is for any. */
export const taxRules = snakeCase.table(
  "tax_rules",
  {
    id: id<TaxRuleId>(),
    level: integer().$type<TaxLevel>().notNull(),
    name: json(TranslatedLine).notNull(),
    country: text().$type<KnownCountry>(),
    /** The area of an address, by its code where its country has a list of them. */
    area: text().$type<KnownArea>(),
    rate: bigint({ mode: "number" }).$type<Rate>().notNull(),
    /** The member state of the European Union whose published rate it has. Without one, somebody has entered the rate. */
    follows: text().$type<CountryCode>(),
  },
  (t) => [
    uniqueIndex("tax_rules_region_taken").on(
      t.level,
      sql`coalesce(${t.country}, '')`,
      sql`lower(coalesce(${t.area}, ''))`,
    ),
    check("tax_rules_level", sql`${t.level} in (1, 2)`),
    check("tax_rules_rate", sql`${t.rate} >= 0`),
    check("tax_rules_area_needs_country", sql`${t.area} is null or ${t.country} is not null`),
    check("tax_rules_follows_state", sql`${t.follows} is null or ${t.area} is null`),
  ],
);

/**
 * What a server or a registrar has and no customer does, such as the account of the operator, so that staff are not asked
 * again whose it is.
 */
export const putAside = snakeCase.table(
  "put_aside",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    serverId: uuid()
      .$type<ServerId>()
      .references(() => servers.id, { onDelete: "cascade" }),
    registrar: text()
      .$type<RegistrarName>()
      .references(() => registrars.name, { onDelete: "cascade" }),
    /** The ID of an account at its server, or the name of a domain. */
    name: text().notNull(),
  },
  (t) => [
    unique("put_aside_once").on(t.serverId, t.registrar, t.name).nullsNotDistinct(),
    index().on(t.registrar),
    check("put_aside_somewhere", sql`num_nonnulls(${t.serverId}, ${t.registrar}) = 1`),
  ],
);
