/** Custom fields, and what was filled in for them. */
import { sql } from "drizzle-orm";
import {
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

import { type FieldKey, Shape } from "#domain/CustomFields";
import type { CustomerId, DepartmentId, FieldId, ProductId, ServiceId, TicketId } from "#domain/Ids";
import { TranslatedLine, TranslatedNotes } from "#domain/Translated";

import { bytes, id, json } from "../columns.ts";
import { products } from "./catalog.ts";
import { customers } from "./customers.ts";
import { services } from "./sales.ts";
import { departments, tickets } from "./support.ts";

/** Whose fields they are: every customer's, those of a product, which its services keep, or of a department, which its tickets keep. */
export const fieldOwner = pgEnum("field_owner", ["customers", "product", "department"]);

export const fields = snakeCase.table(
  "fields",
  {
    id: id<FieldId>(),
    of: fieldOwner().notNull(),
    productId: uuid()
      .$type<ProductId>()
      .references(() => products.id, { onDelete: "cascade" }),
    departmentId: uuid()
      .$type<DepartmentId>()
      // What was filled in hangs on them, so a department cannot go before another one has them.
      .references(() => departments.id),
    key: text().$type<FieldKey>().notNull(),
    name: json(TranslatedLine).notNull(),
    description: json(TranslatedNotes).notNull().default({}),
    shape: json(Shape).notNull(),
    staffOnly: boolean().notNull(),
    required: boolean().notNull(),
    asked: boolean().notNull(),
    onInvoice: boolean().notNull(),
    origin: boolean().notNull().default(false),
    /** One that is off keeps what was filled in. */
    enabled: boolean().notNull().default(true),
    position: integer().notNull().default(0),
  },
  (t) => [
    unique("fields_key_taken").on(t.of, t.productId, t.departmentId, t.key).nullsNotDistinct(),
    unique("fields_owner").on(t.id, t.of),
    uniqueIndex("fields_one_origin")
      .on(t.origin)
      .where(sql`${t.origin}`),
    index().on(t.productId),
    index().on(t.departmentId),
    check(
      "fields_of",
      sql`(${t.of} = 'product') = (${t.productId} is not null) and (${t.of} = 'department') = (${t.departmentId} is not null)`,
    ),
    check("fields_required_seen", sql`not (${t.required} and ${t.staffOnly})`),
    check("fields_origin", sql`not ${t.origin} or ${t.of} = 'customers'`),
    check("fields_on_invoice", sql`not ${t.onInvoice} or ${t.of} <> 'department'`),
    check("fields_shown", sql`not (${t.onInvoice} or ${t.origin}) or ${t.shape} ->> '_tag' <> 'Password'`),
  ],
);

/** What was filled in. Nothing is kept of a field that is empty or not ticked. */
export const fieldValues = snakeCase.table(
  "field_values",
  {
    fieldId: uuid().$type<FieldId>().notNull(),
    /** Whose field it is, which says whose value it is. */
    of: fieldOwner().notNull(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "cascade" }),
    ticketId: uuid()
      .$type<TicketId>()
      .references(() => tickets.id, { onDelete: "cascade" }),
    value: json(Schema.Union([Schema.String, Schema.Boolean])),
    /** A password, sealed. */
    secret: bytes(),
  },
  (t) => [
    foreignKey({ name: "field_values_field", columns: [t.fieldId, t.of], foreignColumns: [fields.id, fields.of] })
      .onUpdate("cascade")
      .onDelete("cascade"),
    unique("field_values_once").on(t.fieldId, t.customerId, t.serviceId, t.ticketId).nullsNotDistinct(),
    index().on(t.customerId),
    index().on(t.serviceId),
    index().on(t.ticketId),
    check(
      "field_values_whose",
      sql`(${t.of} = 'customers') = (${t.customerId} is not null) and (${t.of} = 'product') = (${t.serviceId} is not null) and (${t.of} = 'department') = (${t.ticketId} is not null)`,
    ),
    check("field_values_one", sql`num_nonnulls(${t.value}, ${t.secret}) = 1`),
  ],
);
