/** The words that the records of wsctl use for their kinds and states. */
import { Schema } from "effect";

export const CustomerStatus = Schema.Literals(["active", "inactive", "closed"]);
export type CustomerStatus = typeof CustomerStatus.Type;

/**
 * What a contact may do. The owner of the account may do all of it. A name
 * with a dot goes further than the one before its dot, and includes that.
 */
export const ContactPermission = Schema.Literals([
  "profile",
  "contacts",
  "mails",
  "orders",
  "billing",
  "quotes",
  "services",
  "services.change",
  "services.access",
  "domains",
  "domains.change",
  "support",
  "affiliate",
]);
export type ContactPermission = typeof ContactPermission.Type;

/** Whether a contact signs in, could follow an invitation or has missed it, or only gets copies of mails. */
export const ContactState = Schema.Literals(["member", "invited", "missed", "copies"]);
export type ContactState = typeof ContactState.Type;

export const ProductKind = Schema.Literals(["hosting", "reseller", "server", "other"]);
export type ProductKind = typeof ProductKind.Type;

export const PayType = Schema.Literals(["free", "onetime", "recurring"]);
export type PayType = typeof PayType.Type;

/** The event on which something ordered is set up; `never` leaves it to staff. */
export const Setup = Schema.Literals(["order", "payment", "accept", "never"]);
export type Setup = typeof Setup.Type;

/** A choice among values, a feature switched on, or a quantity. The last two have one value, which carries the price. */
export const OptionKind = Schema.Literals(["select", "toggle", "quantity"]);
export type OptionKind = typeof OptionKind.Type;

export const InvoiceStatus = Schema.Literals(["draft", "unpaid", "paid", "cancelled", "refunded"]);
export type InvoiceStatus = typeof InvoiceStatus.Type;

export const InvoiceItemKind = Schema.Literals([
  "service",
  "setup",
  "promo",
  "addon",
  "domain_register",
  "domain_transfer",
  "domain_renew",
  "upgrade",
  "late_fee",
  "funds",
  "manual",
]);
export type InvoiceItemKind = typeof InvoiceItemKind.Type;

export const QuoteStage = Schema.Literals(["draft", "delivered", "accepted", "lost"]);
export type QuoteStage = typeof QuoteStage.Type;

export const OrderStatus = Schema.Literals(["pending", "active", "cancelled", "fraud"]);
export type OrderStatus = typeof OrderStatus.Type;

/** `terminated` was removed from its server; `cancelled` ended on request or never began. */
export const ServiceStatus = Schema.Literals(["pending", "active", "suspended", "terminated", "cancelled", "fraud"]);
export type ServiceStatus = typeof ServiceStatus.Type;

/** A service that exists for its customer and is therefore billed. */
export const LiveServiceStatus = ServiceStatus.pick(["active", "suspended"]);
export const isLiveService = Schema.is(LiveServiceStatus);

/** A service that has not ended: it is live, or still to be set up. */
export const OpenServiceStatus = ServiceStatus.pick(["pending", ...LiveServiceStatus.literals]);

export const CancelKind = Schema.Literals(["immediate", "end_of_period"]);
export type CancelKind = typeof CancelKind.Type;

export const DomainKind = Schema.Literals(["register", "transfer"]);
export type DomainKind = typeof DomainKind.Type;

/** In its `grace` period an expired domain can still be renewed. */
export const DomainStatus = Schema.Literals([
  "pending",
  "pending_transfer",
  "active",
  "grace",
  "expired",
  "cancelled",
  "transferred_away",
  "fraud",
]);
export type DomainStatus = typeof DomainStatus.Type;

/** A domain that exists for its customer and is therefore billed. */
export const LiveDomainStatus = DomainStatus.pick(["active", "grace"]);
export const isLiveDomain = Schema.is(LiveDomainStatus);

export const TicketStatus = Schema.Literals(["open", "answered", "customer_reply", "on_hold", "in_progress", "closed"]);
export type TicketStatus = typeof TicketStatus.Type;

/** A ticket in which the next word is with the staff. */
export const WaitingTicketStatus = TicketStatus.pick(["open", "customer_reply"]);
export const isWaitingTicket = Schema.is(WaitingTicketStatus);

export const Priority = Schema.Literals(["low", "medium", "high"]);
export type Priority = typeof Priority.Type;

export const ReplyAuthor = Schema.Literals(["staff", "customer", "guest"]);
export type ReplyAuthor = typeof ReplyAuthor.Type;

