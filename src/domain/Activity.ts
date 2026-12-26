/**
 * What happened, as the log keeps it. An entry is data and not a sentence, so
 * that everyone reads the log in their own language.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { CampaignStatus } from "./Campaigns.ts";
import { DataPart } from "./CustomerData.ts";
import { PostponableTask } from "./DailySchedule.ts";
import { SomeTasks } from "./DailyWork.ts";
import { DisputeState } from "./Disputes.ts";
import { HoldKind } from "./Hold.ts";
import {
  ArticleId,
  BillableId,
  BooksHandoverId,
  CustomerId,
  DepartmentId,
  DomainId,
  FailureId,
  InvoiceId,
  NetworkIssueId,
  OrderId,
  ProductId,
  ProjectId,
  QuoteId,
  ServerId,
  ServiceId,
  TicketId,
  TodoId,
  TransactionId,
} from "./Ids.ts";
import { Task } from "./Job.ts";
import { Language } from "./Language.ts";
import { Matter, Related } from "./Matter.ts";
import { Purpose } from "./Message.ts";
import { MachineAction } from "./Modules.ts";
import { Money } from "./Money.ts";
import { FailureCause } from "./Payments.ts";
import { AccountEnding, PayoutSource } from "./Payouts.ts";
import { DeliveryState } from "./Peppol.ts";
import { Need } from "./Permission.ts";
import { Rate } from "./Rate.ts";
import { Device } from "./Sessions.ts";
import { BackupTime } from "./SiteBackups.ts";
import { Span } from "./Spans.ts";
import { StatementRhythm } from "./Statements.ts";
import { FileKind } from "./Stores.ts";
import { Term } from "./Terms.ts";
import { CountryCode, HostName } from "./Text.ts";
import {
  CancelReason,
  ContactPermission,
  CorrectionKind,
  CustomerStatus,
  DocumentKind,
  DomainExtra,
  Guessed,
  IssueStatus,
  NewsChoice,
  PlanState,
  ProfilePart,
  ProjectField,
  QueueKind,
  ServerCheck,
  SignInNotice,
  SignInWay,
  TicketField,
} from "./Vocabulary.ts";
import { ZoneChange } from "./Zone.ts";

/** What is done to the account of a service at its panel, including what its module offers for machines. */
export const ServiceAction = Schema.Literals([
  "create",
  "suspend",
  "unsuspend",
  "terminate",
  "change",
  "password",
  "login",
  ...MachineAction.literals,
]);
export type ServiceAction = typeof ServiceAction.Type;

/** What staff do by hand for a service whose product has no panel. */
export const HandAction = ServiceAction.pick(["create", "suspend", "unsuspend", "terminate", "change"]);
export type HandAction = typeof HandAction.Type;

/** What is done to a domain at its registrar. */
export const DomainAction = Schema.Literals([
  "register",
  "transfer",
  "renew",
  "sync",
  "nameservers",
  "lock",
  "unlock",
  "authCode",
  "contacts",
  "verification",
  "records",
  "forwards",
  "idProtection",
  "hosts",
  "sign",
  "unsign",
  "release",
  "removal",
]);
export type DomainAction = typeof DomainAction.Type;

/** What staff keep in lists and edit there. */
export const RecordKind = Schema.Literals([
  "accessPoint",
  "admin",
  "affiliate",
  "announcement",
  "apiKey",
  "article",
  "block",
  "trustedNetwork",
  "identity_provider",
  "captcha",
  "application",
  "authority",
  "calendarEvent",
  "campaign",
  "cannedReply",
  "category",
  "contact",
  "currency",
  "customer",
  "customerGroup",
  "department",
  "dispatch",
  "extensionCategory",
  "field",
  "download",
  "export",
  "followUp",
  "gateway",
  "hook",
  "domain",
  "mailAccount",
  "mailFilter",
  "networkIssue",
  "optionGroup",
  "order",
  "picture",
  "plugin",
  "product",
  "productGroup",
  "projectStatus",
  "promotion",
  "quote",
  "registrar",
  "role",
  "savedView",
  "server",
  "serverGroup",
  "service",
  "settings",
  "staffNote",
  "store",
  "taskList",
  "taxRule",
  "template",
  "ticketRule",
  "ticketStatus",
  "tld",
  "user",
]);
export type RecordKind = typeof RecordKind.Type;

