/** The services of customers: what is asked of them, and how customers and staff see them. */
import { Schema, Struct } from "effect";

import { ServiceAction } from "./Activity.ts";
import { Price } from "./Amount.ts";
import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { Quantity } from "./Cart.ts";
import { Choices } from "./Choice.ts";
import { FilledField } from "./CustomFields.ts";
import { Cycle, Recurring } from "./Cycle.ts";
import { Agreed } from "./Discount.ts";
import { DomainEntry } from "./Domains.ts";
import { CertificateState, HostedLook } from "./Hosted.ts";
import { CustomerId, DomainId, ModuleLogId, OrderId, ProductId, ServerId, ServiceId } from "./Ids.ts";
import { InvoiceEntry } from "./Invoices.ts";
import { Language } from "./Language.ts";
import { ServiceUse } from "./Metering.ts";
import { GatewayName, MachineAction, PanelName, Secret, Shortcut } from "./Modules.ts";
import { Money } from "./Money.ts";
import { NewPassword } from "./Password.ts";
import { PlannedPrice } from "./Prices.ts";
import { fitting } from "./Problem.ts";
import { CustomerName, InvoiceName, OrderName, ProductName, ServiceName } from "./Reference.ts";
import { OutlookEntry } from "./Renewals.ts";
import { some } from "./Several.ts";
import { NamedKey } from "./SshKey.ts";
import { Suspension } from "./Suspension.ts";
import { HostName, Line, Notes, OptionalLine } from "./Text.ts";
import { MaybeLine, TranslatedLine } from "./Translated.ts";
import { Trouble } from "./Trouble.ts";
import { CancelKind, EndCause, OptionKind, Quantities, ServiceStatus } from "./Vocabulary.ts";

/** Something that a customer has and that is none of the products, in the words of the staff. */
export const CustomItem = Schema.Struct({ name: TranslatedLine, taxable: Schema.Boolean });
export type CustomItem = typeof CustomItem.Type;

/** What a service is. */
export const Item = Schema.TaggedUnion({ Product: { productId: ProductId }, Custom: { custom: CustomItem } });
export type Item = typeof Item.Type;

/** Asks for the end of a service. */
export const Cancellation = Schema.Struct({
  kind: CancelKind,
  reason: Notes,
  /** Whether the domain of the service shall not be renewed any more either. */
  stopDomain: Schema.Boolean,
});
export type Cancellation = typeof Cancellation.Type;

/** How staff have a service end. */
export const ServiceEnding = Schema.Struct({
  /** The first day on which it is not there any more. Today means at once. */
  endsOn: CalendarDate,
  cause: EndCause,
  /** What the customer reads about it. */
  reason: Notes,
  /** Whether what is paid for the time after that day becomes credit then. */
  isRefunded: Schema.Boolean,
  /** Whether its domain shall not be renewed any more either. */
  stopDomain: Schema.Boolean,
  /** Whether the customer gets mails about the end. */
  isMailed: Schema.Boolean,
});
export type ServiceEnding = typeof ServiceEnding.Type;

/** A day on which a service could end, and what is paid for the time after it, with taxes. */
export const EndingQuote = Schema.Struct({ endsOn: CalendarDate, refund: Money });
export type EndingQuote = typeof EndingQuote.Type;

/** The days on which a service could end. */
export const EndingQuotes = Schema.Struct({
  /** When the time that is paid for is over. Nothing if that is so already, or if it is paid for only once. */
  due: Schema.NullOr(EndingQuote),
  today: EndingQuote,
  /** The day that was asked about, unless it is over. */
  chosen: Schema.NullOr(EndingQuote),
});
export type EndingQuotes = typeof EndingQuotes.Type;

/** How something is billed. Only what recurs has a day on which it is due. */
export const Billing = Schema.TaggedUnion({
  Once: { cycle: Schema.Literals(["free", "onetime"]) },
  /** The amount is the one before the discount of the customer's group. */
  Recurring: {
    cycle: Recurring,
    amount: Agreed,
    nextDue: CalendarDate,
    /** No period is billed that begins on this day or later. */
    completesOn: Schema.NullOr(CalendarDate),
  },
});
export type Billing = typeof Billing.Type;

