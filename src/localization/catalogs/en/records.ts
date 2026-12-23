import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ServerCheck } from "#domain/Vocabulary";

import type { Format } from "../../Format.ts";
import type { Messages } from "../../Messages.ts";
import { pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("en");

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Invoice ${number} – ${company}`,
  keeping: (company) => `Payment method for ${company}`,
  onward: "Continue to the payment provider",
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  worked: (what, hours, rate) => `${what} (${hours} h at ${rate})`,
  projectTask: (project, task) => `${project}: ${task}`,
  option: (name, choice) => `${name}: ${choice}`,
  setupFee: (name) => `${name} – setup fee`,
  promotion: (code, name) => `Promotion ${code} – ${name}`,
  registration: (domain, n) =>
    `Registration of ${domain} for ${plural(n, { one: `${n.text} year`, other: `${n.text} years` })}`,
  transfer: (domain, n) =>
    `Transfer of ${domain} with ${plural(n, { one: `${n.text} more year`, other: `${n.text} more years` })}`,
  renewal: (domain, n) => `Renewal of ${domain} for ${plural(n, { one: `${n.text} year`, other: `${n.text} years` })}`,
  change: (from, to) => `Change from ${from} to ${to}`,
  changedOptions: (name) => `Changed options of ${name}`,
  usage: (metric, what) => `${metric}: ${what}`,
  used: {
    average: (used, included) => `Average of the days: ${used}${included === null ? "" : `, included: ${included}`}`,
    sum: (used, included) => `Used: ${used}${included === null ? "" : `, included: ${included}`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × ${part} of the month`} = ${amount}`,
  quote: (number, subject) => `Quote ${number}: ${subject}`,
  deposit: (share, what) => `Deposit (${share}): ${what}`,
  rest: (share, what) => `Rest (${share}): ${what}`,
  lateFee: "Fee for late payment",
  late: {
    grace: (domain) => `Fee for the late renewal of ${domain}`,
    redemption: (domain) => `Fee for getting ${domain} back`,
  },
  funds: "Account credit",
  refunded: "Payment refunded",
  withdrawn: "Invoice cancelled",
  replaced: "Replaced by another invoice",
  paidLate: "Payment overdue",
  neverPaid: "Not paid",
  serviceEnds: "Service not continued",
  notRenewed: "Domain not renewed",
  extraEnds: "Extra of the domain ended",
  changeWithdrawn: "Change withdrawn",
  orderWithdrawn: "Order cancelled",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Overdue on payment",
  WithParent: () => "Suspended with the service that it is for",
  Limit: () => "The use of this month has come to the limit that was set for it",
  Staff: ({ note }) => (note === "" ? "Decision of our staff" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Used for invoice ${number}`,
  Overpaid: ({ invoice: number }) => `Overpayment of invoice ${number}`,
  FundsAdded: ({ invoice: number }) => `Bought with invoice ${number}`,
  Received: ({ payment }) => `Payment ${payment}`,
  PaidOut: ({ payment }) => `Paid out: ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `Returned from cancelled invoice ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Returned from reduced invoice ${number}`,
  PaymentCredited: ({ payment }) => `Refund of payment ${payment}`,
  OrderWithdrawn: ({ order }) => `Paid for withdrawn order ${order}`,
  RefundTaken: ({ refund }) => `Paid back with refund ${refund}`,
  PaymentStruck: ({ payment }) => `Payment ${payment} taken out of the books`,
  WrittenOff: ({ refund }) => `Written off: refund ${refund} included credit already spent`,
  Downgraded: ({ service }) => `Unused time of ${service}`,
  Commission: () => "Affiliate commission",
  Adjusted: ({ note }) => note,
});

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverCheck[check]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Wrote the draft of an invoice for ${format.money(total)}`,
  DraftDeleted: ({ total }) => `Deleted the draft of an invoice for ${format.money(total)}`,
  DraftEdited: () => "Edited the draft of an invoice",
  DraftCancelled: () => "Cancelled the draft of an invoice",
  InvoiceCreated: ({ invoice: number, total }) => `Created invoice ${number} for ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `Issued invoice ${number}`,
  InvoiceEdited: ({ invoice: number }) => `Edited invoice ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Removed items from invoice ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Cancelled invoice ${number}`,
  InvoicePaid: ({ invoice: number }) => `Invoice ${number} was paid`,
  LateFeeAdded: ({ invoice: number, fee }) => `Added a late fee of ${format.money(fee)} to invoice ${number}`,
  InvoiceDeferred: ({ invoice: number, due }) => `Gave more time to pay invoice ${number}: until ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `Sent invoice ${number} again`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === "" ? `Let invoice ${number} be paid in any way` : `Invoice ${number} is to be paid through ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `Replaced invoice ${number} with ${by}`,
  InvoiceHeld: ({ invoice: number, hold }) => `Put invoice ${number} on hold: ${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `Took invoice ${number} off hold`,
  InvoiceReopened: ({ invoice: number }) => `Invoice ${number} is to be paid again`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `Issued credit note ${note} for ${format.money(total)} on invoice ${number}`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `Issued debit note ${note} for ${format.money(total)} on invoice ${number}`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `Took payment ${reference} of ${format.money(amount)} for invoice ${number} out of the books`,
  NumberAdvanced: ({ document, number }) => `Set the next number: ${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `Received ${format.money(amount)} for invoice ${number} through ${gateway} (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `Paid back ${format.money(amount)} of payment ${reference} for invoice ${number}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `Turned ${format.money(amount)} of payment ${reference} for invoice ${number} into credit`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `Began to pay ${format.money(amount)} for invoice ${number} through ${gateway}`,
  PaymentFailed: ({ invoice: number, gateway, reason }) =>
    `Paying invoice ${number} through ${gateway} failed: ${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `Could not charge ${format.money(amount)} for invoice ${number} to ${gateway}${method === "" ? "" : ` (${method})`}: ${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `The refund ${refund} of payment ${payment} through ${gateway} failed: ${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `Received ${format.money(amount)} for no invoice through ${gateway} (${reference})`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `Paid ${format.money(amount)} to the customer through ${gateway} (${reference})`,
  MoneyReturned: ({ amount, reference }) =>
    `Paid back ${format.money(amount)} of payment ${reference} that was for no invoice`,
  MoneyStruck: ({ amount, reference }) => `Took ${format.money(amount)} of transaction ${reference} out of the books`,
  TransactionEdited: ({ reference }) => `Edited transaction ${reference}`,
  InvoicesGathered: ({ amount, invoices }) => `Put ${invoices} together for one payment of ${format.money(amount)}`,
  PaymentMissing: ({ invoice: number }) => `The payment for invoice ${number} did not arrive in time`,
  CreditAdjusted: ({ amount, note }) => `Changed the credit by ${format.money(amount)}: ${note}`,
  StatementSent: ({ span }) => `Sent the statement for ${format.span(span)}`,
  CustomerDataExported: ({ parts }) =>
    `Took the data of the account as a file: ${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `Saved the payment method ${label}`,
  PayMethodPreferred: ({ label }) => `Chose the payment method ${label} for automatic payments`,
  PayMethodRemoved: ({ label }) => `Removed the payment method ${label}`,
  PayMethodChanged: ({ label }) => `Changed the payment method ${label}`,
  PayMethodLapsed: ({ label }) => `The payment method ${label} can be charged no more and was removed`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `The customer disputes ${format.money(amount)} of payment ${payment} (${reference})`,
  DisputeChanged: ({ reference, state }) => `Dispute ${reference}: ${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `Invoice ${number} through Peppol: ${vocabulary.deliveryState[state]}`
      : `${vocabulary.documentKind[correction.kind]} ${correction.number} on invoice ${number} through Peppol: ${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted ? `Submitted evidence for dispute ${reference}` : `Wrote evidence for dispute ${reference}`,
  DisputeAccepted: ({ reference }) => `Gave up dispute ${reference}`,
  OrderPlaced: ({ order }) => `Placed order ${order}`,
  OrderAccepted: ({ order }) => `Accepted order ${order}`,
  OrderCancelled: ({ order }) => `Cancelled order ${order}`,
  OrderMarkedFraud: ({ order }) => `Marked order ${order} as fraudulent`,
  OrderReopened: ({ order }) => `Set order ${order} back to pending`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `Took the status of order ${order} away` : `Gave order ${order} the status ${label}`,
  OrderReferred: ({ order, affiliate }) => `Noted ${affiliate} as the affiliate who brought order ${order}`,
  OrderNotReferred: ({ order }) => `Noted that no affiliate brought order ${order}`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `Turned ${format.money(amount)} of invoice ${number} into credit, as order ${order} was withdrawn`,
  ServiceEdited: ({ service }) => `Edited service ${service}`,
  ServicePasswordShown: ({ service }) => `Looked up the password of service ${service}`,
  ServiceFieldPasswordShown: ({ field, service }) => `Looked up the password under “${field}” of service ${service}`,
  MailboxMade: ({ service, address }) => `Made the mailbox ${address} of service ${service}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Set up service ${service}`,
      suspend: `Suspended service ${service}`,
      unsuspend: `Lifted the suspension of service ${service}`,
      terminate: `Deleted service ${service}`,
      change: `Changed the plan of service ${service} at its panel`,
      password: `Changed the password of service ${service}`,
      login: `Signed in to the panel of service ${service}`,
      start: `Started the machine of service ${service}`,
      shutdown: `Shut down the machine of service ${service}`,
      reboot: `Restarted the machine of service ${service}`,
      reinstall: `Reinstalled the machine of service ${service}`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Requested the immediate cancellation of service ${service}`,
      end_of_period: `Requested the cancellation of service ${service} at the end of its term`,
    })[kind],
  CancellationDismissed: ({ service }) => `Dismissed the cancellation of service ${service}`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `Lifted the limit of use of service ${service}`
      : `Limited the use of service ${service} to ${format.money(limit)} a month`,
  UsageReported: ({ service }) => `Reported what service ${service} uses`,
  DueDayMoved: ({ service, due }) =>
    `Invoiced the days of service ${service} until its new due date, ${format.day(due)}`,
  UpgradeApplied: ({ service }) => `Changed the plan of service ${service}`,
  ServiceTakenOver: ({ service }) => `Took over service ${service} from its server`,
  ServiceLost: ({ service }) => `Ended service ${service}, whose account its server no longer has`,
  ServiceCorrected: ({ service }) => `Made service ${service} say what its server says`,
  ServiceEntered: ({ service }) => `Entered service ${service} by hand`,
  ServiceHandedOver: ({ service, from, to }) => `Moved service ${service} from ${from} to ${to}`,
  PricesChanged: ({ of, count }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Changed the price of ${format.number(count)} service`,
          other: `Changed the prices of ${format.number(count)} services`,
        })
      : plural(format.count(count), {
          one: `Changed the price of ${format.number(count)} domain`,
          other: `Changed the prices of ${format.number(count)} domains`,
        }),
  DomainEdited: ({ domain }) => `Edited domain ${format.host(domain)}`,
  DomainEntered: ({ domain }) => `Entered domain ${format.host(domain)} by hand`,
  DomainHandedOver: ({ domain, from, to }) => `Moved domain ${format.host(domain)} from ${from} to ${to}`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `Registered ${format.host(domain)}`,
      transfer: `Started the transfer of ${format.host(domain)}`,
      renew: `Renewed ${format.host(domain)}`,
      sync: `Synchronised ${format.host(domain)} with its registrar`,
      nameservers: `Changed the name servers of ${format.host(domain)}`,
      lock: `Locked ${format.host(domain)} against transfers`,
      unlock: `Unlocked ${format.host(domain)} for transfers`,
      authCode: `Requested the transfer code of ${format.host(domain)}`,
      contacts: `Changed the contacts of ${format.host(domain)}`,
      verification: `Asked the registrant of ${format.host(domain)} to confirm their e-mail address`,
      records: `Changed the DNS records of ${format.host(domain)}`,
      forwards: `Changed the e-mail forwarding of ${format.host(domain)}`,
      idProtection: `Set the ID protection of ${format.host(domain)}`,
      hosts: `Changed the name servers below ${format.host(domain)}`,
      release: `Handed ${format.host(domain)} over to another registrar`,
      removal: `Had ${format.host(domain)} deleted`,
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    on
      ? `Turned on automatic renewal of ${format.host(domain)}`
      : `Turned off automatic renewal of ${format.host(domain)}`,
  DomainExtraOrdered: ({ domain, extra }) => `Ordered ${vocabulary.domainExtra[extra]} for ${format.host(domain)}`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `${vocabulary.domainExtra[extra]} of ${format.host(domain)} ends on ${format.day(endsOn)}`,
  AffiliateJoined: () => "Joined the affiliate programme",
  CommissionPaid: ({ amount }) => `Paid out ${format.money(amount)} of commission as credit`,
  CommissionApproved: ({ amount }) => `Approved ${format.money(amount)} of commission`,
  CommissionReversed: ({ amount }) => `Reversed ${format.money(amount)} of commission`,
  CommissionSettled: ({ amount, reference }) =>
    `Noted that ${format.money(amount)} of commission was paid out (${reference})`,
  QuoteDelivered: ({ quote }) => `Sent quote ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `Accepted quote ${quote}, invoiced as ${number}`,
  QuoteDeclined: ({ quote }) => `Declined quote ${quote}`,
  CampaignMoved: ({ name, status }) => `Campaign “${name}”: ${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `Put quote ${quote} on hold`,
  QuoteWithdrawn: ({ quote }) => `Withdrew quote ${quote}`,
  ProjectCreated: ({ project }) => `Created the project “${project}”`,
  ProjectEdited: ({ changes, project }) =>
    `Edited the project “${project}”: ${Array.join(Array.map(changes, projectChanged), "; ")}`,
  ProjectDeleted: ({ project }) => `Deleted the project “${project}”`,
  TaskAdded: ({ project, projectTask: task }) => `Added the task “${task}” to the project “${project}”`,
  TaskEdited: ({ project, projectTask: task }) => `Edited the task “${task}” in the project “${project}”`,
  TaskDone: ({ project, projectTask: task }) => `Marked the task “${task}” in the project “${project}” as done`,
  TaskReopened: ({ project, projectTask: task }) => `Marked the task “${task}” in the project “${project}” as not done`,
  TaskRemoved: ({ project, projectTask: task }) => `Removed the task “${task}” from the project “${project}”`,
  TasksArranged: ({ project }) => `Put the tasks of the project “${project}” in a new order`,
  TaskListTaken: ({ list, project }) => `Added the tasks of the list “${list}” to the project “${project}”`,
  TimerStarted: ({ project }) => `Started a timer in the project “${project}”`,
  TimerStopped: ({ minutes, project }) =>
    `Stopped a timer in the project “${project}” after ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `Entered ${format.minutes(minutes)} of work in the project “${project}”`,
  TimeEdited: ({ project }) => `Edited time worked in the project “${project}”`,
  TimeRemoved: ({ project }) => `Removed time worked in the project “${project}”`,
  TimeBilled: ({ amount, minutes, project }) =>
    `Billed ${format.minutes(minutes)} of work in the project “${project}” for ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `Added ${file} to the project “${project}”`,
  ProjectFileRemoved: ({ file, project }) => `Removed ${file} from the project “${project}”`,
  ProjectNoted: ({ project }) => `Wrote to staff in the project “${project}”`,
  ProjectMessaged: ({ project }) => `Wrote to the customer in the project “${project}”`,
  ProjectTicketLinked: ({ project, ticket }) => `Linked ticket ${ticket} to the project “${project}”`,
  ProjectTicketUnlinked: ({ project, ticket }) => `Unlinked ticket ${ticket} from the project “${project}”`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `Linked invoice ${number} to the project “${project}”`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) => `Unlinked invoice ${number} from the project “${project}”`,
  MessageSent: ({ subject, customers }) =>
    `Sent the message “${subject}” to ${plural(format.count(customers), {
      one: `${format.number(customers)} customer`,
      other: `${format.number(customers)} customers`,
    })}`,
  TicketOpened: ({ ticket }) => `Opened ticket ${ticket}`,
  TicketReplied: ({ ticket }) => `Replied to ticket ${ticket}`,
  TicketNoted: ({ ticket }) => `Added an internal note to ticket ${ticket}`,
  TicketMailAdmitted: ({ sender, ticket }) => `Let a mail from ${sender} into ticket ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `Dismissed a mail from ${sender} in ticket ${ticket}`,
  TicketEdited: ({ ticket, changes }) => `Edited ticket ${ticket}: ${Array.join(Array.map(changes, changed), "; ")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `Changed ${format.list(Array.map(fields, (name) => `“${name}”`))} in ticket ${ticket}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `Looked up the password under “${field}” in ticket ${ticket}`,
  TicketDeleted: ({ ticket }) => `Deleted ticket ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `Merged ${format.list(merged)} into ticket ${ticket}`,
  TicketSplit: ({ ticket, into }) => `Moved messages of ticket ${ticket} to the new ticket ${into}`,
  TicketMessageEdited: ({ ticket }) => `Edited a message in ticket ${ticket}`,
  TicketMessageDeleted: ({ ticket }) => `Deleted a message in ticket ${ticket}`,
  TicketRuled: ({ rule, ticket }) => `Followed the rule “${rule}” in ticket ${ticket}`,
  TicketPlanned: ({ ticket }) => `Planned something for ticket ${ticket}`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `Did what was planned for ticket ${ticket}`,
      dropped: `Gave up what was planned for ticket ${ticket}`,
      failed: `Could not do what was planned for ticket ${ticket}`,
    })[state],
  TicketJudged: ({ ticket }) => `Said how good the help in ticket ${ticket} was`,
  TicketClosed: ({ ticket }) => `Closed ticket ${ticket}`,
  AccountCreated: () => "Created the account",
  AccountClosed: () => "Closed the account",
  CustomerErased: () => "Erased the customer, and kept what the books need",
  CustomersMerged: ({ from }) => `Merged account ${from} into this one`,
  AccountMarked: ({ status }) =>
    ({ active: "Marked the customer as active", inactive: "Marked the customer as inactive" })[status],
  AccountEntered: () => "Went on in this account",
  AccountJoined: () => "Accepted the invitation to the account",
  AccountLeft: () => "Left the account",
  OwnerChanged: ({ owner }) => `Handed the account over to ${owner}`,
  ProfileChanged: () => "Changed the account details",
  TermChanged: ({ on, term }) =>
    on ? `Agreed with the customer: ${vocabulary.term[term]}` : `Does not hold any more: ${vocabulary.term[term]}`,
  GroupChanged: ({ group }) =>
    group === null ? "Took the customer out of the group" : `Put the customer into the group ${group}`,
  FieldPasswordShown: ({ field }) => `Looked up the password under “${field}”`,
  PayerChanged: ({ payer }) =>
    payer === null ? "Has invoices written to the customer again" : `Has invoices written to ${payer}`,
  MailsChosen: () => "Chose which mails to get",
  ReceivingChosen: () => "Chose how invoices arrive",
  ConsentGiven: ({ words }) => (words === null ? "Wants news and offers" : `Wants news and offers: “${words}”`),
  ConsentWithdrawn: () => "Wants no more news and offers",
  EmailChanged: ({ email }) => `Changed the e-mail address to ${email}`,
  EmailVerified: () => "Confirmed the e-mail address",
  TaxIdConfirmed: ({ taxId }) => `The tax authority confirmed the number ${taxId}`,
  TaxIdUnknown: ({ taxId }) => `The tax authority does not know the number ${taxId}`,
  PasswordChanged: () => "Changed the password",
  PersonConfirmed: () => "Showed again that it is them",
  PasswordResetRequested: () => "Asked to reset the password",
  TotpEnabled: () => "Set up an authenticator",
  TotpDisabled: () => "Removed the authenticator",
  PasskeyAdded: ({ name }) => `Added the passkey ${name}`,
  PasskeyRemoved: ({ name }) => `Removed the passkey ${name}`,
  RecoveryCodesRenewed: () => "Made new recovery codes",
  RecoveryCodeUsed: () => "Used a recovery code",
  SecondStepsRemoved: () => "Removed two-step sign-in",
  SignedIn: () => "Signed in",
  SignInFailed: () => "Failed to sign in",
  EntryLinkMade: ({ name }) => `Made a link that signs in ${name}`,
  PhonePinMade: () => "Made a telephone PIN",
  IdentityConnected: ({ name }) => `Connected an account at ${name}`,
  IdentityDisconnected: ({ name }) => `Disconnected the account at ${name}`,
  ApplicationAllowed: ({ name }) => `Allowed the application ${name}`,
  ApplicationWithdrawn: ({ name }) => `Withdrew what ${name} may learn`,
  ApplicationSecretRenewed: ({ name }) => `Gave ${name} a new secret`,
  SigningKeyReplaced: () => "Replaced the key that signs for applications",
  PhonePinCompared: ({ isRight }) => (isRight ? "The right telephone PIN was said" : "A wrong telephone PIN was said"),
  EntryLinksAllowed: ({ on }) => (on ? "Allowed links that sign in" : "Refused links that sign in"),
  MailsSwitched: ({ on }) => (on ? "Let mails go out again" : "Stopped all mails"),
  MailReturned: ({ reason, recipient, subject }) => `The mail “${subject}” to ${recipient} came back: ${reason}`,
  VisitorBlocked: ({ network }) =>
    `Nobody can sign in as staff from ${network} for a while after too many failed attempts`,
  ActingBegun: () => "Began to act for the customer",
  RecordSaved: ({ record, name }) => `Saved ${records[record]} ${name}`,
  ServerSilent: ({ checks, name }) => `Server ${name} is no longer available: ${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `Server ${name} is available again: ${asked(format, checks)}`,
  ServerEntered: ({ name }) => `Signed in to the panel of server ${name}`,
  CertificateTrusted: ({ fingerprint, name }) => `Trusted the certificate ${fingerprint} of server ${name}`,
  RecordDeleted: ({ record, name }) => `Deleted ${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `Changed a text of the pages (${endonyms[language]}): ${text}`,
  RecordsArranged: ({ record }) => `Changed the order: ${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) =>
    `Made ${plural(format.count(count), { one: `${format.number(count)} promotion code`, other: `${format.number(count)} promotion codes` })} that begin with ${prefix}`,
  PricesAdopted: ({ registrar, extensions }) =>
    `Took the prices of ${plural(format.count(extensions), { one: `${format.number(extensions)} extension`, other: `${format.number(extensions)} extensions` })} over from ${registrar}`,
  ExtensionsChanged: ({ extensions }) =>
    `Changed ${plural(format.count(extensions), { one: `${format.number(extensions)} domain extension`, other: `${format.number(extensions)} domain extensions` })} at once`,
  UnionRulesAdded: ({ rules }) =>
    `Added ${plural(format.count(rules), { one: `${format.number(rules)} tax rule`, other: `${format.number(rules)} tax rules` })} for the European Union`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `Took the exchange rates of the European Central Bank of ${format.day(day)}, which the prices followed`
      : `Took the exchange rates of the European Central Bank of ${format.day(day)}`,
  TaxRateChanged: ({ before, country, rate }) =>
    `The tax rate of ${format.country(country)} went from ${format.rate(before)} to ${format.rate(rate)}`,
  JobRetried: ({ task, subject }) => `Had a failed task done again: ${vocabulary.task[task]} (${subject})`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]} (${subject})`;
    if (to === null) return from === null ? `Left work to everyone: ${work}` : `Took work from ${from}: ${work}`;
    return from === null ? `Gave work to ${to}: ${work}` : `Passed work from ${from} to ${to}: ${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `Took the day off that work was due: ${vocabulary.queueKind[kind]} (${subject})`
      : `Set ${format.day(dueOn)} as the day when work is due: ${vocabulary.queueKind[kind]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Dismissed a failed task: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null
      ? "Started the daily work by hand"
      : `Started tasks of the daily work by hand: ${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `Sent a test through the notification ${hook}`,
  DailyWorkDone: ({ failures, tasks }) => {
    const failed = plural(format.count(failures), {
      one: `${format.number(failures)} failure`,
      other: `${format.number(failures)} failures`,
    });
    if (tasks === null) return failures === 0 ? "Finished the daily work" : `Finished the daily work with ${failed}`;
    return failures === 0
      ? `Finished tasks of the daily work: ${dailyTasks(format, tasks)}`
      : `Finished tasks of the daily work with ${failed}: ${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) =>
    `Had ${plural(format.count(services), { one: `the domain of ${format.number(services)} hosting service`, other: `the domains of ${format.number(services)} hosting services` })} looked at again`,
  FileHomeChanged: ({ fileKind, store }) =>
    `Changed where files are kept: ${vocabulary.fileKind[fileKind]} → ${store ?? "this server"}`,
  FilesMoved: ({ fileKind, files }) =>
    `Moved ${plural(format.count(files), { one: `${format.number(files)} file`, other: `${format.number(files)} files` })}: ${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null
      ? "Switched off daily backups"
      : `Daily backups go to ${where}, kept for ${plural(format.count(keepDays), { one: `${format.number(keepDays)} day`, other: `${format.number(keepDays)} days` })}`,
  BackupKeyMade: () => "Made a new key for signing in to the backup server",
  BackupMade: ({ name, size }) => `Made a backup: ${name} (${format.fileSize(size)})`,
  BackupTaken: ({ name }) => `Downloaded a backup: ${name}`,
  VersionChanged: ({ backup, from, to }) =>
    `${from === null ? `Updated the plugins of wsctl ${to}` : `Updated wsctl from ${from} to ${to}`}. The backup ${backup} was made before`,
  NoteAdded: ({ sticky }) => (sticky ? "Added a sticky note" : "Added a note"),
  NoteEdited: ({ sticky }) => (sticky ? "Changed a sticky note" : "Changed a note"),
  NoteRemoved: () => "Removed a note",
  AccountFileAdded: ({ shared, title }) =>
    shared ? `Shared the file “${title}” with the customer` : `Kept the file “${title}”`,
  AccountFileChanged: ({ shared, title }) =>
    shared
      ? `Changed the file “${title}”, which the customer sees`
      : `Changed the file “${title}”, which only staff see`,
  AccountFileRemoved: ({ title }) => `Removed the file “${title}”`,
  TicketBilled: ({ amount, description, ticket }) =>
    `Billed ${format.money(amount)} for “${description}” in ticket ${ticket}`,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  admin: "administrator",
  affiliate: "affiliate",
  announcement: "announcement",
  apiKey: "API key",
  article: "article",
  block: "blocked network",
  mail_domain: "refused e-mail domain",
  identity_provider: "service for signing in",
  captcha: "protection against bots",
  application: "application",
  accessPoint: "Peppol access point",
  authority: "tax authority",
  boardNote: "note on the board",
  calendarEvent: "event",
  campaign: "campaign",
  billable: "billable item",
  cannedReply: "canned reply",
  category: "category",
  contact: "contact",
  currency: "currency",
  customer: "customer",
  customerGroup: "customer group",
  department: "department",
  domain: "domain",
  followUp: "follow-up",
  extensionCategory: "extension category",
  field: "custom field",
  download: "file to download",
  export: "export",
  gateway: "payment provider",
  hook: "notification",
  mailAccount: "mail account",
  mailFilter: "mail filter",
  networkIssue: "network issue",
  optionGroup: "option group",
  order: "order",
  orderLabel: "order status",
  plugin: "plugin",
  picture: "picture",
  product: "product",
  productGroup: "product group",
  projectStatus: "status of projects",
  promotion: "promotion",
  quote: "quote",
  registrar: "registrar",
  role: "role",
  server: "server",
  serverGroup: "server group",
  service: "service",
  store: "bucket",
  settings: "settings",
  taskList: "task list",
  taxRule: "tax rule",
  template: "mail template",
  ticketRule: "rule for tickets",
  ticketStatus: "status of tickets",
  tld: "domain extension",
  todo: "to-do",
  user: "person",
};

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "Prefix of the first name server",
  secondPrefix: "Prefix of the second name server",
  prefixHint: "Such as ns1, which makes ns1.example.com of the host name server1.example.com.",
};

export const installation: Messages["installation"] = {
  full: "Full access",
  support: "Support",
  billing: "Billing",
  onHold: "On hold",
  inProgress: "In progress",
  notSetUp: "wsctl is running, but it is not set up yet. The link for that is in the output of the server.",
};

export const event: Messages["event"] = {
  customer: "Customer",
  subject: "Subject",
  department: "Department",
  assignee: "Assigned to",
  product: "Product",
  domain: "Domain",
  total: "Total",
  status: "Status",
  open: "Open in wsctl",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `To be set up: ${service}`,
      suspend: `To be suspended: ${service}`,
      unsuspend: `To be reactivated: ${service}`,
      terminate: `To be deleted: ${service}`,
      change: `To be changed: ${service}`,
    })[action],
  note: "This service has no panel, so wsctl did not do this on a server. Do it by hand as its page says, then answer the customer or close the ticket.",
};
