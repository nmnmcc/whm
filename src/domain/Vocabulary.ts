/** The words that the records of wsctl use for their kinds and states. */
import { Schema, Struct } from "effect";

export const CustomerStatus = Schema.Literals(["active", "inactive", "closed"]);
export type CustomerStatus = typeof CustomerStatus.Type;

/** An account that somebody uses or can use. It is not closed, and not erased either, which the database alone knows as a status. */
export const OpenCustomerStatus = CustomerStatus.pick(["active", "inactive"]);

/**
 * What a contact may do. The owner of the account may do all of it. A name
 * with a dot goes further than the one before its dot, and includes that.
 */
export const ContactPermission = Schema.Literals([
  "services",
  "services.change",
  "services.access",
  "domains",
  "domains.change",
  /** To say who holds a domain, and to give it away: the code for a transfer, its release and its removal. */
  "domains.transfer",
  "billing",
  "quotes",
  "orders",
  "support",
  "projects",
  "affiliate",
  "mails",
  "profile",
  "contacts",
]);
export type ContactPermission = typeof ContactPermission.Type;

/** The parts of an account by which its permissions stand together. */
export const PermissionArea = Schema.Literals(["services", "domains", "billing", "support", "account"]);
export type PermissionArea = typeof PermissionArea.Type;

/** For how long a member asks to do more in an account: for some time, or from then on. */
export const PermissionTime = Schema.Literals(["day", "week", "month", "always"]);
export type PermissionTime = typeof PermissionTime.Type;

/** The sets of permissions that many want. */
export const NamedSet = Schema.Literals(["everything", "billing", "technical", "look"]);
export type NamedSet = typeof NamedSet.Type;

/** What somebody is let do who is invited: one of these, or what was chosen one by one. */
export const PermissionSet = Schema.Literals([...NamedSet.literals, "chosen"]);
export type PermissionSet = typeof PermissionSet.Type;

/**
 * Whether a contact signs in, did so until their time was over, could follow an invitation or has missed it, or only gets
 * copies of mails.
 */
export const ContactState = Schema.Literals(["member", "over", "invited", "missed", "copies"]);
export type ContactState = typeof ContactState.Type;

export const ProductKind = Schema.Literals(["hosting", "reseller", "server", "other"]);
export type ProductKind = typeof ProductKind.Type;

/**
 * Whether a product is for sale. What was never published is a `draft`, and only staff know of it. What is `unlisted` can
 * be ordered by whoever knows its address, and an add-on is given by staff alone then. Nobody can order what is `retired`,
 * and who has it keeps it.
 */
export const ProductStatus = Schema.Literals(["draft", "listed", "unlisted", "retired"]);
export type ProductStatus = typeof ProductStatus.Type;

/** Those that can be ordered. */
export const SoldProductStatus = ProductStatus.pick(["listed", "unlisted"]);
export type SoldProductStatus = typeof SoldProductStatus.Type;
export const isSold = Schema.is(SoldProductStatus);

/** Those that a product has once it was published. */
export const PublishedProductStatus = ProductStatus.pick(["listed", "unlisted", "retired"]);
export type PublishedProductStatus = typeof PublishedProductStatus.Type;

export const PayType = Schema.Literals(["free", "onetime", "recurring"]);
export type PayType = typeof PayType.Type;

/** The event on which something ordered is set up; `never` leaves it to staff. */
export const Setup = Schema.Literals(["order", "payment", "accept", "never"]);
export type Setup = typeof Setup.Type;

/**
 * How many of a product can be ordered at once: `one`, `several`, which become
 * a service each, or a service that has the quantity itself, which is `scaling`.
 */
export const Quantities = Schema.Literals(["one", "several", "scaling"]);
export type Quantities = typeof Quantities.Type;

/** What panels measure of a service and what can have a price by how much of it is used. */
export const Metric = Schema.Literals(["disk", "traffic"]);
export type Metric = typeof Metric.Type;

