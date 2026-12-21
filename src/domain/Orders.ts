/** Orders: how one is placed, what staff do with it, and how customers and staff see them. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart } from "./Cart.ts";
import { Period } from "./Cycle.ts";
import { CustomerId, DomainId, OrderId, OrderLabelId, ServerId, ServiceId } from "./Ids.ts";
import { GatewayName, PanelName, RegistrarName, Secret } from "./Modules.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { HostName, Line, Notes, OptionalLine } from "./Text.ts";
import { DomainKind, DomainStatus, Hue, OrderStatus, ServiceStatus } from "./Vocabulary.ts";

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

/** What happens to a service of an order that is accepted. */
const ServiceAcceptance = Schema.Struct({
  id: ServiceId,
  /** If not, it waits until staff set it up. */
  isSetUp: Schema.Boolean,
  /** Whether the customer gets a mail once it is set up. */
  isWelcomed: Schema.Boolean,
  /** The server of its product's panel that it will be at. Without one, wsctl chooses. */
  serverId: Schema.NullOr(ServerId),
  /** Without them, wsctl makes them up. */
  username: OptionalLine,
  password: Schema.optionalKey(Secret),
});

/** What happens to a domain of an order that is accepted. */
const DomainAcceptance = Schema.Struct({
  id: DomainId,
  /** Whether it is registered or transferred now. If not, it waits for its payment. */
  isOrdered: Schema.Boolean,
  registrar: Schema.NullOr(RegistrarName),
});

/** How staff accept an order. What is not named is set up if its time has come. */
export const Acceptance = Schema.Struct({
  services: Schema.Array(ServiceAcceptance),
  domains: Schema.Array(DomainAcceptance),
});
export type Acceptance = typeof Acceptance.Type;

/** Why staff withdraw an order. */
export const WithdrawnStatus = OrderStatus.pick(["cancelled", "fraud"]);
export type WithdrawnStatus = typeof WithdrawnStatus.Type;

/** How staff withdraw an order. */
export const Withdrawal = Schema.Struct({
  as: WithdrawnStatus,
  /** Whether what runs already is deleted. If not, it goes on and is owed for. */
  endsRunning: Schema.Boolean,
});
export type Withdrawal = typeof Withdrawal.Type;

/** How staff withdraw an order and give back what was paid for it. */
export const Reimbursement = Schema.Struct({
  ...Withdrawal.fields,
  /** As credit, or through the payment provider as far as it was paid there. The rest becomes credit. */
  way: Schema.Literals(["credit", "provider"]),
});
export type Reimbursement = typeof Reimbursement.Type;

/** A status of the operator's own, which counts as one of those that wsctl knows. Only staff see it. */
export const OrderLabelInput = Schema.Struct({
  name: Line,
  hue: Schema.NullOr(Hue),
  status: OrderStatus,
  /** Those with smaller numbers come first. */
  position: Schema.Int,
});
export type OrderLabelInput = typeof OrderLabelInput.Type;

export const OrderLabel = Schema.Struct({ id: OrderLabelId, ...OrderLabelInput.fields });
export type OrderLabel = typeof OrderLabel.Type;

/** The customer who has brought an order as an affiliate. */
export const Attribution = Schema.Struct({ customerId: Schema.NullOr(CustomerId) });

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
  services: Schema.Array(
    Schema.Struct({
      ...ServiceName.fields,
      status: ServiceStatus,
      quantity: Schema.Int,
      /** The service that it is an add-on for. */
      parentId: Schema.NullOr(ServiceId),
    }),
  ),
  domains: Schema.Array(
    Schema.Struct({ id: DomainId, name: HostName, kind: DomainKind, years: Schema.Int, status: DomainStatus }),
  ),
  /** The domains that it renews, with the day up to which they are paid then. */
  renewals: Schema.Array(Schema.Struct({ id: DomainId, name: HostName, until: CalendarDate })),
  /** Services that were there before and are paid for one period more. */
  renewedServices: Schema.Array(Schema.Struct({ ...ServiceName.fields, period: Period })),
});
export type OrderView = typeof OrderView.Type;

/** A line in the list of orders that staff see. */
export const StaffOrderEntry = Schema.Struct({
  ...OrderEntry.fields,
  label: Schema.NullOr(OrderLabel),
  customer: CustomerName,
});
export type StaffOrderEntry = typeof StaffOrderEntry.Type;

/** An order as staff see it. */
export const StaffOrderView = Schema.Struct({
  ...OrderView.fields,
  label: Schema.NullOr(OrderLabel),
  customer: CustomerName,
  /** The customer who brought it as an affiliate. */
  affiliate: Schema.NullOr(CustomerName),
  /** The address it was placed from. */
  ip: Schema.String,
  /** What waits to be set up, with what is known of it so far. */
  waiting: Schema.Struct({
    services: Schema.Array(
      Schema.Struct({
        ...ServiceName.fields,
        /** Whether it is set up when the order is accepted. */
        isDue: Schema.Boolean,
        /** The panel of its product. An add-on that changes the account of its service needs none. */
        panel: Schema.NullOr(PanelName),
        serverId: Schema.NullOr(ServerId),
        username: Schema.String,
      }),
    ),
    domains: Schema.Array(
      Schema.Struct({
        id: DomainId,
        name: HostName,
        kind: DomainKind,
        isDue: Schema.Boolean,
        registrar: Schema.NullOr(RegistrarName),
      }),
    ),
  }),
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
  labelId: Schema.optionalKey(OrderLabelId),
});
export type StaffOrderFilter = typeof StaffOrderFilter.Type;
