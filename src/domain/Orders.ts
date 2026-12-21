/** Orders: how one is placed, and how customers and staff see them. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart } from "./Cart.ts";
import { CustomerId, DomainId, OrderId, ServiceAddonId, ServiceId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { HostName, Line, Notes, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { DomainKind, DomainStatus, OrderStatus, ServiceStatus } from "./Vocabulary.ts";

export const Placement = Schema.Struct({
  cart: Cart,
  /** For whom the domains are registered. */
  registrant: Schema.NullOr(Registrant),
  /** How the customer wants to pay. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
  /** The code of the affiliate who brought the customer. */
  referrer: Schema.NullOr(Line),
  /** What the customer was told that it costs. Nothing is ordered if that is not true any more. */
  total: Schema.optionalKey(Amount),
});
export type Placement = typeof Placement.Type;

/** What came of placing an order. The invoice of one that costs nothing is already paid. */
export const Placed = Schema.Struct({ ...OrderName.fields, invoice: InvoiceName });
export type Placed = typeof Placed.Type;

/** Why staff withdraw an order. */
export const Withdrawal = OrderStatus.pick(["cancelled", "fraud"]);
export type Withdrawal = typeof Withdrawal.Type;

/** A line in the list of a customer's orders. */
export const OrderEntry = Schema.Struct({
  id: OrderId,
  number: Schema.String,
  status: OrderStatus,
  total: Money,
  placedOn: CalendarDate,
  invoice: Schema.NullOr(InvoiceName),
});
export type OrderEntry = typeof OrderEntry.Type;

/** An order as its customer sees it, with what came of it. */
export const OrderView = Schema.Struct({
  ...OrderEntry.fields,
  /** The code that was used. */
  promotion: Schema.NullOr(Schema.String),
  notes: Schema.String,
  services: Schema.Array(Schema.Struct({ ...ServiceName.fields, status: ServiceStatus })),
  addons: Schema.Array(
    Schema.Struct({ id: ServiceAddonId, serviceId: ServiceId, name: TranslatedLine, status: ServiceStatus }),
  ),
  domains: Schema.Array(
    Schema.Struct({ id: DomainId, name: HostName, kind: DomainKind, years: Schema.Int, status: DomainStatus }),
  ),
  /** The domains that it renews, with the day up to which they are paid then. */
  renewals: Schema.Array(Schema.Struct({ id: DomainId, name: HostName, until: CalendarDate })),
});
export type OrderView = typeof OrderView.Type;

/** A line in the list of orders that staff see. */
export const StaffOrderEntry = Schema.Struct({ ...OrderEntry.fields, customer: CustomerName });
export type StaffOrderEntry = typeof StaffOrderEntry.Type;

/** An order as staff see it. */
export const StaffOrderView = Schema.Struct({
  ...OrderView.fields,
  customer: CustomerName,
  /** The address it was placed from. */
  ip: Schema.String,
});
export type StaffOrderView = typeof StaffOrderView.Type;

export const OrderFilter = Schema.Struct({
  status: Schema.optionalKey(OrderStatus),
  before: Schema.optionalKey(OrderId),
});
export type OrderFilter = typeof OrderFilter.Type;

export const StaffOrderFilter = Schema.Struct({
  ...OrderFilter.fields,
  /** Part of a number. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
});
export type StaffOrderFilter = typeof StaffOrderFilter.Type;
