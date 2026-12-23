/** Orders: how one is placed, what staff do with it, and how customers and staff see them. */
import { Schema, Struct } from "effect";

import { FirstAccount } from "./Accounts.ts";
import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart } from "./Cart.ts";
import { Cycle, Period } from "./Cycle.ts";
import { Discount } from "./Discount.ts";
import { Leading } from "./Hosted.ts";
import { CustomerId, DomainId, OrderId, OrderLabelId, PromotionId, ServerId, ServiceId } from "./Ids.ts";
import { FailureEntry } from "./Logs.ts";
import { GatewayName, PanelName, RegistrarName, Secret } from "./Modules.ts";
import { Money } from "./Money.ts";
import { Network } from "./Network.ts";
import { ordering } from "./Page.ts";
import { Purchases } from "./Purchases.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { DomainState } from "./Store.ts";
import { CountryCode, HostName, Line, Notes, OptionalLine } from "./Text.ts";
import { DomainKind, DomainStatus, Hue, OrderStatus, ServiceStatus } from "./Vocabulary.ts";

export const Placement = Schema.Struct({
  cart: Cart,
  /** For whom the domains are registered, if that is somebody else than whoever has the account. */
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

/** What a customer renews where it stands, without a cart. */
export const RenewalOrder = Schema.Struct({
  ...Struct.pick(Cart.fields, ["renewals", "renewedServices"]),
  total: Placement.fields.total,
});
export type RenewalOrder = typeof RenewalOrder.Type;

/** An order of somebody who has no account yet. The account is made with it, and there is none without the order. */
export const FirstOrder = Schema.Struct({ account: FirstAccount, order: Placement });
export type FirstOrder = typeof FirstOrder.Type;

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

const order = {
  id: OrderId,
  number: Schema.String,
  status: OrderStatus,
  total: Money,
  placedOn: CalendarDate,
  invoice: Schema.NullOr(InvoiceName),
};

/** A line in the list of a customer's orders. */
export const OrderEntry = Schema.Struct({ ...order, about: Purchases });
export type OrderEntry = typeof OrderEntry.Type;

const OrderedService = Schema.Struct({
  ...ServiceName.fields,
  status: ServiceStatus,
  quantity: Schema.Int,
  /** The service that it is an add-on for. */
  parentId: Schema.NullOr(ServiceId),
});

const OrderedDomain = Schema.Struct({
  id: DomainId,
  name: HostName,
  kind: DomainKind,
  years: Schema.Int,
  status: DomainStatus,
});

const RenewedDomain = Schema.Struct({ id: DomainId, name: HostName, until: CalendarDate });

const RenewedService = Schema.Struct({ ...ServiceName.fields, period: Period });

/** An order as its customer sees it, with what came of it. */
export const OrderView = Schema.Struct({
  ...order,
  /** The code that was used. */
  promotion: Schema.NullOr(Schema.String),
  notes: Schema.String,
  services: Schema.Array(OrderedService),
  domains: Schema.Array(OrderedDomain),
  /** The domains that it renews, with the day up to which they are paid then. */
  renewals: Schema.Array(RenewedDomain),
  /** Services that were there before and are paid for one period more. */
  renewedServices: Schema.Array(RenewedService),
});
export type OrderView = typeof OrderView.Type;

/** Who has placed an order: someone of the staff, the owner of the account, or a contact of it. */
export const Placer = Schema.Struct({ as: Schema.Literals(["staff", "owner", "contact"]), name: Schema.String });
export type Placer = typeof Placer.Type;

/** Whether an order is paid, has something left to pay, or never had anything or has nothing any more. */
export const PaymentState = Schema.Literals(["paid", "unpaid", "none"]);
export type PaymentState = typeof PaymentState.Type;

/** A line in the list of orders that staff see. */
export const StaffOrderEntry = Schema.Struct({
  ...order,
  label: Schema.NullOr(OrderLabel),
  customer: CustomerName,
  /** The payment provider that its invoice is paid with, if one is chosen. */
  gateway: Schema.NullOr(GatewayName),
  /** Nobody, if whoever it was is not known any more. */
  placedBy: Schema.NullOr(Placer),
});
export type StaffOrderEntry = typeof StaffOrderEntry.Type;

/**
 * What the invoice of an order says of one thing in it. The totals of all things add up to that of the invoice, and so
 * do the taxes, whether they are added to the prices or contained in them.
 */
export const Billed = Schema.Struct({
  period: Schema.NullOr(Period),
  /** With what is paid once to set it up. */
  price: Money,
  discount: Money,
  tax: Money,
  total: Money,
});
export type Billed = typeof Billed.Type;

/** Nothing, if it is not on the invoice. */
const billing = { billed: Schema.NullOr(Billed) };

/** What staff may want to look at before they accept an order. None of it says that something is wrong. */
export const Signal = Schema.TaggedUnion({
  /** The customer has ordered nothing before. */
  FirstOrder: {},
  /** The account was opened less than a day before the order. */
  NewAccount: {},
  /** The address of the customer is at a provider where anybody opens a mailbox. */
  FreeMailbox: { domain: Schema.String },
  /** Others came from the same address within a day: with orders, and to open an account. */
  SameAddress: {
    orders: Schema.Array(Schema.Struct({ ...OrderName.fields, customer: CustomerName })),
    customers: Schema.Array(CustomerName),
  },
  /** Orders of the customer that were marked as fraud. */
  EarlierFraud: { orders: Schema.Array(OrderName) },
  /** Payments for the invoice of the order that did not go through. */
  FailedPayments: { count: Schema.Int },
  /** The card that paid for it is from another country than the address of the customer. */
  OtherCountry: { card: CountryCode, customer: CountryCode },
});
export type Signal = typeof Signal.Type;

/** What something waits for before it is set up: that the order is accepted, that it is paid, or that staff see to it. */
export const Awaited = Schema.Literals(["acceptance", "payment", "staff"]);
export type Awaited = typeof Awaited.Type;

const ServerInOrder = Schema.Struct({ id: ServerId, name: Schema.String });

/** An order as staff see it. */
export const StaffOrderView = Schema.Struct({
  ...OrderView.fields,
  ...StaffOrderEntry.fields,
  /** The code that was used, with what it takes off. */
  promotion: Schema.NullOr(Schema.Struct({ code: Schema.String, discount: Discount })),
  services: Schema.Array(Schema.Struct({ ...OrderedService.fields, cycle: Cycle, ...billing })),
  domains: Schema.Array(Schema.Struct({ ...OrderedDomain.fields, ...billing })),
  renewals: Schema.Array(Schema.Struct({ ...RenewedDomain.fields, ...billing })),
  renewedServices: Schema.Array(Schema.Struct({ ...RenewedService.fields, ...billing })),
  /** Where mails about it go. */
  email: Schema.NullOr(Schema.String),
  /** The customer who brought it as an affiliate. */
  affiliate: Schema.NullOr(CustomerName),
  /** The address from which the customer placed it. Nothing, if staff did. */
  ip: Schema.NullOr(Schema.String),
  signals: Schema.Array(Signal),
  /** What could not be done for its services and domains, and can be tried again. */
  failures: Schema.Array(FailureEntry),
  /** What waits to be set up, with what is known of it so far. */
  waiting: Schema.Struct({
    services: Schema.Array(
      Schema.Struct({
        ...ServiceName.fields,
        waitsFor: Awaited,
        /** The panel of its product. An add-on that changes the account of its service needs none. */
        panel: Schema.NullOr(PanelName),
        /** The server that staff have chosen for it. */
        server: Schema.NullOr(ServerInOrder),
        /** The server that it goes to if none is chosen, as far as can be said now. Nothing, if none has room. */
        next: Schema.NullOr(ServerInOrder),
        username: Schema.String,
      }),
    ),
    domains: Schema.Array(
      Schema.Struct({
        id: DomainId,
        name: HostName,
        kind: DomainKind,
        waitsFor: Awaited,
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

/** The orders of customers in the order that staff ask for. */
export const OrderSequence = ordering({
  traits: { customer: "text", total: "number", placed: "age" },
  usual: { by: "placed", isDescending: true },
});

export const StaffOrderFilter = Schema.Struct({
  status: OrderFilter.fields.status,
  /** Part of a number, of a customer's name or address, or of a domain in it. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  labelId: Schema.optionalKey(OrderLabelId),
  /** Only those that used this promotion. */
  promotionId: Schema.optionalKey(PromotionId),
  payment: Schema.optionalKey(PaymentState),
  /** Only what customers have placed from there. */
  network: Schema.optionalKey(Network),
  ...OrderSequence.fields,
});
export type StaffOrderFilter = typeof StaffOrderFilter.Type;

/** What the internet says now of a name in an order. */
export const NameInOrder = Schema.Struct({
  name: HostName,
  /** What the registry says. Nothing, if it does not wait to be registered or its extension is not sold. */
  registry: Schema.NullOr(DomainState.pick(["available", "premium", "taken", "unknown"])),
  /** Whether the name leads to one of the servers here. */
  leading: Leading,
});
export type NameInOrder = typeof NameInOrder.Type;