const Text = Schema.String;
const Invoice = { invoiceId: InvoiceId, invoice: Text };
/** Some invoices at once, each of which has the entry in its history. */
const Several = { matters: Schema.Array(Related), invoices: Text };
/** Work or anything else that staff want to be paid for, by its description. */
const Billable = { billableId: BillableId, billable: Text };
/** Some money, as the books name it. */
const Movement = { transactionId: TransactionId, reference: Text };
/** Money that goes back or is taken out of the books, and the entry that does it. */
const Returning = { ...Movement, byId: TransactionId };
/** A dispute, and the payment that it is about. */
const Dispute = { transactionId: TransactionId, reference: Text };
const Order = { orderId: OrderId, order: Text };
const Service = { serviceId: ServiceId, service: Text };
const Domain = { domainId: DomainId, domain: HostName };
const Repricing = { of: Schema.Literals(["Services", "Domains"]), count: Schema.Int, day: CalendarDate };
const Ticket = { ticketId: TicketId, ticket: Text };
const Fee = { ...Ticket, description: Text, amount: Money };
const Project = { projectId: ProjectId, project: Text };
const Server = { serverId: ServerId, name: Text };
/** A task of a project, by its title. `task` names the work of a job. */
const OfTask = { ...Project, projectTask: Text };

/** What a part of a ticket said before and says now, in the language of the operator. Nothing means that there was none. */
export const TicketChange = Schema.Struct({
  field: TicketField,
  from: Schema.NullOr(Text),
  to: Schema.NullOr(Text),
});
export type TicketChange = typeof TicketChange.Type;

/** What a part of a project said before and says now, in the language of the operator. Nothing means that there was none. */
export const ProjectChange = Schema.Struct({
  field: ProjectField,
  from: Schema.NullOr(Text),
  to: Schema.NullOr(Text),
});
export type ProjectChange = typeof ProjectChange.Type;

/** Something that waits for the staff, by what they know it by. */
/** The record that it is about is named, so that the history of that has it too. */
const Todo = { todoId: TodoId, todo: Text, about: Schema.NullOr(Related) };
const work = { kind: QueueKind, about: Schema.NullOr(Matter), subject: Text };

