/** Changes of running services: what can be changed, and what that costs. */
import { Schema } from "effect";

import { Quantity } from "./Cart.ts";
import { Choices } from "./Choice.ts";
import { Cycle, Period } from "./Cycle.ts";
import { CustomerId, OptionId, OptionValueId, ProductId, ServiceId, UpgradeId } from "./Ids.ts";
import { UsageOffer } from "./Metering.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, ProductName, ServiceName } from "./Reference.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { OptionKind, Quantities } from "./Vocabulary.ts";

/** Asks for another plan, another cycle, another quantity or other options. */
export const ServiceChange = Schema.Struct({
  productId: ProductId,
  cycle: Cycle,
  quantity: Quantity,
  choices: Choices,
});
export type ServiceChange = typeof ServiceChange.Type;

/** An option of the plan of a running service, with what it can be set to. */
export const ServiceOption = Schema.Struct({
  id: OptionId,
  name: TranslatedLine,
  kind: OptionKind,
  /** How many there can be of a quantity; no limit without a maximum. */
  minimum: Schema.Int,
  maximum: Schema.NullOr(Schema.Int),
  /** With what each adds to the price of the service in its cycle. Of a quantity it is the price of one. */
  values: Schema.NonEmptyArray(Schema.Struct({ id: OptionValueId, name: TranslatedLine, price: Money })),
});
export type ServiceOption = typeof ServiceOption.Type;

/** What a change costs. */
export const ChangeQuote = Schema.Struct({
  product: ProductName,
  cycle: Cycle,
  quantity: Schema.Int,
  choices: Choices,
  /** What is chosen, in the language of the customer. */
  labels: Schema.Array(Schema.String),
  /** What each period costs from then on. */
  recurring: Money,
  /** What the rest of the paid time is worth now, and what it costs after the change. */
  credit: Money,
  charge: Money,
  /** What is to be paid for the change, with the taxes on it. If it is negative, the customer gets it as credit. */
  due: Money,
  /** The time that is paid for. */
  period: Schema.NullOr(Period),
  /** What it costs from then on by how much of it is used, on top of the price. */
  usage: Schema.Array(UsageOffer),
});
export type ChangeQuote = typeof ChangeQuote.Type;

/** An add-on that a running service can get. */
export const AddonOffer = Schema.Struct({
  id: ProductId,
  name: TranslatedLine,
  description: TranslatedNotes,
  quantities: Quantities,
  /** How many are left; no limit without a number. */
  stock: Schema.NullOr(Schema.Int),
  cycle: Cycle,
  /** The price of one. */
  recurring: Money,
  /** What is to be paid until the service is due, with the setup and the taxes on both. */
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