/** A choice among values, a feature switched on, or a quantity. The last two have one value, which carries the price. */
export const OptionKind = Schema.Literals(["select", "toggle", "quantity"]);
export type OptionKind = typeof OptionKind.Type;

/** How an invoice stood that came here from another system: it was still to be paid, or nothing was left to do. */
export const PastStanding = Schema.Literals(["open", "settled"]);
export type PastStanding = typeof PastStanding.Type;

export const InvoiceStatus = Schema.Literals(["draft", "unpaid", "paid", "cancelled", "refunded"]);
export type InvoiceStatus = typeof InvoiceStatus.Type;

export const InvoiceItemKind = Schema.Literals([
  "service",
  "setup",
  "promo",
  "domain_register",
  "domain_transfer",
  "domain_renew",
  "domain_late",
  "domain_extra",
  "upgrade",
  "usage",
  "late_fee",
  "funds",
  "manual",
]);
export type InvoiceItemKind = typeof InvoiceItemKind.Type;

/**
 * Whether the line of an invoice is billed. One that was withdrawn can be
 * billed again. One that was waived cannot: the customer has what it was for
 * without paying.
 */
export const Standing = Schema.Literals(["billed", "withdrawn", "waived"]);
export type Standing = typeof Standing.Type;

/** What has a number, as the law wants it for documents that tell of money. */
export const DocumentKind = Schema.Literals(["invoice", "proforma", "credit_note", "debit_note"]);
export type DocumentKind = typeof DocumentKind.Type;

/** What counts up without gaps: each kind of document by its sequence, and the tickets. */
export const Counter = Schema.Literals([...DocumentKind.literals, "ticket"]);
export type Counter = typeof Counter.Type;

/** What moved money, or took a movement out of the books that never was one. */
export const TransactionKind = Schema.Literals(["payment", "payout", "refund", "strike", "restore"]);
export type TransactionKind = typeof TransactionKind.Type;

/** What corrects an invoice that was issued: it takes something back, or adds something. */
export const CorrectionKind = DocumentKind.pick(["credit_note", "debit_note"]);
export type CorrectionKind = typeof CorrectionKind.Type;

/** When numbers begin at 1 again. */
export const Restart = Schema.Literals(["never", "yearly", "monthly"]);
export type Restart = typeof Restart.Type;

/**
 * One on hold is offered again later. Nobody offers one any more that was withdrawn, and one that is lost was not
 * wanted.
 */
export const QuoteStage = Schema.Literals(["draft", "delivered", "on_hold", "accepted", "lost", "withdrawn"]);
export type QuoteStage = typeof QuoteStage.Type;

export const OrderStatus = Schema.Literals(["pending", "active", "cancelled", "fraud"]);
export type OrderStatus = typeof OrderStatus.Type;
/** How an order stands for whoever placed it. Nobody is told what they were suspected of. */
export const OwnOrderStatus = OrderStatus.pick(["pending", "active", "cancelled"]);
export type OwnOrderStatus = typeof OwnOrderStatus.Type;

/**
 * `completed` is paid for in full and goes on running. `terminated` was
 * removed from its server; `cancelled` ended on request or never began.
 */
export const ServiceStatus = Schema.Literals([
  "pending",
  "active",
  "completed",
  "suspended",
  "terminated",
  "cancelled",
  "fraud",
]);
export type ServiceStatus = typeof ServiceStatus.Type;

/** A service that its customer can use. */
export const RunningServiceStatus = ServiceStatus.pick(["active", "completed"]);
export const isRunningService = Schema.is(RunningServiceStatus);

/** A service for which more may be due. */
export const BilledServiceStatus = ServiceStatus.pick(["active", "suspended"]);
export const isBilledService = Schema.is(BilledServiceStatus);

/** A service that exists for its customer. */
export const LiveServiceStatus = ServiceStatus.pick([...RunningServiceStatus.literals, "suspended"]);
export const isLiveService = Schema.is(LiveServiceStatus);

