/** Orders: how one is placed, what staff do with it, and how customers and staff see them. */
import { Schema, Struct } from "effect";

import { FirstAccount } from "./Accounts.ts";
import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart, isOrderable } from "./Cart.ts";
import { Cycle, Period } from "./Cycle.ts";
import { Discount } from "./Discount.ts";
import { Doer } from "./History.ts";
import { Leading } from "./Hosted.ts";
import { CustomerId, DomainId, OrderId, OrderLabelId, PromotionId, ServerId, ServiceId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { FailureEntry } from "./Logs.ts";
import { GatewayName, PanelName, RegistrarName, Secret } from "./Modules.ts";
import { Money } from "./Money.ts";
import { Network } from "./Network.ts";
import { ordering } from "./Page.ts";
import { LinkDays, LinkNote, OtherPayer } from "./PaymentLinks.ts";
import { PaidBy } from "./Payments.ts";
import { Purchase, Purchases } from "./Purchases.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { AccountChoices } from "./Services.ts";
import { some } from "./Several.ts";
import { SiteLead } from "./SiteLeads.ts";
import { DomainState } from "./Store.ts";
import { CountryCode, Email, HostName, Line, Notes, OptionalCode, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import {
  DomainKind,
  DomainStatus,
  type InvoiceStatus,
  OrderStatus,
  OwnOrderStatus,
  RefusalReason,
  ServiceStatus,
} from "./Vocabulary.ts";

export const Placement = Schema.Struct({
  cart: Cart,
  /** For whom the domains are registered, if that is somebody else than whoever has the account. */
  registrant: Schema.NullOr(Registrant),
  /** How the customer wants to pay. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
  /** The website of the customer to which the new domains go on once they are there. Their registrar answers for them then. */
  leadsTo: Schema.optionalKey(SiteLead),
  /** Whether the new domains are renewed by themselves. They are, unless this says otherwise. */
  autoRenew: Schema.optionalKey(Schema.Boolean),
  /** The number of the customer's own order, which the invoice then names. */
  purchaseOrder: Schema.optionalKey(OptionalCode),
  /** The code of the affiliate who brought the customer. */
  referrer: Schema.NullOr(Line),
  /** What the customer was told that it costs. Nothing is ordered if that is not true any more. */
  total: Schema.optionalKey(Amount),
  /** Who is to pay it, if that is somebody else. What it costs stays as it is until the last day of their link. */
  payer: Schema.optionalKey(OtherPayer),
});
export type Placement = typeof Placement.Type;

/**
 * What a customer would order, for somebody who decides about it first. It costs then what it costs today, until the last
 * day of the quote.
 */
export const OrderToQuote = Schema.Struct({
  ...Struct.pick(Placement.fields, ["notes", "referrer", "registrant", "total"]),
  cart: Schema.Struct(Struct.pick(Cart.fields, ["domains", "products", "promotion"])).check(...isOrderable),
  /** Who gets the quote in a mail. Without anybody it is the owner of the account. */
  recipient: Schema.NullOr(Email),
  /** What the customer has to say to them. It stands in the mail and on the quote. */
  note: LinkNote,
  /** For how many days it can be accepted. */
  days: LinkDays,
  /** The language of the mail. */
  language: Language,
});
export type OrderToQuote = typeof OrderToQuote.Type;

/** What a customer renews where it stands, without a cart. */
export const RenewalOrder = Schema.Struct({
  ...Struct.pick(Cart.fields, ["renewals", "renewedServices"]),
  total: Placement.fields.total,
});
export type RenewalOrder = typeof RenewalOrder.Type;

/**
 * An order of somebody who has no account yet. The account is made with it, and there is none without the order. As
 * nobody knows them, wsctl writes to nobody else for them: they get a link for whoever is to pay once they have ordered.
 */
export const FirstOrder = Schema.Struct({
  account: FirstAccount,
  order: Schema.Struct(Struct.omit(Placement.fields, ["autoRenew", "leadsTo", "payer"])),
});
export type FirstOrder = typeof FirstOrder.Type;

/** What came of placing an order. The invoice of one that costs nothing is already paid. */
export const Placed = Schema.Struct({ ...OrderName.fields, invoice: InvoiceName });
export type Placed = typeof Placed.Type;

/** What something waits for before it is set up: that the order is accepted, that it is paid, or that staff see to it. */
export const Awaited = Schema.Literals(["acceptance", "payment", "staff"]);
export type Awaited = typeof Awaited.Type;

/** What happens to a service of an order that is accepted. */
const ServiceAcceptance = Schema.Struct({
  id: ServiceId,
  /** What it is set up after. What waits for its payment is set up at once if that has come. */
  waitsFor: Awaited,
  /** Whether the customer gets a mail once it is set up. */
  isWelcomed: Schema.Boolean,
  /** The server of its product's panel that it will be at. Without one, wsctl chooses. */
  serverId: Schema.NullOr(ServerId),
  /** The package at the panel. Without one, it is that of the product. */
  packageName: Schema.NullOr(Line),
  /** The language of the account at the panel. Without one, it is that of the customer. */
  language: Schema.NullOr(Language),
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

/** What an order has become that was refused, or that its customer took back. */
export const WithdrawnStatus = OrderStatus.pick(["cancelled", "fraud"]);
export type WithdrawnStatus = typeof WithdrawnStatus.Type;

/** How staff refuse an order, whether it still waits for them or was accepted already. */
export const Refusal = Schema.Struct({
  reason: RefusalReason,
  /**
   * What becomes of what was paid for what goes with the order: it is kept, becomes credit, or goes back through the
   * payment provider as far as it was paid there. What cannot go back becomes credit.
   */
  money: Schema.Literals(["provider", "credit", "keep"]),
  /** What the customer reads in the mail, in the words of staff. */
  message: Notes,
  /** Whether the customer gets a mail about it. A credit note goes out in any case. */
  isMailed: Schema.Boolean,
  /** Whether what runs already is deleted. If not, it goes on and is owed for. */
  endsRunning: Schema.Boolean,
});
export type Refusal = typeof Refusal.Type;

const orderLabel = {
  name: Line,
  /** It is for orders with this status alone. */
  status: OrderStatus,
};

/** What the operator calls some of the orders that have a status. Only staff see it. */
export const OrderLabel = Schema.Struct({ id: OrderLabelId, ...orderLabel });
export type OrderLabel = typeof OrderLabel.Type;

export const OrderLabelView = Schema.Struct({
  ...OrderLabel.fields,
  /** How many orders have it. */
  orders: Schema.Int,
});
export type OrderLabelView = typeof OrderLabelView.Type;

/** One of the labels as it shall be. A new one has no ID yet. */
export const OrderLabelDraft = Schema.Struct({ id: Schema.NullOr(OrderLabelId), ...orderLabel });
export type OrderLabelDraft = typeof OrderLabelDraft.Type;

/** What there shall be of labels. One that is named nowhere, as somebody has just added it, stays and comes last. */
export const OrderLabelsInput = Schema.Struct({
  /** In the order in which they are offered. */
  labels: Schema.Array(OrderLabelDraft),
  /** Those that are deleted. Orders that had one keep their status. */
  removed: Schema.Array(OrderLabelId),
});
export type OrderLabelsInput = typeof OrderLabelsInput.Type;

/** The label that an order gets, or none. */
export const Labelling = Schema.Struct({ labelId: Schema.NullOr(OrderLabelId) });
export type Labelling = typeof Labelling.Type;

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

/** What a service is or becomes: so many of a product, paid for in a cycle. */
export const PlanInOrder = Schema.Struct({ product: TranslatedLine, quantity: Schema.Int, cycle: Cycle });
export type PlanInOrder = typeof PlanInOrder.Type;

/** What something in an order is, without what it is for. */
export const OrderContent = Schema.TaggedUnion({
  /** A new service or add-on. */
  Service: { product: TranslatedLine, quantity: Schema.Int },
  /** A domain that is registered or comes from another registrar. */
  Domain: { kind: DomainKind, years: Schema.Int },
  /** A running service gets another plan, or other options of the same one. */
  Change: { from: PlanInOrder, to: PlanInOrder },
  /** One period more of a service that was there before. */
  ServiceRenewal: { product: TranslatedLine },
  DomainRenewal: {},
});
export type OrderContent = typeof OrderContent.Type;

const contained = {
  /** The first of what is different in it, and how much that is. */
  contents: Schema.Struct({ first: Schema.Array(OrderContent), count: Schema.Int }),
  /** The services and domains that it is for. */
  about: Purchases,
};

/** A line in the list of a customer's orders. */
export const OrderEntry = Schema.Struct({
  ...order,
  status: OwnOrderStatus,
  ...contained,
});
export type OrderEntry = typeof OrderEntry.Type;

/** The parts of the list: what still waits for something, what was done, and what came to nothing. */
export const OrderPart = Schema.Literals(["open", "done", "withdrawn"]);
export type OrderPart = typeof OrderPart.Type;

/** The orders that a part of the list has. */
export const statusesIn = {
  open: ["pending"],
  done: ["active"],
  withdrawn: ["cancelled", "fraud"],
} as const satisfies Record<OrderPart, ReadonlyArray<OrderStatus>>;

/** How many orders there are in each part of the list, and what they can be for. */
export const OrderSummary = Schema.Struct({
  all: Schema.Int,
  parts: Schema.Struct({ open: Schema.Int, done: Schema.Int, withdrawn: Schema.Int }),
  products: Schema.Array(Purchase),
});
export type OrderSummary = typeof OrderSummary.Type;

/** The columns of the list as a file. */
export const OrderColumn = Schema.Literals([
  "order",
  "contents",
  "product",
  "orderedOn",
  "status",
  "invoice",
  "amount",
]);
export type OrderColumn = typeof OrderColumn.Type;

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

const OrderedService = Schema.Struct({
  ...ServiceName.fields,
  status: ServiceStatus,
  quantity: Schema.Int,
  cycle: Cycle,
  /** The service that it is an add-on for. */
  parentId: Schema.NullOr(ServiceId),
  ...billing,
});

const OrderedDomain = Schema.Struct({
  id: DomainId,
  name: HostName,
  kind: DomainKind,
  years: Schema.Int,
  status: DomainStatus,
  /** Whether its transfer waits for somebody to say the code of it. */
  lacksCode: Schema.Boolean,
  ...billing,
});

const RenewedDomain = Schema.Struct({ id: DomainId, name: HostName, until: CalendarDate, ...billing });

const RenewedService = Schema.Struct({ ...ServiceName.fields, period: Period, ...billing });

/** What becomes of a running service. It has that as soon as the order is paid. */
const ChangedService = Schema.Struct({
  service: ServiceName,
  from: PlanInOrder,
  to: PlanInOrder,
  isMade: Schema.Boolean,
  ...billing,
});

/** An order as its customer sees it, with what came of it. */
export const OrderView = Schema.Struct({
  ...order,
  status: OwnOrderStatus,
  placedAt: Schema.DateTimeUtc,
  /** Nobody, if whoever it was is not known any more. */
  placedBy: Schema.NullOr(Doer),
  /** The code that was used. */
  promotion: Schema.NullOr(Schema.String),
  notes: Schema.String,
  /** Whether the customer can still cancel it: nothing of it is paid, set up or on its way. */
  isCancellable: Schema.Boolean,
  /** The day on which it is cancelled by itself if it is not paid until then. */
  givenUpOn: Schema.NullOr(CalendarDate),
  /** When something in it is paid again, and how much with the taxes of today. Nothing before it is accepted. */
  next: Schema.NullOr(Schema.Struct({ on: CalendarDate, total: Money })),
  services: Schema.Array(OrderedService),
  domains: Schema.Array(OrderedDomain),
  /** The domains that it renews, with the day up to which they are paid then. */
  renewals: Schema.Array(RenewedDomain),
  /** Services that were there before and are paid for one period more. */
  renewedServices: Schema.Array(RenewedService),
  /** The change of a service that was there before, if the order is for one. */
  change: Schema.NullOr(ChangedService),
});
export type OrderView = typeof OrderView.Type;

/** What a customer has to say about an order that is not dealt with yet. */
export const OrderNotes = Schema.Struct({ notes: Notes });
export type OrderNotes = typeof OrderNotes.Type;

/** Who has placed an order: someone of the staff, the owner of the account, or a contact of it. */
export const Placer = Schema.Struct({ as: Schema.Literals(["staff", "owner", "contact"]), name: Schema.String });
export type Placer = typeof Placer.Type;

/** Whether an order is paid, has something left to pay, or never had anything or has nothing any more. */
export const PaymentState = Schema.Literals(["paid", "unpaid", "none"]);
export type PaymentState = typeof PaymentState.Type;

/** What the status of its invoice says of an order. */
export const paymentIn = {
  draft: "unpaid",
  unpaid: "unpaid",
  paid: "paid",
  cancelled: "none",
  refunded: "none",
} as const satisfies Record<InvoiceStatus, PaymentState>;

export const paymentOf = ({ invoice }: { readonly invoice: { readonly status: InvoiceStatus } | null }): PaymentState =>
  invoice === null ? "none" : paymentIn[invoice.status];

/** Where an order is, as staff look for it: its status, or what is missing although it was accepted. */
export const OrderState = Schema.Literals([
  "pending",
  /** It was accepted, and a panel or a registrar could not do what it was asked for. */
  "failed",
  /** It was accepted, and its invoice is not paid. */
  "unpaid",
  ...OrderStatus.pick(["active", "cancelled", "fraud"]).literals,
]);
export type OrderState = typeof OrderState.Type;

const forStaff = {
  ...order,
  /** The moment, which may be on another day for whoever reads it than for the company. */
  placedAt: Schema.DateTimeUtc,
  label: Schema.NullOr(OrderLabel),
  customer: CustomerName,
  /** The payment provider that its invoice is paid with, if one is chosen. */
  gateway: Schema.NullOr(GatewayName),
  /** Nobody, if whoever it was is not known any more. */
  placedBy: Schema.NullOr(Placer),
};

/** A line in the list of orders that staff see. */
export const StaffOrderEntry = Schema.Struct({ ...forStaff, state: OrderState, ...contained });
export type StaffOrderEntry = typeof StaffOrderEntry.Type;

/** What there is to know of an order and its customer before staff accept it. Nothing of it says that something is wrong. */
export const OrderChecks = Schema.Struct({
  /** Where the customer is, and where the card is from that paid. Nothing, if nobody has told. */
  country: Schema.Struct({ customer: Schema.NullOr(CountryCode), card: Schema.NullOr(CountryCode) }),
  /** Where the customer gets mails. */
  email: Schema.NullOr(
    Schema.Struct({
      address: Email,
      /** Whether somebody has opened a mail there. */
      isConfirmed: Schema.Boolean,
      /** The provider, if anybody opens a mailbox there for nothing. */
      freeAt: Schema.NullOr(Schema.String),
    }),
  ),
  /** When the account was opened, and whether that was less than a day before the order. */
  account: Schema.Struct({ openedAt: Schema.DateTimeUtc, isNew: Schema.Boolean }),
  /** The orders that the customer has placed before, and how many of them were paid back. */
  earlier: Schema.Struct({ count: Schema.Int, refunded: Schema.Int }),
  /** How many payments for the invoice of the order did not go through. */
  failedPayments: Schema.Int,
  /**
   * Others who came from the same address within a day: with orders, and to open an account. Nothing, if it is not known
   * from where the order came.
   */
  sameAddress: Schema.NullOr(
    Schema.Struct({
      orders: Schema.Array(Schema.Struct({ ...OrderName.fields, customer: CustomerName })),
      customers: Schema.Array(CustomerName),
    }),
  ),
  /** Orders of the customer that were marked as fraud. */
  frauds: Schema.Array(OrderName),
  /** The invoices that the customer owes, without that of the order, for whoever may see billing. */
  owed: Schema.optionalKey(Schema.Array(Schema.Struct({ invoice: InvoiceName, balance: Money, dueOn: CalendarDate }))),
});
export type OrderChecks = typeof OrderChecks.Type;

const ServerInOrder = Schema.Struct({ id: ServerId, name: Schema.String });

/** What each further period costs its customer. Nothing, if there is none. */
const renewing = { recurring: Schema.NullOr(Money) };

/** An order as staff see it. */
export const StaffOrderView = Schema.Struct({
  ...Struct.omit(OrderView.fields, ["isCancellable", "givenUpOn", "next", "status", "services", "domains"]),
  ...forStaff,
  /** Its status, or what is missing although it was accepted. */
  state: OrderState,
  /** Nothing, as long as it waits for that. */
  acceptedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** The day until which its invoice has to be paid. Nothing, if nothing has to be paid. */
  dueOn: Schema.NullOr(CalendarDate),
  /** The next day on which something in it is to be paid for again. */
  renewsOn: Schema.NullOr(CalendarDate),
  services: Schema.Array(
    Schema.Struct({
      ...OrderedService.fields,
      /** Where it is, or where the service is that it is an add-on for. */
      server: Schema.NullOr(ServerInOrder),
      ...renewing,
    }),
  ),
  domains: Schema.Array(
    Schema.Struct({ ...OrderedDomain.fields, registrar: Schema.NullOr(RegistrarName), ...renewing }),
  ),
  /** The code that was used, with what it takes off. */
  promotion: Schema.NullOr(Schema.Struct({ code: Schema.String, discount: Discount })),
  /** Where mails about it go. */
  email: Schema.NullOr(Schema.String),
  /** The language of its customer. */
  language: Language,
  /** The customer who brought it as an affiliate. */
  affiliate: Schema.NullOr(CustomerName),
  /** The address from which the customer placed it. Nothing, if staff did. */
  ip: Schema.NullOr(Schema.String),
  checks: OrderChecks,
  /** What was paid for it, unless its invoice is not paid or was for nothing. */
  payment: Schema.NullOr(
    Schema.Struct({
      amount: Money,
      paidOn: CalendarDate,
      /** What came last. Nothing, if credit paid for all of it. */
      paidBy: Schema.NullOr(PaidBy),
      /** How much of it can go back through the payment provider. */
      returnable: Money,
    }),
  ),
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
        /** What was chosen of its account at the panel. Nothing without one. */
        account: Schema.NullOr(AccountChoices),
        /** Whether the customer gets a mail once it is set up. */
        isWelcomed: Schema.Boolean,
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

const narrowing = {
  part: Schema.optionalKey(OrderPart),
  /** Part of a number, of a domain, or of the name of a product. */
  search: Schema.optionalKey(OptionalLine),
  /** Only what is for this service or this domain. */
  about: Schema.optionalKey(Schema.Union([ServiceId, DomainId])),
  /** The first and the last day on which it was placed. */
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
};

/** What the file has of the list. */
export const OrderSelection = Schema.Struct(narrowing);
export type OrderSelection = typeof OrderSelection.Type;

export const OrderFilter = Schema.Struct({ ...narrowing, before: Schema.optionalKey(OrderId) });
export type OrderFilter = typeof OrderFilter.Type;

/** The orders of customers in the order that staff ask for. */
export const OrderSequence = ordering({
  traits: { customer: "text", total: "number", placed: "age" },
  usual: { by: "placed", isDescending: true },
});

/** Which orders are counted. */
export const OrderCountsFilter = Schema.Struct({
  /** Part of a number, of a customer's name or address, or of a domain in it. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  labelId: Schema.optionalKey(OrderLabelId),
  /** Only those that used this promotion. */
  promotionId: Schema.optionalKey(PromotionId),
  payment: Schema.optionalKey(PaymentState),
  /** Only what customers have placed from there. */
  network: Schema.optionalKey(Network),
  /** The first and the last day on which it was placed. */
  placedFrom: Schema.optionalKey(CalendarDate),
  placedUntil: Schema.optionalKey(CalendarDate),
});
export type OrderCountsFilter = typeof OrderCountsFilter.Type;

export const StaffOrderFilter = Schema.Struct({
  status: Schema.optionalKey(OrderState),
  ...OrderCountsFilter.fields,
  ...OrderSequence.fields,
});
export type StaffOrderFilter = typeof StaffOrderFilter.Type;

/** How many orders match in each part of the list, whichever of them is shown. */
export const OrderCounts = Schema.Struct({
  all: Schema.Int,
  pending: Schema.Int,
  failed: Schema.Int,
  unpaid: Schema.Int,
  active: Schema.Int,
  cancelled: Schema.Int,
  fraud: Schema.Int,
});
export type OrderCounts = typeof OrderCounts.Type;

/** Which orders a file is about: those that staff have chosen, or all that match. */
export const OrdersInFile = Schema.Struct({
  ...Struct.omit(StaffOrderFilter.fields, ["before", "order"]),
  orders: Schema.optionalKey(some(OrderId)),
});
export type OrdersInFile = typeof OrdersInFile.Type;

/** What the internet says now of a name in an order. */
export const NameInOrder = Schema.Struct({
  name: HostName,
  /** What the registry says. Nothing, if it does not wait to be registered or its extension is not sold. */
  registry: Schema.NullOr(DomainState.pick(["available", "premium", "taken", "unknown"])),
  /** Whether the name leads to one of the servers here. */
  leading: Leading,
});
export type NameInOrder = typeof NameInOrder.Type;
