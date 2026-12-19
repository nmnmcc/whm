/** Changes of running services: what can be changed, and what that costs. */
import { Schema } from "effect";

import { Choices } from "./Choice.ts";
import { Cycle, Period } from "./Cycle.ts";
import { AddonId, CustomerId, ProductId, ServiceId, UpgradeId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, ProductName, ServiceName } from "./Reference.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** Asks for another plan, another cycle or other options. */
export const ServiceChange = Schema.Struct({ productId: ProductId, cycle: Cycle, choices: Choices });
export type ServiceChange = typeof ServiceChange.Type;

/** What a change costs. */
export const ChangeQuote = Schema.Struct({
  product: ProductName,
  cycle: Cycle,
  choices: Choices,
  /** What is chosen, in the language of the customer. */
  labels: Schema.Array(Schema.String),
  /** What each period costs from then on. */
  recurring: Money,
  /** What the rest of the paid time is worth now, and what it costs after the change. */
  credit: Money,
  charge: Money,
  /** What is to be paid for the change. If it is negative, the customer gets it as credit. */
  due: Money,
  /** The time that is paid for. */
  period: Schema.NullOr(Period),
});
export type ChangeQuote = typeof ChangeQuote.Type;

/** An add-on that a running service can get. */
export const AddonOffer = Schema.Struct({
  id: AddonId,
  name: TranslatedLine,
  description: TranslatedNotes,
  cycle: Cycle,
  recurring: Money,
  /** What is to be paid until the service is due, with the setup. */
  due: Money,
  period: Schema.NullOr(Period),
});
export type AddonOffer = typeof AddonOffer.Type;

/** A change that was ordered. One that costs something is made when its invoice is paid. */
export const UpgradeEntry = Schema.Struct({
  id: UpgradeId,
  service: ServiceName,
  product: ProductName,
  cycle: Cycle,
  recurring: Money,
  applied: Schema.Boolean,
  invoice: Schema.NullOr(InvoiceName),
  createdAt: Schema.DateTimeUtc,
});
export type UpgradeEntry = typeof UpgradeEntry.Type;

export const StaffUpgradeEntry = Schema.Struct({ ...UpgradeEntry.fields, customer: CustomerName });
export type StaffUpgradeEntry = typeof StaffUpgradeEntry.Type;

export const UpgradeFilter = Schema.Struct({
  serviceId: Schema.optionalKey(ServiceId),
  before: Schema.optionalKey(UpgradeId),
});
export type UpgradeFilter = typeof UpgradeFilter.Type;

export const StaffUpgradeFilter = Schema.Struct({
  ...UpgradeFilter.fields,
  customerId: Schema.optionalKey(CustomerId),
});
export type StaffUpgradeFilter = typeof StaffUpgradeFilter.Type;