/** A service that has not ended: it is live, or still to be set up. */
export const OpenServiceStatus = ServiceStatus.pick(["pending", ...LiveServiceStatus.literals]);
export const isOpenService = Schema.is(OpenServiceStatus);

/** The kinds of what waits for the staff. */
export const QueueKind = Schema.Literals([
  "Ticket",
  "Order",
  "Service",
  "Cancellation",
  "Invoice",
  "Domain",
  "Dispute",
  "Payout",
  "Quote",
  "Todo",
  "Failure",
]);
export type QueueKind = typeof QueueKind.Type;

export const CancelKind = Schema.Literals(["immediate", "end_of_period"]);
export type CancelKind = typeof CancelKind.Type;

/** Why a service ends: its customer wants that, it was not paid, it was misused or ordered by mistake, or it is not offered any more. */
export const EndCause = Schema.Literals(["wish", "unpaid", "abuse", "mistake", "discontinued", "other"]);
export type EndCause = typeof EndCause.Type;

/**
 * Why staff cancel an order: the company cannot provide it, its customer does not want it any more, it was ordered twice,
 * what the customer said of themselves is wrong or missing, or it was not paid.
 */
export const CancelReason = Schema.Literals(["unavailable", "wish", "duplicate", "details", "unpaid", "other"]);
export type CancelReason = typeof CancelReason.Type;

/** Why staff refuse an order. One for fraud is marked as that, and any other is cancelled. */
export const RefusalReason = Schema.Literals([...CancelReason.literals, "fraud"]);
export type RefusalReason = typeof RefusalReason.Type;

/** When a service gets another plan or term: once what that costs is paid, with its next renewal, or at once without charge. */
export const ChangeStart = Schema.Literals(["paid", "renewal", "now"]);
export type ChangeStart = typeof ChangeStart.Type;

/** Who can change a service to another product: its customer as well as staff, or staff alone. */
export const ExchangeBy = Schema.Literals(["customer", "staff"]);
export type ExchangeBy = typeof ExchangeBy.Type;

export const DomainKind = Schema.Literals(["register", "transfer"]);
export type DomainKind = typeof DomainKind.Type;

/** What customers see first when they have ordered: the order, its invoice, or the page where they pay. */
export const AfterOrder = Schema.Literals(["order", "invoice", "payment"]);

/**
 * In its `grace` period an expired domain can still be renewed like any other.
 * In `redemption` the registry is about to delete it, and wants more to give
 * it back.
 */
export const DomainStatus = Schema.Literals([
  "pending",
  "pending_registration",
  "pending_transfer",
  "active",
  "grace",
  "redemption",
  "expired",
  "cancelled",
  "transferred_away",
  "fraud",
]);
export type DomainStatus = typeof DomainStatus.Type;

/** A domain that the registrar was told to get, and that the registry has not given yet. */
export const ComingDomainStatus = DomainStatus.pick(["pending_registration", "pending_transfer"]);
export const isComingDomain = Schema.is(ComingDomainStatus);

/** A domain that exists for its customer and is therefore billed. */
export const LiveDomainStatus = DomainStatus.pick(["active", "grace", "redemption"]);
export const isLiveDomain = Schema.is(LiveDomainStatus);

/** A domain that has not ended: it is live, on its way, or still to be ordered. */
export const OpenDomainStatus = DomainStatus.pick([
  "pending",
  ...ComingDomainStatus.literals,
  ...LiveDomainStatus.literals,
]);
export const isOpenDomain = Schema.is(OpenDomainStatus);

/** What a domain can have beside its name, each for a price of its own. Their names are those of the abilities of registrars. */
export const DomainExtra = Schema.Literals(["idProtection", "records", "forwards"]);
export type DomainExtra = typeof DomainExtra.Type;

/** What draws attention to an extension in the store. */
export const ExtensionLabel = Schema.Literals(["hot", "new", "sale"]);
export type ExtensionLabel = typeof ExtensionLabel.Type;

