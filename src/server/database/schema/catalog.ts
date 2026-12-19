/** What is on sale, where it is set up, and what it costs. */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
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

import type { Amount } from "#domain/Amount";
import { Cycle } from "#domain/Cycle";
import type {
  AddonId,
  OptionGroupId,
  OptionId,
  OptionValueId,
  PriceId,
  ProductGroupId,
  ProductId,
  PromotionId,
  ServerId,
  TaxRuleId,
  TldPriceId,
} from "#domain/Ids";
import type { Rate } from "#domain/Rate";
import { type CountryCode, type CurrencyCode, type Extension, HostName, type Slug } from "#domain/Text";
import { OptionKind, PayType, ProductKind, PromotionKind, Setup } from "#domain/Vocabulary";

import { bytes, day, id, instant, json } from "../columns.ts";

export const cycle = pgEnum("cycle", Cycle.literals);
export const optionKind = pgEnum("option_kind", OptionKind.literals);
export const payType = pgEnum("pay_type", PayType.literals);
export const productKind = pgEnum("product_kind", ProductKind.literals);
export const promotionKind = pgEnum("promotion_kind", PromotionKind.literals);
export const setup = pgEnum("setup", Setup.literals);

/** A currency on offer. Its rate to the default currency is for display only. */
export const currencies = snakeCase.table(
  "currencies",
  {
    code: text().$type<CurrencyCode>().primaryKey(),
    prefix: text().notNull().default(""),
    suffix: text().notNull().default(""),
    decimals: integer().notNull().default(2),
    rate: doublePrecision().notNull().default(1),
    isDefault: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex("currencies_one_default")
      .on(t.isDefault)
      .where(sql`${t.isDefault}`),
    check("currencies_code", sql`${t.code} ~ '^[A-Z]{3}$'`),
    check("currencies_decimals", sql`${t.decimals} between 0 and 4`),
    check("currencies_rate", sql`${t.rate} > 0`),
  ],
);

/** A section of the store. */
export const productGroups = snakeCase.table(
  "product_groups",
  {
    id: id<ProductGroupId>(),
    name: text().notNull(),
    slug: text().$type<Slug>().notNull(),
    headline: text().notNull().default(""),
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
    module: text().notNull(),
    hostname: text().$type<HostName>().notNull(),
    ip: text().notNull().default(""),
    /** The module's own port if none is given. */
    port: integer(),
    secure: boolean().notNull().default(true),
    username: text().notNull().default(""),
    secret: bytes(),
    nameservers: json(Schema.Array(HostName)).notNull(),
    maxAccounts: integer(),
    disabled: boolean().notNull().default(false),
    groupName: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.module),
    check("servers_port", sql`${t.port} between 1 and 65535`),
    check("servers_max_accounts", sql`${t.maxAccounts} >= 0`),
  ],
);

export const products = snakeCase.table(
  "products",
  {
    id: id<ProductId>(),
    groupId: uuid()
      .$type<ProductGroupId>()
      .notNull()
      .references(() => productGroups.id),
    name: text().notNull(),
    slug: text().$type<Slug>().notNull(),
    description: text().notNull().default(""),
    kind: productKind().notNull(),
    /** What sets it up; staff do if there is none. */
    module: text(),
    moduleConfig: json(Schema.Record(Schema.String, Schema.String)).notNull(),
    serverGroup: text().notNull().default(""),
    payType: payType().notNull(),
    setup: setup().notNull(),
    requireDomain: boolean().notNull().default(false),
    /** How many are left; no limit if there is no number. */
    stock: integer(),
    taxable: boolean().notNull().default(true),
    hidden: boolean().notNull().default(false),
    retired: boolean().notNull().default(false),
    /** The day of the month on which everyone is billed, if it is the same one. */
    billingDay: integer(),
    /** If the first period has fewer days than this, the next one is charged with it. */
    chargeNextDays: integer().notNull().default(0),
    welcomeTemplate: text(),
    position: integer().notNull().default(0),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("products_slug_taken").on(t.slug),
    index().on(t.groupId),
    check("products_in_stock", sql`${t.stock} >= 0`),
    check("products_billing_day", sql`${t.billingDay} between 1 and 31`),
    check("products_charge_next_days", sql`${t.chargeNextDays} >= 0`),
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
  },
  (t) => [primaryKey({ columns: [t.productId, t.upgradeId] })],
);

/** An extra for services of some products. */
export const addons = snakeCase.table("addons", {
  id: id<AddonId>(),
  name: text().notNull(),
  description: text().notNull().default(""),
  taxable: boolean().notNull().default(true),
  hidden: boolean().notNull().default(false),
  retired: boolean().notNull().default(false),
});

export const addonProducts = snakeCase.table(
  "addon_products",
  {
    addonId: uuid()
      .$type<AddonId>()
      .notNull()
      .references(() => addons.id, { onDelete: "cascade" }),
    productId: uuid()
      .$type<ProductId>()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.addonId, t.productId] }), index().on(t.productId)],
);