export const Activity = Schema.TaggedUnion({
  /** A draft has no number yet. */
  DraftCreated: { invoiceId: InvoiceId, total: Money },
  DraftEdited: { invoiceId: InvoiceId },
  DraftCancelled: { invoiceId: InvoiceId },
  InvoiceCreated: { ...Invoice, total: Money },
  InvoiceIssued: Invoice,
  InvoiceEdited: Invoice,
  InvoiceReduced: Invoice,
  InvoiceCancelled: Invoice,
  /** A draft was deleted. As it had no number, it never was in the books. */
  DraftDeleted: { total: Money },
  InvoiceDeferred: { ...Invoice, due: CalendarDate },
  /** Its customer gets the invoice or its receipt by mail once more. */
  InvoiceResent: Invoice,
  /** Empty if it may be paid in any way. */
  InvoiceWayChosen: { ...Invoice, gateway: Text },
  InvoiceReplaced: { ...Invoice, by: Text },
  /** It is left alone for now. */
  InvoiceHeld: { ...Invoice, hold: HoldKind },
  InvoiceReleased: Invoice,
  /** It was paid, and something is to be paid again. */
  InvoiceReopened: Invoice,
  CreditNoteIssued: { ...Invoice, note: Text, total: Money },
  DebitNoteIssued: { ...Invoice, note: Text, total: Money },
  InvoicePaid: Invoice,
  LateFeeAdded: { ...Invoice, fee: Money },
  PaymentReceived: { ...Invoice, ...Movement, amount: Money, gateway: Text },
  PaymentRefunded: { ...Invoice, ...Returning, amount: Money },
  /** It was taken out of the books, as it never was one. */
  PaymentStruck: { ...Invoice, ...Returning, amount: Money },
  PaymentCredited: { ...Invoice, ...Movement, amount: Money },
  /** Money that no invoice got. */
  MoneyReceived: { ...Movement, amount: Money, gateway: Text },
  MoneyPaidOut: { ...Movement, amount: Money, gateway: Text },
  MoneyReturned: { ...Returning, amount: Money },
  MoneyStruck: { ...Returning, amount: Money },
  TransactionEdited: Movement,
  /** A file of a bank was read in, and so many payments in it were not known yet. */
  BankStatementRead: { account: Text, count: Schema.Int },
  /** Payments at a bank are from no customer. */
  BankEntriesIgnored: { count: Schema.Int },
  /** They are to be matched after all. */
  BankEntriesReopened: { count: Schema.Int },
  /** Several invoices can be paid at once. */
  InvoicesGathered: { invoices: Text, amount: Money },
  /** Somebody else can pay some invoices with a link, which was sent to nobody if there is no recipient. */
  PaymentLinkMade: { ...Several, amount: Money, recipient: Schema.NullOr(Text), until: CalendarDate },
  PaymentLinkWithdrawn: { ...Several, recipient: Schema.NullOr(Text) },
  MethodLinkSent: { recipient: Text, until: CalendarDate },
  MethodLinkWithdrawn: { recipient: Text },
  PaymentReminded: { invoices: Text, amount: Money },
  /** Somebody went on to pay at a provider, which tells later what came of it. */
  PaymentBegun: { ...Invoice, gateway: Text, amount: Money },
  /** What was tried at a provider did not go through, as it says itself. */
  PaymentFailed: { ...Invoice, gateway: Text, reason: Text, cause: Schema.NullOr(FailureCause) },
  /** The kept payment method has its name. A bank debit that failed later than it was made has none. */
  ChargeFailed: {
    ...Invoice,
    gateway: Text,
    method: Text,
    amount: Money,
    reason: Text,
    cause: Schema.NullOr(FailureCause),
  },
  /**
   * A refund that the provider took has failed after all. What was booked for it stays. The provider's reference of the
   * refund tells one failure that it repeats from another.
   */
  RefundFailed: { transactionId: TransactionId, gateway: Text, payment: Text, refund: Text, reason: Text },
  /** It was waited for, and did not arrive in time. */
  PaymentMissing: Invoice,
  CreditAdjusted: { amount: Money, note: Text },
  StatementSent: { span: Span },
  /** The customer gets statements for each month or quarter from now on, or none any more. */
  StatementSendingChosen: { every: Schema.NullOr(StatementRhythm) },
  /** Staff took what is kept about the customer as a file. */
  CustomerDataExported: { parts: Schema.Array(DataPart) },
  PayMethodKept: { label: Text },
  /** They are charged in this order from now on. */
  PayMethodsArranged: { methods: Schema.Array(Text) },
  /** How invoices are charged by themselves: whether, up to which amount, with which notice, and what follows a decline. */
  ChargingChosen: {},
  PayMethodRemoved: { label: Text },
  /** Its name, its end or the address of its bills, or what its processor knows of it. */
  PayMethodChanged: { label: Text },
  /** Its processor can charge it no more, such as a bank account whose mandate was revoked. */
  PayMethodLapsed: { label: Text },
  DisputeOpened: { ...Dispute, payment: Text, amount: Money },
  DisputeChanged: { ...Dispute, state: DisputeState },
  /** The invoice, or one of its credit and debit notes, went on through Peppol. */
  DeliveryChanged: {
    ...Invoice,
    correction: Schema.NullOr(Schema.Struct({ kind: CorrectionKind, number: Text })),
    state: DeliveryState,
  },
  /** Evidence was written down. Until it is submitted, it can still change. */
  DisputeAnswered: { ...Dispute, isSubmitted: Schema.Boolean },
  DisputeAccepted: Dispute,

  OrderPlaced: Order,
  OrderAccepted: Order,
  /** Without a cause, nobody said one: the customer did it, or nobody has paid. */
  OrderCancelled: { ...Order, cause: Schema.optionalKey(CancelReason) },
  OrderMarkedFraud: Order,
  OrderReopened: Order,
  /** The customer has changed what they say about it. */
  OrderNoted: Order,
  OrderLabelled: { ...Order, label: Schema.NullOr(Text) },
  /** All labels that orders can have from now on, in their order. */
  OrderLabelsSaved: { labels: Schema.Array(Text) },
  OrderReferred: { ...Order, affiliate: Text },
  OrderNotReferred: Order,
  OrderCredited: { ...Invoice, order: Text, amount: Money },

  ServiceEdited: Service,
  /** Somebody looked up its password: staff, or whoever has it. */
  ServicePasswordShown: Service,
  /** Staff looked up a password that was filled in for a custom field of a service, a ticket or, further below, an account. */
  ServiceFieldPasswordShown: { ...Service, field: Text },
  ServiceActed: { ...Service, action: ServiceAction },
  /** Somebody outside the account is asked whether its mail may be forwarded to them, and what they said. */
  ForwardConsentAsked: { to: Text },
  ForwardConsentGiven: { by: Text },
  ForwardConsentDeclined: { by: Text },
  /** Somebody else gets into the panel of a website for a while, by a link that was mailed to them. */
  PassGiven: { ...Service, to: Text, until: Schema.DateTimeUtc },
  PassWithdrawn: { ...Service, to: Text },
  /** Somebody signed in to the panel with the link that was mailed to this address. */
  PassUsed: { ...Service, by: Text },
  /** A mailbox was made at the panel of a service. */
  MailboxMade: { ...Service, address: Text },
  /** A mailbox got another password, or more or less space. */
  MailboxChanged: { ...Service, address: Text },
  /** A mailbox was deleted with all that was in it. */
  MailboxRemoved: { ...Service, address: Text },
  /** Other addresses of the domain of a service are forwarded at its panel. */
  SiteForwardsChanged: Service,
  SiteBackupOrdered: Service,
  SiteBackupFailed: Service,
  SiteRestoreOrdered: { ...Service, madeAt: BackupTime },
  SiteRestored: { ...Service, madeAt: BackupTime },
  SiteRestoreFailed: { ...Service, madeAt: BackupTime },
  /** Something else becomes of mail to an address of the domain of a service that nobody has. */
  UnmatchedMailChanged: Service,
  /** An address of a machine leads back to another name. Without one, it is the name that it had at first. */
  AddressNamed: { ...Service, address: Text, name: Schema.NullOr(Text) },
  CancellationRequested: { ...Service, endsOn: CalendarDate },
  CancellationDismissed: Service,
  /** Without a limit it was lifted. */
  UsageLimitSet: { ...Service, limit: Schema.NullOr(Money) },
  /** Somebody else than its panel has told what it uses. */
  UsageReported: Service,
  DueDayMoved: { ...Service, due: CalendarDate },
  UpgradeApplied: Service,
  /** A change comes with the renewal on that day. */
  ChangePlanned: { ...Service, startsOn: CalendarDate },
  ChangeWithdrawn: Service,
  /** It was made for an account that its server had already. */
  ServiceTakenOver: Service,
  /** It has ended, as its server had no account for it any more. */
  ServiceLost: Service,
  /** It says what its server says of its account. */
  ServiceCorrected: Service,
  ServiceEntered: Service,
  /** Another customer has it now. The names are those of the two. */
  ServiceHandedOver: { ...Service, from: Text, to: Text },
  /** How many services or domains of one customer cost something else from a day on, or will not after all. */
  PricesChanged: Repricing,
  PriceChangeWithdrawn: Repricing,

  DomainEdited: Domain,
  DomainActed: { ...Domain, action: DomainAction },
  /** The records tell what a domain had before, so that it can be had again. */
  ZoneChanged: { ...Domain, ...ZoneChange.fields },
  /** Its transfer can begin, or begin again after it came to nothing. */
  TransferPrepared: Domain,
  DomainEntered: Domain,
  DomainHandedOver: { ...Domain, from: Text, to: Text },
  /** Its customer offers it to an address, takes that back, or hears that nobody there wants it. */
  DomainOffered: { ...Domain, to: Text, until: CalendarDate },
  DomainOfferWithdrawn: { ...Domain, to: Text },
  DomainOfferDeclined: { ...Domain, to: Text },
  AutoRenewChanged: { ...Domain, on: Schema.Boolean },
  DomainExtraOrdered: { ...Domain, extra: DomainExtra },
  DomainExtraEnded: { ...Domain, extra: DomainExtra, endsOn: CalendarDate },
  /** So many domains were found at their registrars otherwise than they are recorded, since that was said last. */
  DomainsDiffer: { domains: Schema.Int },

  AffiliateJoined: {},
  CommissionPaid: { amount: Money },
  CommissionApproved: { amount: Money },
  CommissionReversed: { amount: Money },
  /** Staff have paid it by themselves. */
  CommissionSettled: { amount: Money, reference: Text },
  AffiliateCodeChanged: { from: Text, to: Text },

  /** The customer wants to have money on a bank account. */
  PayoutRequested: { kind: PayoutSource, amount: Money, account: AccountEnding },
  PayoutWithdrawn: { amount: Money },
  PayoutDeclined: { amount: Money, reason: Text },

  BillableAdded: Billable,
  /** With what it costs each time, if that is something else now. */
  BillableEdited: { ...Billable, cost: Schema.NullOr(Schema.Struct({ before: Money, after: Money })) },
  /** It is not invoiced any more, although it was to be. */
  BillableStopped: Billable,
  BillableDeleted: Billable,

  QuoteDelivered: { quoteId: QuoteId, quote: Text },
  /** The customer has made it of their cart, for somebody at an address or for the owner of the account. */
  QuoteMade: { quoteId: QuoteId, quote: Text, recipient: Schema.NullOr(Text), until: CalendarDate },
  /** A customer or staff have written to the other side about it. */
  QuoteMessaged: { quoteId: QuoteId, quote: Text },
  QuoteChangeRequested: { quoteId: QuoteId, quote: Text },
  QuoteRenewalRequested: { quoteId: QuoteId, quote: Text },
  QuoteAccepted: { quoteId: QuoteId, quote: Text, ...Invoice },
  QuoteDeclined: { quoteId: QuoteId, quote: Text },
  QuoteHeld: { quoteId: QuoteId, quote: Text },
  QuoteWithdrawn: { quoteId: QuoteId, quote: Text },

  TicketOpened: Ticket,
  TicketReplied: Ticket,
  /** Staff wrote something that only staff see. */
  TicketNoted: Ticket,
  /** Staff billed the customer for something while they answered. It became a billable item. */
  TicketBilled: { ...Ticket, description: Text, amount: Money },
  /** Paid work was proposed to the customer in a ticket, and what became of that. */
  TicketFeeProposed: Fee,
  TicketFeeAccepted: Fee,
  TicketFeeDeclined: Fee,
  TicketFeeWithdrawn: Fee,
  /** Staff let a mail in whose sender had no part in the ticket, or did without it. */
  TicketMailAdmitted: { ...Ticket, sender: Text },
  TicketMailDismissed: { ...Ticket, sender: Text },
  /** With the department that it is in now, if it was moved. */
  TicketEdited: { ...Ticket, changes: Schema.Array(TicketChange), departmentId: Schema.NullOr(DepartmentId) },
  /** The names of the custom fields that are different now, in the language of the operator. */
  TicketFieldsChanged: { ...Ticket, fields: Schema.Array(Text) },
  TicketFieldPasswordShown: { ...Ticket, field: Text },
  /** A guest has asked for a new link to it. */
  TicketLinkSent: Ticket,
  /** Tickets of a guest went to the account of whoever has shown that the address is theirs. */
  TicketsClaimed: { tickets: Schema.Array(Text) },
  TicketClosed: Ticket,
  TicketReopened: Ticket,
  /** Whoever asked has said how good the help was. */
  TicketJudged: Ticket,
  TicketDeleted: Ticket,
  /** Other tickets became a part of this one. */
  TicketsMerged: { ...Ticket, merged: Schema.Array(Text) },
  /** Some of its messages became a ticket of their own. */
  TicketSplit: { ...Ticket, into: Text },
  /** Words were blacked out in it. Which ones is not said. */
  TicketRedacted: Ticket,
  TicketMessageDeleted: Ticket,
  /** A rule of the operator has done something with it. */
  TicketRuled: { ...Ticket, rule: Text },
  TicketPlanned: Ticket,
  /** Something planned was done, or will not be any more. */
  TicketPlanSettled: { ...Ticket, state: PlanState.pick(["done", "dropped", "failed"]) },

  ProjectCreated: Project,
  ProjectEdited: { ...Project, changes: Schema.Array(ProjectChange) },
  /** A customer has accepted that so much may be billed for it. */
  ProjectAgreed: { ...Project, amount: Money },
  /** The price for all of it was billed. */
  ProjectPriceBilled: { ...Project, amount: Money },
  ProjectDeleted: Project,
  TaskAdded: OfTask,
  TaskEdited: OfTask,
  TaskDone: OfTask,
  TaskReopened: OfTask,
  TaskRemoved: OfTask,
  TasksArranged: Project,
  /** The tasks of a list that the operator keeps were added. */
  TaskListTaken: { ...Project, list: Text },
  TimerStarted: Project,
  TimerStopped: { ...Project, minutes: Schema.Int },
  TimeEntered: { ...Project, minutes: Schema.Int },
  TimeEdited: Project,
  TimeRemoved: Project,
  /** Time became billable items. */
  TimeBilled: { ...Project, minutes: Schema.Int, amount: Money },
  ProjectFileAdded: { ...Project, file: Text },
  ProjectFileRemoved: { ...Project, file: Text },
  /** Staff wrote something that only staff see, or to the customer. */
  ProjectNoted: Project,
  ProjectMessaged: Project,
  /** The customer has written. */
  ProjectAnswered: Project,
  /** The customer has confirmed a task of theirs, or has given it back. */
  TaskConfirmed: OfTask,
  TaskReturned: OfTask,
  ProjectTicketLinked: { ...Project, ticket: Text },
  ProjectTicketUnlinked: { ...Project, ticket: Text },
  ProjectInvoiceLinked: { ...Project, invoice: Text },
  ProjectInvoiceUnlinked: { ...Project, invoice: Text },

  /** What staff wrote to one customer or to several. */
  /** `purpose` is the message of wsctl that was sent, or what a mail that somebody wrote is about. */
  MessageSent: { subject: Text, purpose: Purpose, customers: Schema.Int },
  /** A campaign begins, rests, goes on or ends. */
  CampaignMoved: { name: Text, status: CampaignStatus },

  AccountCreated: {},
  /** Its unpaid invoices and pending orders were cancelled. */
  AccountClosed: {},
  /** Staff have said when it closes and when its customer is erased. What goes on in it by itself has got an end by that. */
  ClosurePlanned: { closesOn: CalendarDate, erasesOn: Schema.NullOr(CalendarDate) },
  /** It does not close on the day that was told before. */
  ClosureWithdrawn: {},
  /** The day on which the customer of an account that has closed is erased is another one, or there is none any more. */
  ErasurePlanned: { day: Schema.NullOr(CalendarDate) },
  /** Everything that told of its customer is gone. What the books keep stays with the account, which nobody sees as a customer. */
  CustomerErased: {},
  /** Another account became part of this one, and is no more. Programs know it by its ID. */
  CustomersMerged: { from: Text, fromId: CustomerId },
  /** It was one account with another one for some days, and both are there again. Each of them has this in its log. */
  CustomersSplit: { from: Text, fromId: CustomerId },
  /** Staff have said that another account belongs to somebody else, although something of the two is alike. */
  DuplicateIgnored: { otherId: CustomerId },
  /** Staff list the two as possible duplicates again. */
  DuplicateRestored: { otherId: CustomerId },
  /** Staff, the daily work or an order has changed whether the customer counts as one that is there. */
  AccountMarked: { status: CustomerStatus.pick(["active", "inactive"]) },
  /** Someone who can get into several accounts went on in this one. */
  AccountEntered: {},
  /** Someone has followed an invitation into the account. */
  AccountJoined: {},
  AccountLeft: {},
  /** Somebody did not want to come into the account. */
  InvitationDeclined: { name: Text },
  /** Somebody asked for a new link, as they came when the time of the one before was over. */
  InvitationWanted: { name: Text },
  /** A member asked to do more in the account. */
  PermissionsRequested: { name: Text, permissions: Schema.Array(ContactPermission) },
  /** Somebody let them do it, until then or from now on. */
  PermissionsGranted: {
    name: Text,
    permissions: Schema.Array(ContactPermission),
    until: Schema.NullOr(Schema.DateTimeUtc),
  },
  PermissionsDeclined: { name: Text },
  /** What a member could do for a while was ended before its time. */
  PermissionsEnded: { name: Text },
  /** The owner wants to give the account to a member, who has until that day to accept. */
  AccountOffered: { name: Text, until: CalendarDate },
  /** The owner did not want that any more. */
  OfferWithdrawn: { name: Text },
  /** The member did not want it. */
  OfferDeclined: { name: Text },
  /** The account belongs to somebody else from now on. */
  OwnerChanged: { owner: Text },
  /** What of it is different now, where the log tells that apart. */
  ProfileChanged: { parts: Schema.optionalKey(Schema.Array(ProfilePart)) },
  /** Staff agreed something with the customer apart from all others, or it does not hold any more. */
  TermChanged: { term: Term, on: Schema.Boolean },
  /** Staff put the customer into a group, or took them out of the one that they were in. */
  GroupChanged: { group: Schema.NullOr(Text) },
  FieldPasswordShown: { field: Text },
  /** Staff noted something about the customer for each other. A sticky note is in sight wherever the customer is. */
  NoteAdded: { sticky: Schema.Boolean },
  NoteEdited: { sticky: Schema.Boolean },
  NoteRemoved: {},
  /** Staff keep a file with the account. The customer sees those that are shared. */
  AccountFileAdded: { title: Text, shared: Schema.Boolean },
  AccountFileChanged: { title: Text, shared: Schema.Boolean },
  AccountFileRemoved: { title: Text },
  /** Invoices are written to a contact from now on, or to the customer again. */
  PayerChanged: { payer: Schema.NullOr(Text) },
  MailsChosen: {},
  /** The customer decided whether new invoices take what they can from the credit. */
  CreditUseChosen: { isAutomatic: Schema.Boolean },
  /** How invoices, credit notes and debit notes arrive. */
  ReceivingChosen: {},
  /** They want news and offers, and how many mails with them, as these words of the operator asked them, or those of wsctl. */
  ConsentGiven: { choice: NewsChoice.pick(["all", "quarterly"]), words: Schema.NullOr(Text) },
  ConsentWithdrawn: {},
  EmailChanged: { email: Text },
  /** Somebody wants to sign in with another address, and has not shown yet that it is theirs. */
  EmailChangeRequested: { email: Text },
  /** Whoever reads the mails at the address before has taken the change back. */
  EmailRestored: { email: Text },
  EmailVerified: {},
  /** What an authority said about the number of the customer. */
  TaxIdConfirmed: { taxId: Text },
  TaxIdUnknown: { taxId: Text },
  PasswordChanged: {},
  PasswordRemoved: {},
  MailCodesAllowed: {},
  MailCodesForbidden: {},
  SignInNoticesChosen: { notices: Schema.Array(SignInNotice) },
  /** Someone who was signed in has shown again that it is them. */
  PersonConfirmed: {},
  PasswordResetRequested: {},
  TotpEnabled: {},
  TotpDisabled: {},
  PasskeyAdded: { name: Text },
  PasskeyRemoved: { name: Text },
  RecoveryCodesRenewed: {},
  RecoveryCodeUsed: {},
  /** Staff let someone in who has lost everything that they could show besides the password. */
  SecondStepsRemoved: {},
  /** A browser that had not shown the second step was let in, by its owner elsewhere or by a colleague. */
  LetIn: { device: Device },
  LetInRefused: { device: Device },
  /** Staff take the second steps of someone away: at once, or in a day unless they are kept until then. */
  SecondStepsEnding: { reason: Text },
  SecondStepsKept: {},
  SignedIn: { device: Device, ways: Schema.Array(SignInWay) },
  SignInFailed: { device: Device, guessed: Guessed },
  /** Somebody was signed out elsewhere, by themselves or by a colleague. */
  SessionsEnded: { name: Text, sessions: Schema.Int },
  /** Someone can come into the account with a link, for some minutes. */
  EntryLinkMade: { name: Text },
  /** An account at another service with which they sign in. */
  IdentityConnected: { name: Text },
  IdentityDisconnected: { name: Text },
  /** Another program of the operator, which learns who they are. */
  ApplicationAllowed: { name: Text },
  ApplicationWithdrawn: { name: Text },
  ApplicationSecretRenewed: { name: Text },
  /** A key of the API got a successor, and works on until then. */
  ApiKeyReplaced: { name: Text, until: CalendarDate },
  /** Staff put a new key into the place of all with which wsctl signs for other programs. */
  SigningKeyReplaced: {},
  /** An administrator has made an address at which calendar programs read their calendar, or ended it. */
  CalendarShared: {},
  CalendarUnshared: {},
  PhonePinMade: {},
  /** Staff compared what somebody said on the phone with the PIN of this person. */
  PhonePinCompared: { isRight: Schema.Boolean },
  /** Staff sent this person a code to say on the phone in place of the PIN. */
  PhoneCodeSent: {},
  /** Staff compared what somebody said on the phone, and it was that code. */
  PhoneCodeHeard: {},
  EntryLinksAllowed: { on: Schema.Boolean },
  /** All mails were stopped, or go out again. */
  MailsSwitched: { on: Schema.Boolean },
  /** People can sign in with a service, or not any more. */
  SignInServiceSwitched: { service: Text, on: Schema.Boolean },
  /** A mail that had been sent could not be delivered, as a mail server says. */
  MailReturned: { recipient: Text, reason: Text },
  /** Nobody signs in as staff from there for a while, as too many have failed. */
  VisitorBlocked: { network: Text },
  /** An administrator went into the account, as whom, for how long and why. */
  ErrandBegun: { as: Text, mayChange: Schema.Boolean, minutes: Schema.Int, reason: Text },

  /** Staff let the numbers of a kind of document go on from a higher one. */
  NumberAdvanced: { document: DocumentKind, number: Text },
  /** A colleague was shut out. Their work went to others. */
  ColleagueLeft: { name: Text },
  /** It was decided when a colleague is to be shut out. */
  ColleagueLeaving: { name: Text, at: Schema.DateTimeUtc },
  /** Staff close the pages for customers at that time, or change when they do. */
  SiteClosingPlanned: { startsAt: Schema.DateTimeUtc, endsAt: Schema.NullOr(Schema.DateTimeUtc) },
  /** What was planned for that time is taken back. */
  SiteClosingDropped: { startsAt: Schema.DateTimeUtc },
  /** Staff have opened the pages for customers again. */
  SiteOpened: {},
  /** A colleague whose departure was planned stays after all. */
  ColleagueStays: { name: Text },
  ColleagueReturned: { name: Text },
  /** An administrator asked for what their role does not let them do. */
  AccessRequested: { needs: Schema.Array(Need) },
  /** What a colleague asked for was declined. */
  AccessDeclined: { name: Text },
  /** An administrator has begun to look at everything as a role does. */
  LookedAsRole: { name: Text },
  /** Something that waits for the staff was given to an administrator, or taken from one. */
  WorkAssigned: { ...work, from: Schema.NullOr(Text), to: Schema.NullOr(Text) },
  /** It was decided until when something that waits has to be done, or left to itself again. */
  WorkScheduled: { ...work, dueOn: Schema.NullOr(CalendarDate) },
  TodoAdded: Todo,
  TodoEdited: Todo,
  /** A to-do was given to an administrator, or taken from one. */
  TodoHanded: { ...Todo, from: Schema.NullOr(Text), to: Schema.NullOr(Text) },
  TodoDone: Todo,
  TodoReopened: Todo,
  TodoStepDone: { ...Todo, step: Text },
  TodoStepReopened: { ...Todo, step: Text },
  TodoRemoved: Todo,
  RecordSaved: { record: RecordKind, name: Text },
  /** Staff have told how an outage or planned work goes on. */
  IssueTold: { issueId: NetworkIssueId, name: Text, status: IssueStatus },
  /** A customer has chosen of which servers and events they get mails, and who gets them. */
  FollowingChanged: {},
  /** A customer wants a name that somebody else has, and is told once it is free. */
  NameWatched: { domain: HostName },
  NameUnwatched: { domain: HostName },
  WatchedNameFree: { domain: HostName },
  /** Somebody waits for a product that is sold out, and does no longer. */
  StockAwaited: { name: Text, quantity: Schema.Int },
  StockForgone: { name: Text },
  /** What has arrived is kept for whoever has waited longest, and is for others again if they did not order it. */
  StockKept: { name: Text, quantity: Schema.Int, until: Schema.DateTimeUtc },
  StockReleased: { name: Text, quantity: Schema.Int },
  IssueFollowed: { issueId: NetworkIssueId, name: Text },
  IssueUnfollowed: { issueId: NetworkIssueId, name: Text },
  /** Somebody without an account gets mails about the network from now on. */
  FollowerAdded: {},
  FollowerRemoved: {},
  /** Another secret was entered for a connection, such as a new key of a payment provider. */
  SecretReplaced: { name: Text, secret: Text },
  /** A server no longer takes connections where wsctl looks at it every minute. */
  ServerSilent: { ...Server, checks: Schema.NonEmptyArray(ServerCheck) },
  /** A server takes connections again where it did not. */
  ServerAnswering: { ...Server, checks: Schema.NonEmptyArray(ServerCheck) },
  /** Staff were signed in to the panel of a server. */
  ServerEntered: Server,
  /** Staff trust a certificate of a server that is not valid, and wsctl takes no other there. */
  CertificateTrusted: { name: Text, fingerprint: Text },
  /** The text is the one of wsctl for which the operator has words, or had some. */
  TextReworded: { language: Language, text: Text },
  ArticleSaved: { articleId: ArticleId, name: Text },
  /** Somebody has written the text of an article in one language. Readers do not see it yet. */
  ArticleWritten: { articleId: ArticleId, name: Text, language: Language },
  /** Readers see what was written of an article from now on. */
  ArticlePublished: { articleId: ArticleId, name: Text, languages: Schema.Array(Language) },
  TranslationRemoved: { articleId: ArticleId, name: Text, language: Language },
  RecordDeleted: { record: RecordKind, name: Text },
  RecordsArranged: { record: RecordKind },
  /** Staff made many codes for promotions at once. */
  PromotionCodesMade: { prefix: Text, count: Schema.Int },
  /** Staff had the panel of a server set up an account as a product says, for nobody. */
  ProductTried: { productId: ProductId, name: Text, server: Text },
  /** Staff made the prices of extensions from what a registrar asks for them. */
  /** A registrar asks something else for some extensions than before. */
  CostsChanged: { registrar: Text, extensions: Schema.Int },
  /** The prices of some extensions were made anew from what they cost. */
  PricesAdopted: { extensions: Schema.Int },
  /** Staff changed the same of several extensions at once. */
  ExtensionsChanged: { extensions: Schema.Int },
  /** Rules for the member states of the European Union that had none. */
  UnionRulesAdded: { rules: Schema.Int },
  /** A rule has followed the rate that its state publishes. */
  TaxRateChanged: { country: CountryCode, before: Rate, rate: Rate },
  /** The rates of a central bank were taken, and the prices in other currencies made from them if they follow them. */
  ExchangeRatesTaken: { day: CalendarDate, pricesFollowed: Schema.Boolean },
  /** A job was given up. One that was to tell of an event is left out, as it would have to tell that it has failed. */
  JobFailed: { failureId: FailureId, task: Task, subject: Text, matter: Schema.NullOr(Matter) },
  /** What staff did about a job that was given up. */
  JobRetried: { task: Task, subject: Text, matter: Schema.NullOr(Matter) },
  JobDismissed: { task: Task, subject: Text, matter: Schema.NullOr(Matter) },
  /** An administrator tried whether a hook gets through. */
  HookTested: { hook: Text },
  /** Reports have gone out, by themselves or because somebody wanted them at once. */
  ReportsSent: { reports: Text },
  /** Staff have given what was booked in a month to their accountant, or have said that they did not. The day is the first of it. */
  BooksHandedOver: { handoverId: BooksHandoverId, month: CalendarDate, entries: Schema.Int },
  BooksTakenBack: { month: CalendarDate },
  /** Staff have said until when the daily work leaves something alone, or that it leaves it out once if there is no day. */
  TaskPostponed: {
    matters: Schema.Array(Related),
    task: PostponableTask,
    name: Text,
    until: Schema.NullOr(CalendarDate),
    note: Text,
  },
  /** Someone wanted it at once, only some tasks of it or, with `null`, all. */
  DailyWorkOrdered: { tasks: Schema.NullOr(SomeTasks) },
  DailyWorkDone: { day: CalendarDate, tasks: Schema.NullOr(SomeTasks), failures: Schema.Int },
  /** Staff had the hosted domains looked at before their day. */
  HostedLooksOrdered: { services: Schema.Int },
  /** Files of a kind go into another store from then on, or onto the machine itself without one. */
  FileHomeChanged: { fileKind: FileKind, store: Schema.NullOr(Text) },
  /** Files that lay elsewhere were moved where their kind goes. */
  FilesMoved: { fileKind: FileKind, files: Schema.Int },
  /** Copies go somewhere else from then on, or nowhere, and stay there for so many days. */
  BackupsPlanned: { where: Schema.NullOr(Text), keepDays: Schema.Int },
  /** wsctl signs in to SFTP servers with a new key from then on. */
  BackupKeyMade: {},
  BackupMade: { name: Text, size: Schema.Int },
  /** Somebody downloaded a copy of everything. */
  BackupTaken: { name: Text },
  /** Records of another system were taken over: so many that are new. */
  ImportDone: { source: Text, added: Schema.Int },
  /** Another version of wsctl has taken over, or others of its plugins. The backup was made before, and is the way back. */
  VersionChanged: { from: Schema.NullOr(Text), to: Text, backup: Text },
});
export type Activity = typeof Activity.Type;