/** A `pending` one waits for its payment. */
export const ExtraStatus = Schema.Literals(["pending", "active", "ended"]);
export type ExtraStatus = typeof ExtraStatus.Type;

/** The statuses that wsctl gives to tickets by itself. An operator can have more. */
export const UsualTicketStatus = Schema.Literals(["open", "customer_reply", "answered", "closed"]);
export type UsualTicketStatus = typeof UsualTicketStatus.Type;

/**
 * What a status says about a ticket: the next word is with the staff, nobody
 * has to do anything for now, the next word is with the side that asked and
 * the ticket closes if it never comes, or the matter is done.
 */
export const TicketMeaning = Schema.Literals(["waiting", "held", "resting", "done"]);
export type TicketMeaning = typeof TicketMeaning.Type;

/** The statuses that wsctl gives to projects by itself: a new one is open, and the other one says that it is done. */
export const UsualProjectStatus = Schema.Literals(["open", "done"]);
export type UsualProjectStatus = typeof UsualProjectStatus.Type;

/** What the status of a project says: work goes on, or it is over, as it was finished or given up. */
export const ProjectMeaning = Schema.Literals(["open", "done"]);
export type ProjectMeaning = typeof ProjectMeaning.Type;

/** What customers can see of their projects besides how they stand. */
export const ProjectPart = Schema.Literals(["tasks", "time", "files", "messages"]);
export type ProjectPart = typeof ProjectPart.Type;

/** How a task of a project stands: nobody has begun, somebody works on it, the customer has to say something, or it is done. */
export const TaskState = Schema.Literals(["open", "begun", "waiting", "done"]);
export type TaskState = typeof TaskState.Type;

/** What staff can change about a project, as its log names it. */
export const ProjectField = Schema.Literals([
  "title",
  "customer",
  "status",
  "assignee",
  "startsOn",
  "dueOn",
  "service",
  "draft",
  "terms",
  "price",
  "rate",
  "invoicing",
  "hours",
  "shown",
]);
export type ProjectField = typeof ProjectField.Type;

/** Whether what staff bill while they work on something else is invoiced at once, with the next invoice, or when they decide. */
export const Invoicing = Schema.Literals(["now", "next", "held"]);
export type Invoicing = typeof Invoicing.Type;

/** When the price of a project is invoiced: as soon as it is done, or like anything else that staff bill. */
export const PriceInvoicing = Schema.Literals(["done", ...Invoicing.literals]);
export type PriceInvoicing = typeof PriceInvoicing.Type;

/** Until when something planned for a ticket shall happen: in any case, or only if nobody writes or does anything before. */
export const PlanLimit = Schema.Literals(["always", "until_reply", "until_change"]);
export type PlanLimit = typeof PlanLimit.Type;

export const PlanState = Schema.Literals(["planned", "done", "dropped", "failed"]);
export type PlanState = typeof PlanState.Type;

export const Priority = Schema.Literals(["low", "medium", "high"]);
export type Priority = typeof Priority.Type;

/** What staff can change about a ticket, as its log names it. */
export const TicketField = Schema.Literals([
  "requester",
  "subject",
  "department",
  "status",
  "priority",
  "assignee",
  "service",
  "copies",
  "pinned",
  "tags",
  "closedBy",
]);
export type TicketField = typeof TicketField.Type;

/** Who may close a ticket. Staff always may. */
export const Closers = Schema.Literals(["requester", "staff"]);
export type Closers = typeof Closers.Type;

/** How a message was written: with the marks of Markdown, or in a mail, where they mean nothing. */
export const Notation = Schema.Literals(["markdown", "plain"]);
export type Notation = typeof Notation.Type;

/** Where someone wants to be once they have answered a ticket. */
export const AfterAnswer = Schema.Literals(["stay", "list", "next"]);
export type AfterAnswer = typeof AfterAnswer.Type;

/** How somebody goes through what waits: as a list alone, or with the entry that they are at beside it. */
export const QueueLook = Schema.Literals(["list", "beside"]);
export type QueueLook = typeof QueueLook.Type;

