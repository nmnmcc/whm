/** Changes of prices that are planned or were made, and what each does to which service or domain. */
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgEnum,
  primaryKey,
  snakeCase,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { Agreed } from "#domain/Discount";
import type { AdminId, CustomerId, DomainId, MailId, PriceChangeId, RepricedItemId, ServiceId } from "#domain/Ids";
import { PriceChange, PriceChangeEntry, RepricedState } from "#domain/PriceChanges";
import { TranslatedNotes } from "#domain/Translated";

import { day, id, instant, json } from "../columns.ts";
import { customers } from "./customers.ts";
import { domains, services } from "./sales.ts";
import { admins } from "./system.ts";

export const repricedState = pgEnum("repriced_state", RepricedState.literals);

export const priceChanges = snakeCase.table(
  "price_changes",
  {
    id: id<PriceChangeId>(),
    change: json(PriceChange).notNull(),
    /** Every period that begins on this day or later costs the new price. */
    day: day().notNull(),
    /** What it was reckoned to bring in by the month when it was planned. */
    monthly: json(PriceChangeEntry.fields.monthly).notNull(),
    /** The day on which customers are told, if they are, and why it is so. */
    noticeOn: day(),
    reason: json(TranslatedNotes).notNull().default({}),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    createdAt: instant().notNull(),
    /** When the mails were ordered. */
    noticedAt: instant(),
    /** Since when the store has the prices. A change that is not for the store has none. */
    listedAt: instant(),
    withdrawnAt: instant(),
  },
  (t) => [index().on(t.adminId), check("price_changes_told", sql`${t.noticedAt} is null or ${t.noticeOn} is not null`)],
);

/** A service or a domain whose price changes. A trigger settles what becomes of it when its price or its plan does. */
export const repricedItems = snakeCase.table(
  "repriced_items",
  {
    id: id<RepricedItemId>(),
    changeId: uuid()
      .$type<PriceChangeId>()
      .notNull()
      .references(() => priceChanges.id, { onDelete: "cascade" }),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "cascade" }),
    domainId: uuid()
      .$type<DomainId>()
      .references(() => domains.id, { onDelete: "cascade" }),
    /** What was agreed when it was planned, and what is agreed from then on. */
    now: bigint({ mode: "number" }).$type<Agreed>().notNull(),
    next: bigint({ mode: "number" }).$type<Agreed>().notNull(),
    /** For how many months both are paid. */
    months: integer().notNull(),
    /** The first day of the first period that costs the new price. */
    firstOn: day().notNull(),
    state: repricedState().notNull().default("planned"),
  },
  (t) => [
    index().on(t.changeId, t.id),
    index().on(t.customerId),
    // Nobody is told of two new prices for the same thing.
    uniqueIndex("repriced_items_service")
      .on(t.serviceId)
      .where(sql`${t.state} = 'planned'`),
    uniqueIndex("repriced_items_domain")
      .on(t.domainId)
      .where(sql`${t.state} = 'planned'`),
    index("repriced_items_of_service").on(t.serviceId),
    index("repriced_items_of_domain").on(t.domainId),
    check("repriced_items_one", sql`num_nonnulls(${t.serviceId}, ${t.domainId}) = 1`),
    check("repriced_items_moved", sql`${t.now} <> ${t.next} and ${t.next} >= 0`),
  ],
);

/** The mails that tell customers of a change. */
export const priceNotices = snakeCase.table(
  "price_notices",
  {
    changeId: uuid()
      .$type<PriceChangeId>()
      .notNull()
      .references(() => priceChanges.id, { onDelete: "cascade" }),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** The ID of a mail is there before the mail is, so that what came of it is found in the log. */
    mailId: uuid()
      .$type<MailId>()
      .notNull()
      .default(sql`uuidv7()`),
  },
  (t) => [primaryKey({ columns: [t.changeId, t.customerId] }), unique().on(t.mailId), index().on(t.customerId)],
);
