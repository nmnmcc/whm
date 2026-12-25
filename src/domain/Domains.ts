/** The domains of customers: what is asked of them, and how customers and staff see them. */
import { Array, Equal, Order, Schema, Struct } from "effect";

import { DomainAction } from "./Activity.ts";
import { Price } from "./Amount.ts";
import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { Nameservers, Years } from "./Cart.ts";
import { Agreed } from "./Discount.ts";
import { CustomerId, DomainFindingId, DomainId, DomainNoticeId, OrderId } from "./Ids.ts";
import { ExpiryMessage } from "./Message.ts";
import { GatewayName, RegistrarName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { PlannedPrice } from "./Prices.ts";
import { expects, fitting } from "./Problem.ts";
import { CustomerName, DomainName, OrderName } from "./Reference.ts";
import { ContactsInput, Registrant } from "./Registrant.ts";
import { FilledRegistryField } from "./RegistryFields.ts";
import { Refusal } from "./Several.ts";
import { CurrencyCode, HostName, Line, NameLanguage, Notes, OptionalLine } from "./Text.ts";
import { type ContactPermission, DomainExtra, DomainKind, DomainStatus, ExtraStatus } from "./Vocabulary.ts";

/** The name servers that a domain is led to. Registries want at least two. */
export const Delegation = Nameservers.check(Schema.isMinLength(2));
export type Delegation = typeof Delegation.Type;

/** What can be done with many domains at once, at each as if it were alone. */
export const TogetherAction = DomainAction.pick(["nameservers", "lock", "unlock", "contacts"]);
export type TogetherAction = typeof TogetherAction.Type;

/** What someone in an account needs to have it done with a domain. Who looks after domains does not give them away. */
export const needOfDomainAction = (action: DomainAction): ContactPermission =>
  action === "authCode" || action === "contacts" || action === "release" || action === "removal"
    ? "domains.transfer"
    : "domains.change";

/** What is done with many domains at once. Without name servers each is led to those of its registrar. */
export const DomainsChange = Schema.Union([
  Schema.TaggedStruct("Nameservers", { nameservers: Schema.NullOr(Delegation) }),
  Schema.TaggedStruct("Lock", { isLocked: Schema.Boolean }),
  Schema.TaggedStruct("AutoRenew", { isAutomatic: Schema.Boolean }),
  Schema.TaggedStruct("Contacts", { contacts: ContactsInput }),
]);
export type DomainsChange = typeof DomainsChange.Type;

/** As many domains as somebody works on at once. */
export const ManyDomains = Schema.Array(DomainId).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(100),
  Schema.makeFilter((ids) => new Set(ids).size === ids.length, expects("unique")),
);

/** How it went with one of many domains: done, or refused for a reason. */
export const DomainOutcome = Schema.Struct({ id: DomainId, name: HostName, refused: Schema.NullOr(Refusal) });
export type DomainOutcome = typeof DomainOutcome.Type;

/** What a page of its own is about, of a domain at its registrar. */
export const DomainPart = DomainAction.pick(["records", "forwards", "contacts", "hosts"]);
export type DomainPart = typeof DomainPart.Type;

/** Something that a domain has beside its name. */
export const DomainExtraView = Schema.Struct({
  extra: DomainExtra,
  status: ExtraStatus,
  /** What a year of it costs. */
  yearly: Money,
  /** The day on which it ends, if it is not renewed with the domain. */
  endsOn: Schema.NullOr(CalendarDate),
});
export type DomainExtraView = typeof DomainExtraView.Type;

/** An extra that a domain can get, with what is to be paid until the domain is renewed, taxes included. */
export const ExtraOffer = Schema.Struct({ extra: DomainExtra, yearly: Money, due: Money });
export type ExtraOffer = typeof ExtraOffer.Type;

/** A domain that its customer can renew at any time, or from a day on. */
export const Renewable = Schema.Struct({
  id: DomainId,
  name: HostName,
  status: DomainStatus,
  expiresOn: Schema.NullOr(CalendarDate),
  /** The day up to which it is paid. */
  nextDue: CalendarDate,
  /** The first day on which it can be renewed, unless that has come already. */
  from: Schema.NullOr(CalendarDate),
  /** For how many years it can be renewed today, and what that costs with its extras and the fee, before taxes. */
  offers: Schema.Array(Schema.Struct({ years: Years, price: Money })),
  /** The fee that is in each of these prices because the domain has expired. */
  fee: Money,
});
export type Renewable = typeof Renewable.Type;

/** Which of them: some that are named one by one, or those with a part of a name. */
export const RenewableFilter = Schema.Struct({
  domains: Schema.optionalKey(ManyDomains),
  search: Schema.optionalKey(OptionalLine),
});
export type RenewableFilter = typeof RenewableFilter.Type;

