/** The services of customers: what is asked of them, and how customers and staff see them. */
import { Schema } from "effect";

import { ServiceAction } from "./Activity.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Choices } from "./Choice.ts";
import { Cycle, Recurring } from "./Cycle.ts";
import { Agreed } from "./Discount.ts";
import { CancelRequestId, CustomerId, OrderId, ProductId, ServerId, ServiceAddonId, ServiceId } from "./Ids.ts";
import { GatewayName, MachineAction, PanelName, Secret, Shortcut } from "./Modules.ts";
import { Money } from "./Money.ts";
import { NewPassword } from "./Password.ts";
import { expects } from "./Problem.ts";
import { CustomerName, InvoiceName, OrderName, ProductName, ServiceName } from "./Reference.ts";
import { Suspension } from "./Suspension.ts";
import { HostName, Notes, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { CancelKind, OptionKind, ServiceStatus } from "./Vocabulary.ts";

/** Asks for the end of a service. */
export const Cancellation = Schema.Struct({ kind: CancelKind, reason: Notes });
export type Cancellation = typeof Cancellation.Type;

/** How something is billed. Only what recurs has a day on which it is due. */
export const Billing = Schema.TaggedUnion({
  Once: { cycle: Schema.Literals(["free", "onetime"]) },
  /** The amount is the one before the discount of the customer's group. */
  Recurring: { cycle: Recurring, amount: Agreed, nextDue: CalendarDate },
});
export type Billing = typeof Billing.Type;

/** What staff change in the records of a service. */
export const ServiceEdit = Schema.Struct({
  productId: ProductId,
  serverId: Schema.NullOr(ServerId),
  status: ServiceStatus,
  domain: Schema.NullOr(HostName),
  username: OptionalLine,
  /** Left out if it shall stay. */
  password: Schema.optionalKey(Secret),
  ip: OptionalLine,
  /** Left out if it shall stay. */
  billing: Schema.optionalKey(Billing),
  overdueExempt: Schema.Boolean,
  /** How its renewals are paid, which decides who is charged. Without a way, as the customer likes. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
});
export type ServiceEdit = typeof ServiceEdit.Type;

/** What staff have done with the account of a service at its panel. */
export const PanelWork = Schema.TaggedUnion({
  Create: {},
  /** The customer reads the note. */
  Suspend: { note: OptionalLine },
  Unsuspend: {},
  /** Deletes the account with everything in it. */
  Terminate: {},
  /** Gives it the limits of its product and options. */
  Change: {},
});
export type PanelWork = typeof PanelWork.Type;

/** A mailbox that a customer makes for the domain of a service, at its panel. */
export const NewMailbox = Schema.Struct({
  /** What stands before the @. */
  name: Schema.String.check(
    Schema.isPattern(/^[a-z0-9!#$%&'+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'+/=?^_`{|}~-]+)*$/, expects("mailbox_name")),
    Schema.isMaxLength(64),
  ),
  password: NewPassword,
  /** In megabytes. Without a number, the panel gives what it usually does. */
  quotaMegabytes: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 }))),
});
export type NewMailbox = typeof NewMailbox.Type;

/** Where a sign-in to the panel of a service leads: a part of it, or else its first page. */
export const SignInTo = Schema.Struct({ to: Schema.optionalKey(Shortcut) });
export type SignInTo = typeof SignInTo.Type;

/** What can be done at the panel of a service, by whoever asks. */
export const PanelAbilities = Schema.Struct({
  login: Schema.Boolean,
  /** Whether mailboxes for its domain can be made without the panel. */
  mailboxes: Schema.Boolean,
  /** The parts of the panel that it can sign in to directly. */
  shortcuts: Schema.Array(Shortcut),
  usage: Schema.Boolean,
  password: Schema.Boolean,
  /** What its module can do to a machine, and the reader may. */
  actions: Schema.Array(MachineAction),
});
export type PanelAbilities = typeof PanelAbilities.Type;

const Megabytes = Schema.Finite;

/** What a service uses of its server. */
export const Usage = Schema.Struct({
  diskMegabytes: Megabytes,
  /** Nothing if there is no limit. */
  diskLimit: Schema.NullOr(Megabytes),
  /** Nothing if the panel does not tell. */
  trafficMegabytes: Schema.NullOr(Megabytes),
  trafficLimit: Schema.NullOr(Megabytes),
});
export type Usage = typeof Usage.Type;

/** What a service used on a day. Traffic is what the panel counts for its current period, usually the month. */
export const UsageDay = Schema.Struct({ day: CalendarDate, ...Usage.fields });
export type UsageDay = typeof UsageDay.Type;

/** A line in the list of a customer's services. */
export const ServiceEntry = Schema.Struct({
  ...ServiceName.fields,
  status: ServiceStatus,
  cycle: Cycle,
  /** What each period costs. */
  recurring: Money,
  /** The first day that is not paid for. */
  nextDue: Schema.NullOr(CalendarDate),
});
export type ServiceEntry = typeof ServiceEntry.Type;

/** What was chosen for an option of the product. */
export const ChosenOption = Schema.Struct({
  name: TranslatedLine,
  kind: OptionKind,
  value: TranslatedLine,
  quantity: Schema.Int,
});

export const ServiceAddonView = Schema.Struct({
  id: ServiceAddonId,
  name: TranslatedLine,
  status: ServiceStatus,
  cycle: Cycle,
  recurring: Money,
  nextDue: Schema.NullOr(CalendarDate),
});

/** A service as its customer sees it. */
export const ServiceView = Schema.Struct({
  ...ServiceEntry.fields,
  productId: ProductId,
  order: Schema.NullOr(OrderName),
  registeredOn: CalendarDate,
  username: Schema.String,
  ip: Schema.String,
  server: Schema.NullOr(Schema.Struct({ hostname: HostName, nameservers: Schema.Array(HostName) })),
  suspension: Schema.NullOr(Suspension),
  choices: Choices,
  options: Schema.Array(ChosenOption),
  addons: Schema.Array(ServiceAddonView),
  /** How the customer wants it to end, if that was asked for. */
  cancellation: Schema.NullOr(CancelKind),
});
export type ServiceView = typeof ServiceView.Type;

/** A line in the list of services that staff see. */
export const StaffServiceEntry = Schema.Struct({
  ...ServiceEntry.fields,
  customer: CustomerName,
  username: Schema.String,
});
export type StaffServiceEntry = typeof StaffServiceEntry.Type;

/** A service as staff see it. */
export const StaffServiceView = Schema.Struct({
  ...ServiceView.fields,
  customer: CustomerName,
  serverId: Schema.NullOr(ServerId),
  /** What the first period cost. */
  first: Money,
  /** What each period costs before the discount of the customer's group. */
  agreed: Agreed,
  /** The code of the promotion that lowers what each period costs. */
  promotion: Schema.NullOr(Schema.String),
  terminatedOn: Schema.NullOr(CalendarDate),
  hasPassword: Schema.Boolean,
  overdueExempt: Schema.Boolean,
  gateway: Schema.NullOr(GatewayName),
  notes: Schema.String,
  /** The day of the month on which it is due. */
  anchorDay: Schema.Int,
  /** The day that it will be due on once an invoice for the days until then is paid. */
  move: Schema.NullOr(Schema.Struct({ day: CalendarDate, invoice: InvoiceName })),
  /** The panel that its product is for. Staff do the work themselves if there is none. */
  panel: Schema.NullOr(PanelName),
  /** What can be done as it is now, at its panel or without one. */
  actions: Schema.Array(ServiceAction),
});
export type StaffServiceView = typeof StaffServiceView.Type;

/** What staff choose from when they edit a service. */
export const ServicePlaces = Schema.Struct({
  products: Schema.Array(Schema.Struct({ ...ProductName.fields, module: Schema.NullOr(PanelName) })),
  servers: Schema.Array(Schema.Struct({ id: ServerId, name: Schema.String, module: PanelName })),
});
export type ServicePlaces = typeof ServicePlaces.Type;

export const ServiceFilter = Schema.Struct({
  /** Part of a domain or of the name of an account at a panel. */
  search: Schema.optionalKey(OptionalLine),
  status: Schema.optionalKey(ServiceStatus),
  before: Schema.optionalKey(ServiceId),
});
export type ServiceFilter = typeof ServiceFilter.Type;

export const StaffServiceFilter = Schema.Struct({
  ...ServiceFilter.fields,
  customerId: Schema.optionalKey(CustomerId),
  orderId: Schema.optionalKey(OrderId),
  productId: Schema.optionalKey(ProductId),
  serverId: Schema.optionalKey(ServerId),
});
export type StaffServiceFilter = typeof StaffServiceFilter.Type;

/** A cancellation that waits: for its day, or for the panel. */
export const CancelRequestEntry = Schema.Struct({
  id: CancelRequestId,
  service: ServiceName,
  customer: CustomerName,
  kind: CancelKind,
  reason: Schema.String,
  nextDue: Schema.NullOr(CalendarDate),
  createdAt: Schema.DateTimeUtc,
});
export type CancelRequestEntry = typeof CancelRequestEntry.Type;

export const CancelRequestFilter = Schema.Struct({ before: Schema.optionalKey(CancelRequestId) });
export type CancelRequestFilter = typeof CancelRequestFilter.Type;
