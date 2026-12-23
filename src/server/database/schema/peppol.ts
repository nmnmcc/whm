/** What is sent through Peppol, and how that went. */
import { sql } from "drizzle-orm";
import { check, index, pgEnum, snakeCase, text, unique, uuid } from "drizzle-orm/pg-core";

import type { CorrectionId, DeliveryId, DeliveryStepId, InvoiceId } from "#domain/Ids";
import type { AccessPointName } from "#domain/Modules";
import { DeliveryState } from "#domain/Peppol";

import { id, instant } from "../columns.ts";
import { accessPoints } from "./drivers.ts";
import { corrections, invoices } from "./sales.ts";

export const deliveryState = pgEnum("delivery_state", DeliveryState.literals);

/** A document of an invoice on its way to the buyer, through the access point of the operator. */
export const deliveries = snakeCase.table(
  "deliveries",
  {
    id: id<DeliveryId>(),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .notNull()
      .references(() => invoices.id),
    /** A credit or debit note of the invoice, or nothing for the invoice itself. */
    correctionId: uuid()
      .$type<CorrectionId>()
      .references(() => corrections.id),
    state: deliveryState().notNull(),
    /** The access point that has it, and its name there, once it was handed over. The name outlives the access point. */
    accessPoint: text()
      .$type<AccessPointName>()
      .references(() => accessPoints.name, { onDelete: "set null" }),
    reference: text(),
    /** When the access point is asked again what has become of it, as long as it is on its way. */
    dueAt: instant(),
  },
  (t) => [
    unique().on(t.invoiceId, t.correctionId).nullsNotDistinct(),
    index().on(t.dueAt),
    check("deliveries_reference", sql`${t.accessPoint} is null or ${t.reference} is not null`),
    // An access point that is still asked about something cannot go.
    check("deliveries_asked", sql`${t.state} <> 'transit' or ${t.accessPoint} is not null`),
    check("deliveries_handed_over", sql`${t.state} in ('waiting', 'failed') or ${t.reference} is not null`),
    check("deliveries_due", sql`(${t.state} = 'transit') = (${t.dueAt} is not null)`),
  ],
);

/** The log of a delivery: each change of its state, and what the access point said about it. */
export const deliverySteps = snakeCase.table(
  "delivery_steps",
  {
    /** In the order of the steps, also of those at the same moment. */
    id: id<DeliveryStepId>(),
    deliveryId: uuid()
      .$type<DeliveryId>()
      .notNull()
      .references(() => deliveries.id),
    state: deliveryState().notNull(),
    detail: text(),
    at: instant().notNull(),
  },
  (t) => [index().on(t.deliveryId, t.at)],
);