/** What staff change in the records of a service. */
export const ServiceEdit = Schema.Struct({
  item: Item,
  quantity: Quantity,
  serverId: Schema.NullOr(ServerId),
  status: ServiceStatus,
  domain: Schema.NullOr(HostName),
  username: OptionalLine,
  /** Left out if it shall stay. */
  password: Schema.optionalKey(Secret),
  ip: OptionalLine,
  /** Left out if it shall stay. */
  billing: Schema.optionalKey(Billing),
  /** What the first period cost. It changes no invoice. */
  firstAmount: Price,
  /** The day on which it ends by itself, whatever was paid. Nothing is billed from then on. */
  endsOn: Schema.NullOr(CalendarDate),
  overdueExempt: Schema.Boolean,
  /** The last day on which it is not suspended for not paying. */
  spareUntil: Schema.NullOr(CalendarDate),
  /** The number of a subscription at a payment provider, by which staff find it there. */
  subscription: OptionalLine,
  /** How its renewals are paid, which decides who is charged. Without a way, as the customer likes. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
});
export type ServiceEdit = typeof ServiceEdit.Type;

/** What is done about a service that nobody pays. */
export const Leniency = Schema.Struct({
  ...Struct.pick(ServiceEdit.fields, ["overdueExempt", "spareUntil"]),
  /** Whether its customer is reminded of what is unpaid as at any other time until the day up to which it is spared. */
  remindsWhileSpared: Schema.Boolean,
});
export type Leniency = typeof Leniency.Type;

/** Which account at which server a record stands for. */
type Placed = Pick<ServiceEdit, "serverId" | "username">;

/**
 * Whether a record stands for another account at a server than before, or has another password for it. That decides whom
 * the panel lets in as whom, so it needs what it needs to see the password.
 */
export const isRelinked = (before: Placed, { password, serverId, username }: Pick<ServiceEdit, "password"> & Placed) =>
  password !== undefined || username !== before.username || (username !== "" && serverId !== before.serverId);

/** A time that is invoiced has an end after its beginning. */
export const isBilledInOrder = fitting<{
  readonly billing: Billing;
  readonly isInvoiced: boolean;
  readonly registeredOn: CalendarDate;
}>(
  "registeredOn",
  "end_after_start",
  ({ billing, isInvoiced, registeredOn }) =>
    !isInvoiced || billing._tag === "Once" || isBefore(registeredOn, billing.nextDue),
);

/**
 * Enters a service that the customer has already, such as one from another
 * system. Nothing is done at its panel.
 */
export const NewService = Schema.Struct({
  ...ServiceEdit.fields,
  /** It is completed by itself if it is paid for up to the day on which that ends. */
  status: ServiceStatus.pick(["pending", "active", "suspended", "terminated", "cancelled"]),
  billing: Billing,
  /** The service that it is an add-on for, whose domain it has then. */
  parentId: Schema.NullOr(ServiceId),
  choices: Choices,
  registeredOn: CalendarDate,
  /** Whether the first amount is invoiced now. If not, it counts as paid. */
  isInvoiced: Schema.Boolean,
}).check(isBilledInOrder);
export type NewService = typeof NewService.Type;

/** How staff suspend a service. */
export const StaffSuspension = Schema.Struct({
  /** The customer reads it. */
  note: OptionalLine,
  /** Only staff read it. */
  remark: Notes,
  /** The day on which it runs again by itself. Without one, staff let it run again. */
  resumesOn: Schema.NullOr(CalendarDate),
  /**
   * Whether it is billed meanwhile. If not, its time stands still: nothing is invoiced, what is unpaid for its time is
   * taken off the invoices, and once it runs again, all its days have moved on by as long as it was suspended.
   */
  isBilled: Schema.Boolean,
  /** Whether the customer gets a mail about it. */
  isMailed: Schema.Boolean,
});
export type StaffSuspension = typeof StaffSuspension.Type;

/** How staff give the account of a service another password. */
export const PasswordChange = Schema.Struct({
  /** Without one, a new password is made, by the panel where that does it itself. */
  password: Schema.NullOr(NewPassword),
  /** Whether the customer gets a mail with a link that shows the password once, within a day. */
  isMailed: Schema.Boolean,
});
export type PasswordChange = typeof PasswordChange.Type;

/** What a link in a mail shows of a service, besides its password. */
export const PasswordLink = Schema.Struct({
  service: ServiceName,
  /** The server that it is at, if it is at one. */
  hostname: Schema.NullOr(HostName),
  username: Schema.String,
  /** When the link ends, if nobody follows it before. */
  until: Schema.DateTimeUtc,
});
export type PasswordLink = typeof PasswordLink.Type;

/** What staff have done with the account of a service at its panel. */
export const PanelWork = Schema.TaggedUnion({
  Create: {},
  Suspend: StaffSuspension.fields,
  Unsuspend: {},
  /** Deletes the account with everything in it. */
  Terminate: {},
  /** Gives it the limits of its product and options. */
  Change: {},
});
export type PanelWork = typeof PanelWork.Type;

/** Where a sign-in to the panel of a service leads: a part of it, or else its first page. */
export const SignInTo = Schema.Struct({ to: Schema.optionalKey(Shortcut) });
export type SignInTo = typeof SignInTo.Type;

/** What can be done at the panel of a service, by whoever asks. */
export const PanelAbilities = Schema.Struct({
  login: Schema.Boolean,
  /** Whether somebody else can be let into it for a while, who then gets to this website and to no other. */
  passes: Schema.Boolean,
  /** Whether its mail can be looked after without the panel. */
  mail: Schema.Boolean,
  /** Whether it can go back to a backup without the panel. */
  backups: Schema.Boolean,
  /** The parts of the panel that it can sign in to directly. */
  shortcuts: Schema.Array(Shortcut),
  usage: Schema.Boolean,
  /** Whether it is a machine of which the panel tells what it does at the moment. */
  machine: Schema.Boolean,
  /** Whether the names can be changed to which the addresses of a machine lead back. */
  naming: Schema.Boolean,
  /** Who chooses a new password: the reader or the panel. Nothing if it cannot be changed there. */
  password: Schema.NullOr(Schema.Literals(["reader", "panel"])),
  /** What its module can do to a machine, and the reader may. */
  actions: Schema.Array(MachineAction),
});
export type PanelAbilities = typeof PanelAbilities.Type;

const Megabytes = Schema.Finite;

/** What a service uses of its server. */
export const Usage = Schema.Struct({
  /** Nothing if the panel does not tell. */
  diskMegabytes: Schema.NullOr(Megabytes),
  /** Nothing if there is no limit. */
  diskLimit: Schema.NullOr(Megabytes),
  /** Nothing if the panel does not tell. */
  trafficMegabytes: Schema.NullOr(Megabytes),
  trafficLimit: Schema.NullOr(Megabytes),
});
export type Usage = typeof Usage.Type;

/** What a service uses, as its panel told it last. */
export const UsageRead = Schema.Struct({ readAt: Schema.DateTimeUtc, ...Usage.fields });
export type UsageRead = typeof UsageRead.Type;

/** What a service used in a month. */
export const UsageMonth = Schema.Struct({
  /** The first day of it on which the panel was asked. */
  from: CalendarDate,
  /** What was there at the end of the month, or is there now. */
  diskMegabytes: Schema.NullOr(Megabytes),
  /** What went through in all of it. */
  trafficMegabytes: Schema.NullOr(Megabytes),
});
export type UsageMonth = typeof UsageMonth.Type;

/** What a service uses and has used. */
export const UsageHistory = Schema.Struct({
  /** Nothing before the panel has told anything. */
  last: Schema.NullOr(UsageRead),
  /** The last twelve months, this one included, as far as something is known of them. */
  months: Schema.Array(UsageMonth),
});
export type UsageHistory = typeof UsageHistory.Type;

/** What a service used on a day. Traffic is what the panel counts for its current period, usually the month. */
export const UsageDay = Schema.Struct({ day: CalendarDate, ...Usage.fields });
export type UsageDay = typeof UsageDay.Type;

/** Why nobody can tell what a service uses. */
export const Silence = Schema.Struct({
  /** When its panel was first asked in vain. */
  since: Schema.DateTimeUtc,
  trouble: Trouble,
});
export type Silence = typeof Silence.Type;

/** What a service uses of what is paid for by how much of it is used, as staff see it. */
export const StaffServiceUse = Schema.Struct({
  ...ServiceUse.fields,
  /** Nothing if the panel answered when it was asked last. */
  silence: Schema.NullOr(Silence),
});
export type StaffServiceUse = typeof StaffServiceUse.Type;

/** A line in the list of a customer's services. */
export const ServiceEntry = Schema.Struct({
  ...ServiceName.fields,
  /** The service that it is an add-on for. */
  parentId: Schema.NullOr(ServiceId),
  status: ServiceStatus,
  quantity: Schema.Int,
  cycle: Cycle,
  /** What each period costs. */
  recurring: Money,
  /** The first day that is not paid for, if there is more to pay. */
  nextDue: Schema.NullOr(CalendarDate),
});
export type ServiceEntry = typeof ServiceEntry.Type;

/** How much of its space a service uses, as its panel told last. */
export const Space = Schema.Struct({
  day: CalendarDate,
  usedMegabytes: Megabytes,
  /** Nothing if there is no limit. */
  limitMegabytes: Schema.NullOr(Megabytes),
});
export type Space = typeof Space.Type;

/** The end of a service that was asked for, as its customer sees it. */
export const OwnEnding = Schema.Struct({
  /** The first day on which it is not there any more. */
  endsOn: CalendarDate,
  /** Whether it was the customer's wish. What staff have decided for another reason, only they can take back. */
  isOwn: Schema.Boolean,
});
export type OwnEnding = typeof OwnEnding.Type;

/** A line in the list of the services of the reader: a service with its add-ons, and how it does. */
export const OwnServiceEntry = Schema.Struct({
  ...ServiceEntry.fields,
  /** Whether it is a website: hosting that has a domain. */
  isWebsite: Schema.Boolean,
  /** The domain by which it is found among the websites. Nothing if it is none, or if another one has the domain now. */
  site: Schema.NullOr(HostName),
  /** The add-ons that it has, by their names. */
  addons: Schema.Array(TranslatedLine),
  /** What it costs with its add-ons again and again, for each cycle in which some of that is billed. */
  prices: Schema.Array(Schema.Struct({ cycle: Recurring, price: Money })),
  /** What it cost, if it is paid for only once. */
  paidOnce: Schema.NullOr(Money),
  /** Nothing if its panel does not tell. */
  space: Schema.NullOr(Space),
  /** The certificate that its website showed last. Nothing before the first look. */
  certificate: Schema.NullOr(Schema.Struct({ state: CertificateState, validUntil: Schema.NullOr(Schema.DateTimeUtc) })),
  /** On which day it ends, if that was asked for. */
  cancellation: Schema.NullOr(OwnEnding),
  /** Whether its panel can be signed in to from here. */
  signsIn: Schema.Boolean,
});
export type OwnServiceEntry = typeof OwnServiceEntry.Type;

/** What was chosen for an option of the product. */
export const ChosenOption = Schema.Struct({
  name: TranslatedLine,
  kind: OptionKind,
  value: TranslatedLine,
  quantity: Schema.Int,
  /** What is counted by a quantity. */
  unit: MaybeLine,
});

/** Another plan or term that a service gets with a renewal. */
export const RenewalPlan = Schema.Struct({
  product: ProductName,
  cycle: Cycle,
  quantity: Schema.Int,
  /** What each period costs from then on. */
  recurring: Money,
  /** The first day on which the service has it. */
  from: CalendarDate,
  /** Whether that period is billed already, so that it cannot be taken back any more. */
  isBilled: Schema.Boolean,
});
export type RenewalPlan = typeof RenewalPlan.Type;

/** A service as its customer sees it. */
export const ServiceView = Schema.Struct({
  ...ServiceEntry.fields,
  /** What it costs later, if a change of its price is planned. */
  planned: Schema.NullOr(PlannedPrice),
  /** What it becomes with a renewal, if another plan or term is planned. */
  renewsAs: Schema.NullOr(RenewalPlan),
  /** Nothing if it is none of the products. */
  productId: Schema.NullOr(ProductId),
  order: Schema.NullOr(OrderName),
  registeredOn: CalendarDate,
  /** The day from which on it is paid for in full. */
  completesOn: Schema.NullOr(CalendarDate),
  /** The day on which it ends by itself. */
  endsOn: Schema.NullOr(CalendarDate),
  username: Schema.String,
  /** The key that gets into a server since it was made. Nothing if none was named. */
  sshKey: Schema.NullOr(NamedKey),
  ip: Schema.String,
  /** Where it is, with the address of shared accounts, and the name servers that a domain needs that leads there. */
  server: Schema.NullOr(
    Schema.Struct({
      hostname: HostName,
      ip: Schema.String,
      nameservers: Schema.Array(HostName),
      /** What the operator calls it before everybody. Empty if it is not shown to them. */
      publicName: Schema.String,
    }),
  ),
  suspension: Schema.NullOr(Suspension),
  /** The day on which it runs again by itself, if staff have set one when they suspended it. */
  resumesOn: Schema.NullOr(CalendarDate),
  /** Since when its time stands still, if it is not billed while it is suspended. All its days move on by as long as that lasts. */
  billingPausedOn: Schema.NullOr(CalendarDate),
  choices: Choices,
  /** The custom fields of its product with what was filled in, as far as the reader sees them. */
  fields: Schema.Array(FilledField),
  options: Schema.Array(ChosenOption),
  /** The service that it is an add-on for. */
  parent: Schema.NullOr(ServiceName),
  quantities: Quantities,
  addons: Schema.Array(ServiceEntry),
  /** The day on which it ends, if that was asked for. */
  cancellation: Schema.NullOr(CalendarDate),
  /** The registration of its domain, if the customer has that here too, and whether it renews itself. */
  registration: Schema.NullOr(Schema.Struct({ id: DomainId, autoRenew: Schema.Boolean })),
});
export type ServiceView = typeof ServiceView.Type;

/** The pages about a service beside its first one. */
export const ServicePart = Schema.Literals(["mail", "backups", "usage", "access", "plan", "cancel"]);
export type ServicePart = typeof ServicePart.Type;

/** A service as its customer sees it, with all that depends on it: its domain, its panel, and what is paid for it next. */
export const OwnServiceView = Schema.Struct({
  ...Struct.omit(ServiceView.fields, ["cancellation", "registration"]),
  /**
   * Where it is, with the address of shared accounts, and the name servers that a domain needs that leads there. Nothing
   * for what has an address of its own, such as a machine: what that runs on leads nobody to it.
   */
  server: ServiceView.fields.server,
  /** What the operator calls the server on which it is before everybody. Empty if it is not shown to them. */
  location: Schema.String,
  ...Struct.pick(OwnServiceEntry.fields, ["isWebsite", "site", "prices", "paidOnce", "space"]),
  abilities: PanelAbilities,
  /** The operating system that was chosen for it, which is not among the options then. */
  system: Schema.NullOr(ChosenOption),
  /** Whether wsctl keeps its password and tells it to whoever asks, if they may get into its panel. */
  hasPassword: Schema.Boolean,
  /** Whether something of what it uses is paid for by how much that is. */
  isMetered: Schema.Boolean,
  /** What is paid for it next, together with the add-ons that are due on the same day. Nothing if it is never due again. */
  outlook: Schema.NullOr(OutlookEntry),
  /** What is to be paid for it now: the unpaid invoice that is due first. */
  owed: Schema.NullOr(
    Schema.Struct({
      ...Struct.pick(InvoiceEntry.fields, ["id", "number", "dueOn", "balance", "hold"]),
      /** Whether nobody has to pay it any more once the service is cancelled, as nothing else is on it. */
      isWaived: Schema.Boolean,
    }),
  ),
  /** The changes of its plan, the first before the others. */
  changes: Schema.Array(
    Schema.Struct({ on: CalendarDate, product: TranslatedLine, quantity: Schema.Int, cycle: Cycle }),
  ),
  /** Since when it is suspended, if it is and that is known. */
  suspendedOn: Schema.NullOr(CalendarDate),
  /** The day on which it is deleted with all its data if nobody pays for it, once it is suspended for that. */
  deletedOn: Schema.NullOr(CalendarDate),
  /** On which day it ends and why, if that was asked for. */
  cancellation: Schema.NullOr(
    Schema.Struct({ ...OwnEnding.fields, reason: Schema.String, askedAt: Schema.DateTimeUtc }),
  ),
  /** The registration of its domain, if the customer has that here too. */
  registration: Schema.NullOr(DomainEntry),
  /** What was seen of its domain. Nothing before the first look. */
  look: Schema.NullOr(HostedLook),
});
export type OwnServiceView = typeof OwnServiceView.Type;

/** A line in the list of services that staff see. */
export const StaffServiceEntry = Schema.Struct({
  ...ServiceEntry.fields,
  customer: CustomerName,
  server: Schema.NullOr(Schema.Struct({ id: ServerId, name: Schema.String })),
  username: Schema.String,
  gateway: Schema.NullOr(GatewayName),
  spareUntil: Schema.NullOr(CalendarDate),
  /** Whether it waits because its panel could not set it up. */
  hasFailed: Schema.Boolean,
  /** The day since which something is unpaid without which it should not run. */
  overdueSince: Schema.NullOr(CalendarDate),
  /** The day on which it is suspended or ends, if nothing is paid and nobody decides otherwise. */
  stopsOn: Schema.NullOr(CalendarDate),
});
export type StaffServiceEntry = typeof StaffServiceEntry.Type;

/** One time that the panel was asked for the account of a service, and did not make it. */
export const SetupAttempt = Schema.Struct({
  id: ModuleLogId,
  /** The server that was asked, unless it was deleted since. */
  server: Schema.NullOr(Schema.Struct({ id: ServerId, name: Schema.String })),
  /** What it said, in its own words. */
  detail: Schema.String,
  /** How long the answer took, in milliseconds. */
  took: Schema.NullOr(Schema.Int),
  createdAt: Schema.DateTimeUtc,
});
export type SetupAttempt = typeof SetupAttempt.Type;

/** What staff can choose of the account that a service has at its panel. */
export const AccountChoices = Schema.Struct({
  /** The package that its product or its customer has chosen, or an empty text. Nothing at a panel without packages. */
  usualPackage: Schema.NullOr(Schema.String),
  /** The one that staff chose in place of that. */
  packageName: Schema.NullOr(Schema.String),
  /** The languages that an account can have there. */
  languages: Schema.Array(Language),
  /** The one that staff chose. Without one, it is that of the customer. */
  language: Schema.NullOr(Language),
});
export type AccountChoices = typeof AccountChoices.Type;

/** Why a service is not set up although that was tried. */
export const FailedSetup = Schema.Struct({
  trouble: Trouble,
  triedAt: Schema.DateTimeUtc,
  /** How often its panel was asked. What wsctl refuses by itself asks no panel. */
  attempts: Schema.Int,
  /** The last of them, the latest first. */
  latest: Schema.Array(SetupAttempt),
  /** Whether the customer was to be told by mail once it is set up. */
  isWelcomed: Schema.Boolean,
});
export type FailedSetup = typeof FailedSetup.Type;

/** What is tried when a service is set up once more, in place of what was tried before. */
export const SetupInput = Schema.Struct({
  /** Without one, the next server that has room for it is taken. */
  serverId: Schema.NullOr(ServerId),
  /** The package at the panel. Nothing is the one of its product. Left out if it shall stay. */
  packageName: Schema.optionalKey(Schema.NullOr(Line)),
  /** The name of the account. Without one, a new one is made up. */
  username: OptionalLine,
  /** Left out if it shall stay. */
  password: Schema.optionalKey(Secret),
  /** Left out if it shall stay. */
  domain: Schema.optionalKey(Schema.NullOr(HostName)),
  /** Whether the customer is told by mail once it is set up. Without this, as it was when it was tried before. */
  isMailed: Schema.optionalKey(Schema.Boolean),
});
export type SetupInput = typeof SetupInput.Type;

/** What there is to know of a service whose account somebody has made at the panel by hand. */
export const ByHandInput = Schema.Struct({
  /** The name of the account there. */
  username: OptionalLine,
  domain: Schema.NullOr(HostName),
  /** The first day that is not paid for. Left out if it shall stay, and for what does not recur. */
  nextDue: Schema.optionalKey(CalendarDate),
  /** What is added to the notes of the staff about it. */
  note: OptionalLine,
  /** Whether the customer is told by mail how to use it. */
  isMailed: Schema.Boolean,
});
export type ByHandInput = typeof ByHandInput.Type;

/** A service as staff see it. */
export const StaffServiceView = Schema.Struct({
  ...ServiceView.fields,
  /** On which day it ends, why, and what comes with that, if it was asked for. */
  cancellation: Schema.NullOr(
    Schema.Struct({
      ...Struct.omit(ServiceEnding.fields, ["reason", "stopDomain"]),
      reason: Schema.String,
    }),
  ),
  customer: CustomerName,
  serverId: Schema.NullOr(ServerId),
  item: Item,
  /** What the first period cost. */
  first: Money,
  /** How it is billed, before the discount of the customer's group. */
  billing: Billing,
  /** The code of the promotion that lowers what each period costs. */
  promotion: Schema.NullOr(Schema.String),
  terminatedOn: Schema.NullOr(CalendarDate),
  hasPassword: Schema.Boolean,
  ...Leniency.fields,
  /** Since when it is suspended, if it is and that is known. */
  suspendedOn: Schema.NullOr(CalendarDate),
  /** What staff have noted for themselves about its suspension. */
  suspensionRemark: Schema.String,
  subscription: Schema.String,
  gateway: Schema.NullOr(GatewayName),
  notes: Schema.String,
  /** The day of the month on which it is due. */
  anchorDay: Schema.Int,
  /** The day that it will be due on once an invoice for the days until then is paid. */
  move: Schema.NullOr(Schema.Struct({ day: CalendarDate, invoice: InvoiceName })),
  /** The panel that its product is for. Staff do the work themselves if there is none. */
  panel: Schema.NullOr(PanelName),
  /** What was chosen of its account there. Nothing without a panel. */
  account: Schema.NullOr(AccountChoices),
  /** Why it is not set up although that was tried. */
  failedSetup: Schema.NullOr(FailedSetup),
  /** What can be done as it is now, at its panel or without one. */
  actions: Schema.Array(ServiceAction),
});
export type StaffServiceView = typeof StaffServiceView.Type;

/** What staff choose from when they edit a service. */
export const ServicePlaces = Schema.Struct({
  products: Schema.Array(Schema.Struct({ ...ProductName.fields, module: Schema.NullOr(PanelName) })),
  servers: Schema.Array(
    Schema.Struct({
      id: ServerId,
      name: Schema.String,
      module: PanelName,
      /** Whether it takes new services and has room for one. */
      isOpen: Schema.Boolean,
      /** The names of its packages, as far as its panel has told them. */
      packages: Schema.Array(Schema.String),
    }),
  ),
});
export type ServicePlaces = typeof ServicePlaces.Type;

/** Where a service is, as staff look for it: its status, or what comes of it next. */
export const ServiceState = Schema.Literals([
  ...ServiceStatus.literals,
  /** It waits, and its panel could not set it up. Those that wait for something else are `pending`. */
  "failed",
  /** It runs, and is suspended if what it is late with stays unpaid. */
  "suspending",
  /** It has a day on which it ends. */
  "ending",
]);
export type ServiceState = typeof ServiceState.Type;

export const ServiceFilter = Schema.Struct({
  /** Part of a domain or of the name of an account at a panel. */
  search: Schema.optionalKey(OptionalLine),
  status: Schema.optionalKey(ServiceStatus),
  before: Schema.optionalKey(ServiceId),
});
export type ServiceFilter = typeof ServiceFilter.Type;

/** Which services are counted. */
export const ServiceCountsFilter = Schema.Struct({
  /** Part of a domain, of an address, of the name of an account at a panel, or of what customers are found by. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  orderId: Schema.optionalKey(OrderId),
  productId: Schema.optionalKey(ProductId),
  serverId: Schema.optionalKey(ServerId),
  cycle: Schema.optionalKey(Cycle),
});
export type ServiceCountsFilter = typeof ServiceCountsFilter.Type;

export const StaffServiceFilter = Schema.Struct({
  ...ServiceCountsFilter.fields,
  status: Schema.optionalKey(ServiceState),
  before: Schema.optionalKey(ServiceId),
});
export type StaffServiceFilter = typeof StaffServiceFilter.Type;

/** How many services match in each part of the list, whichever of them is shown. */
export const ServiceCounts = Schema.Struct({
  all: Schema.Int,
  pending: Schema.Int,
  failed: Schema.Int,
  suspending: Schema.Int,
  suspended: Schema.Int,
  ending: Schema.Int,
});
export type ServiceCounts = typeof ServiceCounts.Type;

/** Which services a file is about: those that staff have chosen, or all that match. */
export const ServicesInFile = Schema.Struct({
  ...Struct.omit(StaffServiceFilter.fields, ["before"]),
  services: Schema.optionalKey(some(ServiceId)),
});
export type ServicesInFile = typeof ServicesInFile.Type;