export const IssueKind = Schema.Literals(["outage", "maintenance", "other"]);
export type IssueKind = typeof IssueKind.Type;

export const IssueStatus = Schema.Literals(["reported", "investigating", "in_progress", "scheduled", "resolved"]);
export type IssueStatus = typeof IssueStatus.Type;

/** The colours by which staff recognise groups of customers. */
export const Hue = Schema.Literals(["red", "orange", "yellow", "green", "teal", "blue", "violet", "pink"]);
export type Hue = typeof Hue.Type;

/** What a message is about. Contacts choose by kind what they get copies of. */
export const MailKind = Schema.Literals(["general", "invoice", "product", "domain", "support", "affiliate", "staff"]);
export type MailKind = typeof MailKind.Type;

/** The kinds of mail about an account. Those about how someone signs in always go to that person. */
export const AccountMailKind = MailKind.pick(["general", "invoice", "product", "domain", "support", "affiliate"]);
export type AccountMailKind = typeof AccountMailKind.Type;

export const ContactMailKind = MailKind.pick(["general", "invoice", "product", "domain", "support"]);
export type ContactMailKind = typeof ContactMailKind.Type;

/** Who can make an account. */
export const RegistrationMode = Schema.Literals(["open", "order", "closed"]);
export type RegistrationMode = typeof RegistrationMode.Type;

/** The services with which people can sign in: three that wsctl knows, and any other that speaks OpenID Connect. */
export const ProviderKind = Schema.Literals(["google", "microsoft", "github", "oidc"]);
export type ProviderKind = typeof ProviderKind.Type;

/** What customers may have to fill in, besides their name and address for mails. */
export const ProfileField = Schema.Literals(["company", "address", "phone", "taxId"]);
export type ProfileField = typeof ProfileField.Type;

/** What customers may not be able to change by themselves, once they have said it. */
export const LockableField = Schema.Literals(["name", ...ProfileField.literals]);
export type LockableField = typeof LockableField.Type;

/** How people are asked whether they want news and offers when they make an account: with a box to tick, or not at all. */
export const ConsentBox = Schema.Literals(["unticked", "ticked", "absent"]);
export type ConsentBox = typeof ConsentBox.Type;
/**
 * What became of a mail that came in. One that is `held` waits in a ticket for
 * the staff, as its sender has no part there. One that is `ignored` is of no
 * use, and the sender of a `refused` one should know that nobody reads it.
 */
export const MailOutcome = Schema.Literals(["opened", "answered", "held", "ignored", "refused"]);
export type MailOutcome = typeof MailOutcome.Type;

/** Why a mail is of no use. */
export const IgnoredMail = Schema.Literals(["automatic", "own", "filtered", "too_many", "dismissed"]);
export type IgnoredMail = typeof IgnoredMail.Type;

/** Why a mail is not accepted. */
export const RefusedMail = Schema.Literals([
  "unreadable",
  "too_large",
  "no_sender",
  "empty",
  "no_department",
  "customers_only",
  "ticket_closed",
]);
export type RefusedMail = typeof RefusedMail.Type;

/** What tells that a mail is not wanted: who sends it, or words in it. The marks of programs against spam begin a subject. */
export const MailFilterKind = Schema.Literals(["sender", "subject_start", "subject", "text"]);
export type MailFilterKind = typeof MailFilterKind.Type;

/** What administrators can have mails about. */
export const StaffNotice = Schema.Literals(["tickets", "orders", "customers", "failures", "security"]);
export type StaffNotice = typeof StaffNotice.Type;

/** Who did something, for the audit log. */
/** What someone is told about how they sign in, in case that somebody else did it. */
export const SignInChange = Schema.Literals([
  "password",
  "authenticator_added",
  "authenticator_removed",
  "passkey_added",
  "passkey_removed",
  "identity_added",
  "identity_removed",
  "application_allowed",
  "recovery_codes",
  "recovery_code_used",
  "second_steps_removed",
]);
export type SignInChange = typeof SignInChange.Type;

export const ActorKind = Schema.Literals(["system", "admin", "customer", "gateway", "mail"]);
export type ActorKind = typeof ActorKind.Type;

export const TokenPurpose = Schema.Literals(["reset", "verify", "invite", "enter", "totp", "passkey"]);
export type TokenPurpose = typeof TokenPurpose.Type;