/** How a ticket came: from the pages, by mail, on the telephone, from staff, or from wsctl for something to do by hand. */
export const TicketSource = Schema.Literals(["web", "mail", "phone", "staff", "system"]);
export type TicketSource = typeof TicketSource.Type;

export const ReplyAuthor = Schema.Literals(["staff", "customer", "guest"]);
export type ReplyAuthor = typeof ReplyAuthor.Type;

/** Who sees something that the operator publishes: everyone, whoever is signed in, or only staff. */
export const Readers = Schema.Literals(["everyone", "customers", "nobody"]);
export type Readers = typeof Readers.Type;

/** Where readers come across news: in the list of all news, on the first page, and in their feed reader. */
export const NewsPlace = Schema.Literals(["page", "home", "feed"]);
export type NewsPlace = typeof NewsPlace.Type;

/** What readers get of an article while the original says something else than its translation into their language. */
export const OutdatedText = Schema.Literals(["translation", "original"]);
export type OutdatedText = typeof OutdatedText.Type;

/** Whether somebody is among the readers. */
export const mayRead = (readers: Readers, isSignedIn: boolean): boolean =>
  readers === "everyone" || (readers === "customers" && isSignedIn);

/** What customers use a server for, and what can fail there by itself. */
export const ServerPart = Schema.Literals(["web", "mail", "ftp", "panel", "dns", "network", "backups"]);
export type ServerPart = typeof ServerPart.Type;

/** Those that wsctl can ask whether they answer. */
export const ServerCheck = ServerPart.pick(["web", "mail", "ftp"]);
export type ServerCheck = typeof ServerCheck.Type;

export const IssueKind = Schema.Literals(["outage", "maintenance", "other"]);
export type IssueKind = typeof IssueKind.Type;

export const IssueStatus = Schema.Literals([
  "reported",
  "investigating",
  // Its cause is known.
  "identified",
  "in_progress",
  "scheduled",
  "resolved",
]);
export type IssueStatus = typeof IssueStatus.Type;

/** The colours by which staff recognise groups of customers. */
export const Hue = Schema.Literals(["red", "orange", "yellow", "green", "teal", "blue", "violet", "pink"]);
export type Hue = typeof Hue.Type;

/** What a message is about. Contacts choose by kind what they get copies of. */
export const MailKind = Schema.Literals([
  "general",
  "signIn",
  "invoice",
  "product",
  "domain",
  "support",
  "network",
  "affiliate",
  "staff",
]);
export type MailKind = typeof MailKind.Type;

/** The kinds of mail about an account. Those about how someone signs in go to that person, and to nobody else. */
export const AccountMailKind = MailKind.pick([
  "general",
  "invoice",
  "product",
  "domain",
  "support",
  "network",
  "affiliate",
]);
export type AccountMailKind = typeof AccountMailKind.Type;

/** The kinds of mail that somebody finds in an account: those about it, and those about how they sign in themselves. */
export const OwnMailKind = MailKind.pick([...AccountMailKind.literals, "signIn"]);
export type OwnMailKind = typeof OwnMailKind.Type;

/** How many mails with news and offers somebody wants. */
export const NewsChoice = Schema.Literals(["all", "quarterly", "none"]);
export type NewsChoice = typeof NewsChoice.Type;

/** Who sees a file of an account: only staff, or the customer as well, who may have to sign it. */
export const FileStanding = Schema.Literals(["internal", "shared", "to_sign", "signed"]);
export type FileStanding = typeof FileStanding.Type;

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

/** What the log tells apart of what customers say about themselves. The answers to custom fields count as one. */
export const ProfilePart = Schema.Literals([
  ...LockableField.literals,
  "language",
  "timeZone",
  "currency",
  "gateway",
  "answers",
]);
export type ProfilePart = typeof ProfilePart.Type;

/**
 * What became of a mail that came in. One that is `held` waits in a ticket for
 * the staff, as its sender has no part there. One that is `ignored` is of no
 * use, and the sender of a `refused` one should know that nobody reads it.
 */