/** Configurable options that some products share. */
export const optionGroups = snakeCase.table("option_groups", {
  id: id<OptionGroupId>(),
  name: text().notNull(),
  description: text().notNull().default(""),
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
    name: text().notNull(),
    kind: optionKind().notNull(),
    minimum: integer().notNull().default(0),
    maximum: integer(),
    /** The name under which the module gets the choice. */
    moduleKey: text().notNull().default(""),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [
    index().on(t.groupId),
    check("options_quantities", sql`${t.minimum} >= 0 and (${t.maximum} is null or ${t.maximum} >= ${t.minimum})`),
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
    name: text().notNull(),
    moduleValue: text().notNull().default(""),
    hidden: boolean().notNull().default(false),
    position: integer().notNull().default(0),
  },
  (t) => [index().on(t.optionId)],
);

/** What one product, add-on or option value costs in a currency and cycle. That of a quantity is for one unit. */
export const prices = snakeCase.table(
  "prices",
  {
    id: id<PriceId>(),
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id, { onDelete: "cascade" }),
    addonId: uuid()
      .$type<AddonId>()
      .references(() => addons.id, { onDelete: "cascade" }),
    valueId: uuid()
      .$type<OptionValueId>()
      .references(() => optionValues.id, { onDelete: "cascade" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    cycle: cycle().notNull(),
    price: bigint({ mode: "number" }).$type<Amount>().notNull(),
    setupFee: bigint({ mode: "number" }).$type<Amount>().notNull(),
  },
  (t) => [
    unique().on(t.productId, t.currency, t.cycle),
    unique().on(t.addonId, t.currency, t.cycle),
    unique().on(t.valueId, t.currency, t.cycle),
    check("prices_owner", sql`num_nonnulls(${t.productId}, ${t.addonId}, ${t.valueId}) = 1`),
    check("prices_not_negative", sql`${t.price} >= 0 and ${t.setupFee} >= 0`),
  ],
);

/** A domain extension on sale. */
export const tlds = snakeCase.table(
  "tlds",
  {
    tld: text().$type<Extension>().primaryKey(),
    /** The module that registers its domains; staff do if there is none. */
    registrar: text(),
    authCodeRequired: boolean().notNull().default(true),
    idProtection: boolean().notNull().default(false),
    dnsManagement: boolean().notNull().default(false),
    /** How long an expired domain can still be renewed. */
    graceDays: integer().notNull().default(0),
    position: integer().notNull().default(0),
  },
  (t) => [check("tlds_grace_days", sql`${t.graceDays} >= 0`)],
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
    register: bigint({ mode: "number" }).$type<Amount>(),
    transfer: bigint({ mode: "number" }).$type<Amount>(),
    renew: bigint({ mode: "number" }).$type<Amount>(),
  },
  (t) => [
    unique().on(t.tld, t.currency, t.years),
    check("tld_prices_years", sql`${t.years} between 1 and 10`),
    check("tld_prices_not_negative", sql`least(${t.register}, ${t.transfer}, ${t.renew}) >= 0`),
  ],
);

/** A discount for a code. How often it was used is the number of orders that name it. */
export const promotions = snakeCase.table(
  "promotions",
  {
    id: id<PromotionId>(),
    code: text().notNull(),
    kind: promotionKind().notNull(),
    rate: bigint({ mode: "number" }).$type<Rate>(),
    amount: bigint({ mode: "number" }).$type<Amount>(),
    currency: text()
      .$type<CurrencyCode>()
      .references(() => currencies.code),
    /** Whether renewals are discounted too, and how many if not all of them. */
    recurring: boolean().notNull().default(false),
    renewals: integer(),
    /** The cycles it is for; none means all. */
    cycles: json(Schema.Array(Cycle)).notNull(),
    startsOn: day(),
    endsOn: day(),
    maxUses: integer(),
    oncePerCustomer: boolean().notNull().default(false),
    newCustomersOnly: boolean().notNull().default(false),
    notes: text().notNull().default(""),
  },
  (t) => [
    unique("promotions_code_taken").on(t.code),
    check("promotions_code_upper", sql`${t.code} = upper(${t.code})`),
    check(
      "promotions_value",
      sql`(${t.kind} = 'percent') = (${t.rate} is not null)
      and (${t.kind} in ('fixed', 'override')) = (${t.amount} is not null and ${t.currency} is not null)
      and (${t.amount} is null) = (${t.currency} is null)
      and coalesce(${t.rate} between 1 and 100000, true) and coalesce(${t.amount} >= 0, true)`,
    ),
    check("promotions_dates", sql`${t.endsOn} >= ${t.startsOn}`),
    check("promotions_limits", sql`coalesce(${t.renewals} > 0, true) and coalesce(${t.maxUses} > 0, true)`),
  ],
);

/** The products a promotion is for; none means all. */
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
      .references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.promotionId, t.productId] })],
);

/** A tax of a region. Without a country or state it is for any. */
export const taxRules = snakeCase.table(
  "tax_rules",
  {
    id: id<TaxRuleId>(),
    level: integer().notNull(),
    name: text().notNull(),
    country: text().$type<CountryCode>(),
    state: text(),
    rate: bigint({ mode: "number" }).$type<Rate>().notNull(),
  },
  (t) => [
    check("tax_rules_level", sql`${t.level} in (1, 2)`),
    check("tax_rules_rate", sql`${t.rate} >= 0`),
    check("tax_rules_state_needs_country", sql`${t.state} is null or ${t.country} is not null`),
  ],
);