/** What staff change in the records of a domain. */
export const DomainEdit = Schema.Struct({
  /** The registrar that manages it; staff do if there is none. */
  registrar: Schema.NullOr(RegistrarName),
  status: DomainStatus,
  years: Years,
  /** What each renewal costs before the discount of the customer's group. */
  agreed: Agreed,
  /** What the registrar asks for a renewal, in its own currency, if the registry wants more for this name. Left out if it shall stay. */
  premiumRenewal: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  expiresOn: Schema.NullOr(CalendarDate),
  /** Left out if it shall stay. */
  nextDue: Schema.optionalKey(CalendarDate),
  registrant: Registrant,
  /** The language of a name in other letters than a to z, as its registry is told. Other names have none. */
  language: Schema.NullOr(NameLanguage),
  /** The extras that it shall have from now on, with what a year of each costs before that discount. */
  agreedExtras: Schema.Array(Schema.Struct({ extra: DomainExtra, agreed: Agreed })).check(
    Schema.makeFilter(
      (extras) => new Set(Array.map(extras, ({ extra }) => extra)).size === extras.length,
      expects("unique"),
    ),
  ),
  /** How its customer likes to pay for it. Each invoice still leaves the choice. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
});
export type DomainEdit = typeof DomainEdit.Type;

/** Enters a domain that the customer has already. The registrar is told nothing. */
export const NewDomain = Schema.Struct({
  ...DomainEdit.fields,
  name: HostName,
  nextDue: CalendarDate,
  nameservers: Nameservers,
  registeredOn: CalendarDate,
  /** What it costs until it is due. */
  firstAmount: Price,
  /** Whether that is invoiced now. If not, it counts as paid. */
  isInvoiced: Schema.Boolean,
}).check(
  fitting(
    "registeredOn",
    "end_after_start",
    ({ isInvoiced, nextDue, registeredOn }) => !isInvoiced || isBefore(registeredOn, nextDue),
  ),
);
export type NewDomain = typeof NewDomain.Type;

/** What the registrar knows of a domain. A registration or transfer that came to nothing is `cancelled`. */
export const Information = Schema.Struct({
  status: DomainStatus.pick([
    "active",
    "cancelled",
    "expired",
    "pending_registration",
    "pending_transfer",
    "transferred_away",
  ]),
  expiresOn: Schema.NullOr(CalendarDate),
  nameservers: Schema.Array(HostName),
  /** Whether it is locked against transfers; nothing if the registrar does not tell. */
  isLocked: Schema.NullOr(Schema.Boolean),
  /** Why it came to nothing, in the words of the registrar. */
  reason: Schema.optionalKey(Schema.String),
});
export type Information = typeof Information.Type;

/** What both wsctl and the registrar have on record of a domain. */
export const DomainFacts = Schema.Struct({
  status: DomainStatus,
  expiresOn: Schema.NullOr(CalendarDate),
  nameservers: Schema.Array(HostName),
});
export type DomainFacts = typeof DomainFacts.Type;

/** The order of name servers means nothing. */
const comparable = ({ nameservers, ...facts }: DomainFacts) => ({
  ...facts,
  nameservers: Array.sort(nameservers, Order.String),
});

/** What is not the same in two records of a domain. */
export const differing = (one: DomainFacts, other: DomainFacts): ReadonlyArray<keyof DomainFacts> => {
  const [left, right] = [comparable(one), comparable(other)];
  return Array.filter(Struct.keys(DomainFacts.fields), (fact) => !Equal.equals(left[fact], right[fact]));
};

/** Where a registrar knew something else of a domain than what was recorded here. */
export const DomainFinding = Schema.Struct({
  id: DomainFindingId,
  domain: DomainName,
  customer: CustomerName,
  recorded: DomainFacts,
  found: DomainFacts,
  /** Whether the record says the same by now. Staff decide about all others. */
  isTaken: Schema.Boolean,
  foundAt: Schema.DateTimeUtc,
});
export type DomainFinding = typeof DomainFinding.Type;

export const DomainFindingFilter = Schema.Struct({
  /** Only those that staff have not decided about. */
  only: Schema.optionalKey(Schema.Literal("open")),
  before: Schema.optionalKey(DomainFindingId),
});
export type DomainFindingFilter = typeof DomainFindingFilter.Type;

/** Whether the registrant has proven that they read their mail. */
export const Verification = Schema.Struct({
  /** Nothing if the registry does not ask for it. */
  isVerified: Schema.NullOr(Schema.Boolean),
  /** Whether the registrant has been changed, and someone still has to agree. */
  isChanging: Schema.Boolean,
});
export type Verification = typeof Verification.Type;

/** A line in the list of a customer's domains. */
export const DomainEntry = Schema.Struct({
  id: DomainId,
  name: HostName,
  status: DomainStatus,
  expiresOn: Schema.NullOr(CalendarDate),
  /** The first day that is not paid for. */
  nextDue: CalendarDate,
  autoRenew: Schema.Boolean,
  /** For how many years it is renewed, and what that costs. */
  years: Years,
  recurring: Money,
  /** What the reader can have done with it together with other domains, as it is now. */
  together: Schema.Array(DomainAction),
});
export type DomainEntry = typeof DomainEntry.Type;

/** A domain that comes from another registrar, as long as its transfer has not begun. */
export const PlannedTransfer = Schema.Struct({
  /** Whether its registry wants a code that its present registrar gives. */
  needsCode: Schema.Boolean,
  /** Whether the transfer waits for somebody to say it. */
  lacksCode: Schema.Boolean,
  /** Whether it begins as soon as that is said. Before, its order still has to be paid or accepted. */
  isDue: Schema.Boolean,
  /** Why it came to nothing before, in the words of the registrar, which may have none. */
  failure: Schema.NullOr(Schema.String),
});
export type PlannedTransfer = typeof PlannedTransfer.Type;

/** What the present registrar of a domain gives, so that it can leave. It is also called auth code or EPP code. */
export const TransferCode = Schema.Struct({ authCode: Schema.NullOr(Schema.Redacted(Line)) });

/** A domain as its customer sees it. */
export const DomainView = Schema.Struct({
  ...Struct.omit(DomainEntry.fields, ["together"]),
  kind: DomainKind,
  order: Schema.NullOr(OrderName),
  registeredOn: CalendarDate,
  registrant: Registrant,
  /** The address of the registrant, line by line as it is written there, without the country. */
  postal: Schema.Array(Schema.String),
  nameservers: Nameservers,
  /** The name servers that it needs for a website that is here: those of the server of its hosting service, or the usual ones. */
  hostNameservers: Nameservers,
  /** What its registry asks beside the registrant, with what it was told. */
  registryFields: Schema.Array(FilledRegistryField),
  extras: Schema.Array(DomainExtraView),
  /** What its renewal costs later, if a change of its price is planned. */
  planned: Schema.NullOr(PlannedPrice),
  /** Whether the registry wants more for this name than for others. It is renewed year by year. */
  isPremium: Schema.Boolean,
  /** What the reader can have done at its registrar as it is now. */
  actions: Schema.Array(DomainAction),
  /** Nothing once it is on its way or here, or if it is new. */
  transfer: Schema.NullOr(PlannedTransfer),
});
export type DomainView = typeof DomainView.Type;

/** A line in the list of domains that staff see. */
export const StaffDomainEntry = Schema.Struct({
  ...DomainEntry.fields,
  customer: CustomerName,
  registrar: Schema.NullOr(RegistrarName),
  gateway: Schema.NullOr(GatewayName),
});
export type StaffDomainEntry = typeof StaffDomainEntry.Type;

/** A notice about the expiry of a domain, as it can be shown to whoever asks whether it was sent. */
export const DomainNotice = Schema.Struct({
  id: DomainNoticeId,
  message: ExpiryMessage,
  /** The expiry that it told of, and how many days after that it was sent; before it the number is negative. */
  expiresOn: CalendarDate,
  days: Schema.Int,
  createdAt: Schema.DateTimeUtc,
  /** Who got it when, or why not. What a mail server gave back later says so in `returned`. */
  mails: Schema.Array(
    Schema.Struct({
      recipient: Schema.String,
      sentAt: Schema.NullOr(Schema.DateTimeUtc),
      error: Schema.NullOr(Schema.String),
      returned: Schema.NullOr(Schema.String),
    }),
  ),
});
export type DomainNotice = typeof DomainNotice.Type;

/** A domain as staff see it. */
export const StaffDomainView = Schema.Struct({
  ...DomainView.fields,
  customer: CustomerName,
  registrar: Schema.NullOr(RegistrarName),
  /** What the first years cost. */
  first: Money,
  /** What each renewal costs before the discount of the customer's group, and what a year of each extra does. */
  agreed: Agreed,
  agreedExtras: DomainEdit.fields.agreedExtras,
  language: DomainEdit.fields.language,
  /** What the registrar asks for a renewal, if the registry wants more for this name than for others. */
  premium: Schema.NullOr(Schema.Struct({ renewal: Schema.Finite, currency: CurrencyCode })),
  /** When its records were last brought up to date with the registrar. */
  syncedAt: Schema.NullOr(Schema.DateTimeUtc),
  gateway: Schema.NullOr(GatewayName),
  notes: Schema.String,
  /** The latest first. */
  notices: Schema.Array(DomainNotice),
});
export type StaffDomainView = typeof StaffDomainView.Type;

export const DomainFilter = Schema.Struct({
  /** Part of a name, in any script. */
  search: Schema.optionalKey(OptionalLine),
  status: Schema.optionalKey(DomainStatus),
  /** Lost before this day unless someone does something: it has expired, or it is not renewed. */
  endsBefore: Schema.optionalKey(CalendarDate),
  before: Schema.optionalKey(DomainId),
});
export type DomainFilter = typeof DomainFilter.Type;

export const StaffDomainFilter = Schema.Struct({
  ...DomainFilter.fields,
  customerId: Schema.optionalKey(CustomerId),
  orderId: Schema.optionalKey(OrderId),
});
export type StaffDomainFilter = typeof StaffDomainFilter.Type;