export const MailOutcome = Schema.Literals(["opened", "answered", "held", "ignored", "refused"]);
export type MailOutcome = typeof MailOutcome.Type;

/** Why a mail is of no use. */
export const IgnoredMail = Schema.Literals(["automatic", "returned", "own", "filtered", "too_many", "dismissed"]);
export type IgnoredMail = typeof IgnoredMail.Type;

/** Why a mail is not accepted. */
export const RefusedMail = Schema.Literals([
  "unreadable",
  "too_large",
  "no_sender",
  "empty",
  "no_department",
  "customers_only",
  "replies_only",
  "ticket_closed",
]);
export type RefusedMail = typeof RefusedMail.Type;

/** What tells that a mail is not wanted: who sends it, or words in it. The marks of programs against spam begin a subject. */
export const MailFilterKind = Schema.Literals(["sender", "subject_start", "subject", "text"]);
export type MailFilterKind = typeof MailFilterKind.Type;

/** How administrators have mails about something: each at once, or all of a day in one. */
export const NoticeWay = Schema.Literals(["now", "digest"]);
export type NoticeWay = typeof NoticeWay.Type;

const way = Schema.optionalKey(NoticeWay);

/** What an administrator has mails about, and how. About what is not named there are none. */
export const NoticeWays = Schema.Struct({
  tickets: way,
  orders: way,
  cancellations: way,
  customers: way,
  failures: way,
  mails: way,
  servers: way,
  todos: way,
  summary: way,
  security: way,
  domains: way,
  disputes: way,
  einvoices: way,
});
export type NoticeWays = typeof NoticeWays.Type;

/** What administrators can have mails about. */
export const StaffNotice = Schema.Literals(Struct.keys(NoticeWays.fields));
export type StaffNotice = typeof StaffNotice.Type;

/** At which hour of their own day administrators have what was gathered for them: before the work, or after it. */
export const DigestHour = Schema.Literals([7, 18]);
export type DigestHour = typeof DigestHour.Type;

/** What someone is told about how they sign in, in case that somebody else did it. */
export const SignInChange = Schema.Literals([
  "password",
  "password_removed",
  "mail_codes_on",
  "mail_codes_off",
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
  "let_in",
  "notices",
]);
export type SignInChange = typeof SignInChange.Type;

/** With what somebody has shown who they are. A mail had a code or a link in it, and a link alone is one from another site of the operator. */
export const SignInWay = Schema.Literals([
  "password",
  "passkey",
  "service",
  "mail",
  "link",
  "totp",
  "recovery_code",
  "let_in",
]);
export type SignInWay = typeof SignInWay.Type;

/** What can be guessed, and was wrong. */
export const Guessed = Schema.Literals(["password", "mail_code", "second_step"]);
export type Guessed = typeof Guessed.Type;

/** What someone can have mails about, or not, that concerns how they sign in. */
export const SignInNotice = Schema.Literals(["new_browser", "change", "wrong_tries"]);
export type SignInNotice = typeof SignInNotice.Type;

/** Who did something, for the audit log. */
export const ActorKind = Schema.Literals(["system", "admin", "customer", "gateway", "mail"]);
export type ActorKind = typeof ActorKind.Type;

/** What comes next in a sign-in that is under way. */
export const SignInStage = Schema.Literals(["code", "second_step", "new_password", "new_account"]);
export type SignInStage = typeof SignInStage.Type;

/** What somebody wants with a code from a mail: to get in, to choose a new password, or to make an account. */
export const CodePurpose = Schema.Literals(["sign_in", "password", "account"]);
export type CodePurpose = typeof CodePurpose.Type;

export const TokenPurpose = Schema.Literals([
  "reset",
  "verify",
  "enter",
  "totp",
  "passkey",
  "keep",
  "restore",
  "recovery_codes",
  "phone",
]);
export type TokenPurpose = typeof TokenPurpose.Type;
