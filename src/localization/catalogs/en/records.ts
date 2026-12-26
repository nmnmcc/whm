import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ContactPermission, ServerCheck, SignInNotice, SignInWay } from "#domain/Vocabulary";
import { outlineOf } from "#domain/Zone";

import type { Format } from "../../Format.ts";
import { listed } from "../../Listed.ts";
import type { Messages } from "../../Messages.ts";
import { pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("en");

export const device: Messages["device"] = ({ browser, system }) =>
  browser === null || system === null ? (browser ?? system ?? "Unknown device") : `${browser} on ${system}`;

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
  unused: (name) => `${name}, unused days`,
  promotion: (code, name) => `Promotion ${code} – ${name}`,
  registration: (domain, n) =>
    `Registration of ${domain} for ${plural(n, { one: `${n.text} year`, other: `${n.text} years` })}`,
  transfer: (domain, n) =>
    `Transfer of ${domain} with ${plural(n, { one: `${n.text} more year`, other: `${n.text} more years` })}`,
  renewal: (domain, n) => `Renewal of ${domain} for ${plural(n, { one: `${n.text} year`, other: `${n.text} years` })}`,
  forYears: {
    register: (n) => plural(n, { one: `Registration, ${n.text} year`, other: `Registration, ${n.text} years` }),
    transfer: (n) => plural(n, { one: `Transfer, ${n.text} more year`, other: `Transfer, ${n.text} more years` }),
  },
  change: (from, to) => `Change from ${from} to ${to}`,
  changedOptions: (name) => `Changed options of ${name}`,
  priceThen: (price, cycle) => `Price from then on: ${price}, ${cycle}`,
  serviceGoesOn: (name) => `Renewal of ${name}`,
  domainGoesOn: "Renewal",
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
  taxIdConfirmed: "VAT number confirmed, reverse charge",
  paidLate: "Payment overdue",
  neverPaid: "Not paid",
  waived: "Rest waived",
  serviceEnds: "Service not continued",
  handedOver: "Moved to another customer",
  paused: "Not billed during a suspension",
  notRenewed: "Domain not renewed",
  extraEnds: "Extra of the domain ended",
  changeWithdrawn: "Change withdrawn",
  orderWithdrawn: "Order cancelled",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Payment overdue",
  WithParent: () => "Main service suspended",
  Limit: () => "Limit of use for this month reached",
  Staff: ({ note }) => (note === "" ? "Decision by staff" : note),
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
  PayoutRequested: () => "To be paid out to a bank account",
  PayoutReturned: () => "Payout not made",
  Imported: () => "Taken over from the earlier system",
  Adjusted: ({ note }) => note,
});

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverPart[check]));

/** With what somebody signed in, if that is known. */
const signedInWith = ({ list }: Format, ways: ReadonlyArray<SignInWay>): string =>
  Array.isReadonlyArrayEmpty(ways) ? "" : ` (${list(Array.map(ways, (way) => vocabulary.signInWay[way]))})`;

/** What somebody has mails about that concerns how they sign in. */
const noticed = ({ list }: Format, notices: ReadonlyArray<SignInNotice>): string =>
  Array.isReadonlyArrayEmpty(notices) ? "none" : list(Array.map(notices, (notice) => vocabulary.signInNotice[notice]));

const allowed = (format: Format, permissions: ReadonlyArray<ContactPermission>) =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Drafted an invoice of ${format.money(total)}`,
  DraftDeleted: ({ total }) => `Deleted an invoice draft of ${format.money(total)}`,
  DraftEdited: () => "Edited an invoice draft",
  DraftCancelled: () => "Cancelled an invoice draft",
  InvoiceCreated: ({ invoice: number, total }) => `Created invoice ${number} for ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `Issued invoice ${number}`,
  InvoiceEdited: ({ invoice: number }) => `Edited invoice ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Removed items from invoice ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Cancelled invoice ${number}`,
  InvoicePaid: ({ invoice: number }) => `Invoice ${number} paid`,
  LateFeeAdded: ({ invoice: number, fee }) => `Added a late fee of ${format.money(fee)} to invoice ${number}`,
  InvoiceDeferred: ({ invoice: number, due }) => `Extended the due date of invoice ${number} to ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `Sent invoice ${number} again`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === ""
      ? `Cleared the payment provider of invoice ${number}`
      : `Set the payment provider of invoice ${number}: ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `Replaced invoice ${number} with ${by}`,
  InvoiceHeld: ({ invoice: number, hold }) => `Put invoice ${number} on hold: ${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `Took invoice ${number} off hold`,
  InvoiceReopened: ({ invoice: number }) => `Reopened invoice ${number}`,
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
    `Refunded ${format.money(amount)} of payment ${reference} for invoice ${number}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `Turned ${format.money(amount)} of payment ${reference} for invoice ${number} into credit`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `Began to pay ${format.money(amount)} for invoice ${number} through ${gateway}`,
  PaymentFailed: ({ invoice: number, gateway, reason }) =>
    `Paying invoice ${number} through ${gateway} failed: ${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `Charge of ${format.money(amount)} for invoice ${number} through ${gateway}${method === "" ? "" : ` (${method})`} failed: ${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `Refund ${refund} of payment ${payment} through ${gateway} failed: ${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `Received ${format.money(amount)} without an invoice through ${gateway} (${reference})`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `Paid ${format.money(amount)} to the customer through ${gateway} (${reference})`,
  MoneyReturned: ({ amount, reference }) =>
    `Refunded ${format.money(amount)} of payment ${reference} without an invoice`,
  MoneyStruck: ({ amount, reference }) => `Took ${format.money(amount)} of transaction ${reference} out of the books`,
  TransactionEdited: ({ reference }) => `Edited transaction ${reference}`,
  BankStatementRead: ({ account, count }) =>
    plural(format.count(count), {
      one: `Read a bank statement of ${account}: ${format.number(count)} new payment`,
      other: `Read a bank statement of ${account}: ${format.number(count)} new payments`,
    }),
  BankEntriesIgnored: ({ count }) =>
    plural(format.count(count), {
      one: `Ignored ${format.number(count)} payment at the bank`,
      other: `Ignored ${format.number(count)} payments at the bank`,
    }),
  BankEntriesReopened: ({ count }) =>
    plural(format.count(count), {
      one: `Reopened ${format.number(count)} payment at the bank`,
      other: `Reopened ${format.number(count)} payments at the bank`,
    }),
  InvoicesGathered: ({ amount, invoices }) => `Combined ${invoices} into one payment of ${format.money(amount)}`,
  PaymentLinkMade: ({ amount, invoices, recipient, until }) =>
    recipient === null
      ? `Created a payment link for ${invoices}: ${format.money(amount)}, valid until ${format.day(until)}`
      : `Sent a payment link for ${invoices} to ${recipient}: ${format.money(amount)}, valid until ${format.day(until)}`,
  PaymentLinkWithdrawn: ({ invoices, recipient }) =>
    recipient === null
      ? `Withdrew a payment link for ${invoices}`
      : `Withdrew the payment link for ${invoices} to ${recipient}`,
  MethodLinkSent: ({ recipient, until }) =>
    `Asked ${recipient} for a payment method with a link, valid until ${format.day(until)}`,
  MethodLinkWithdrawn: ({ recipient }) => `Withdrew the link for a payment method to ${recipient}`,
  PaymentReminded: ({ amount, invoices }) => `Reminded of ${invoices}: ${format.money(amount)} to pay`,
  PaymentMissing: ({ invoice: number }) => `Payment for invoice ${number} did not arrive in time`,
  CreditAdjusted: ({ amount, note }) => `Changed the credit by ${format.money(amount)}: ${note}`,
  StatementSent: ({ span }) => `Sent the statement for ${format.span(span)}`,
  StatementSendingChosen: ({ every }) =>
    every === null
      ? "Statements of account are no longer sent"
      : every === "monthly"
        ? "Statements of account are sent every month"
        : "Statements of account are sent every quarter",
  CustomerDataExported: ({ parts }) =>
    `Exported account data: ${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `Saved the payment method ${label}`,
  PayMethodsArranged: ({ methods }) => `Payment methods are charged in this order: ${format.list(methods)}`,
  ChargingChosen: () => "Changed how invoices are charged",
  PayMethodRemoved: ({ label }) => `Deleted the payment method ${label}`,
  PayMethodChanged: ({ label }) => `Changed the payment method ${label}`,
  PayMethodLapsed: ({ label }) => `Deleted the payment method ${label}: no longer chargeable`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `Customer disputes ${format.money(amount)} of payment ${payment} (${reference})`,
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
  OrderCancelled: ({ cause, order }) =>
    cause === undefined ? `Cancelled order ${order}` : `Cancelled order ${order}: ${vocabulary.refusalReason[cause]}`,
  OrderMarkedFraud: ({ order }) => `Marked order ${order} as fraudulent`,
  OrderReopened: ({ order }) => `Set order ${order} back to pending`,
  OrderNoted: ({ order }) => `Changed the notes of order ${order}`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `Took the label from order ${order}` : `Gave order ${order} the label “${label}”`,
  OrderLabelsSaved: ({ labels }) =>
    Array.isReadonlyArrayEmpty(labels)
      ? "Deleted all labels for orders"
      : `Changed the labels for orders: ${format.list(labels)}`,
  OrderReferred: ({ order, affiliate }) => `Assigned order ${order} to the affiliate ${affiliate}`,
  OrderNotReferred: ({ order }) => `Removed the affiliate from order ${order}`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `Turned ${format.money(amount)} of invoice ${number} into credit: order ${order} cancelled`,
  ServiceEdited: ({ service }) => `Edited service ${service}`,
  ServicePasswordShown: ({ service }) => `Looked up the password of service ${service}`,
  ServiceFieldPasswordShown: ({ field, service }) => `Looked up the password under “${field}” of service ${service}`,
  MailboxMade: ({ service, address }) => `Made the mailbox ${address} of service ${service}`,
  MailboxChanged: ({ service, address }) => `Changed the mailbox ${address} of service ${service}`,
  MailboxRemoved: ({ service, address }) => `Deleted the mailbox ${address} of service ${service}`,
  SiteForwardsChanged: ({ service }) => `Changed the forwarded addresses of service ${service}`,
  SiteBackupOrdered: ({ service }) => `Ordered a backup of service ${service}`,
  SiteBackupFailed: ({ service }) => `Backup of service ${service} failed`,
  SiteRestoreOrdered: ({ madeAt, service }) =>
    `Ordered service ${service} to be restored from the backup of ${format.moment(madeAt)}`,
  SiteRestored: ({ madeAt, service }) => `Restored service ${service} from the backup of ${format.moment(madeAt)}`,
  SiteRestoreFailed: ({ madeAt, service }) =>
    `Service ${service} was not restored from the backup of ${format.moment(madeAt)}`,
  UnmatchedMailChanged: ({ service }) => `Changed what becomes of mail to unknown addresses of service ${service}`,
  AddressNamed: ({ address, name, service }) =>
    name === null
      ? `Reset the reverse DNS of ${address} of service ${service}`
      : `Set the reverse DNS of ${address} of service ${service} to ${name}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Set up service ${service}`,
      suspend: `Suspended service ${service}`,
      unsuspend: `Resumed service ${service}`,
      terminate: `Terminated service ${service}`,
      change: `Changed the plan of service ${service} at its panel`,
      password: `Changed the password of service ${service}`,
      login: `Signed in to the panel of service ${service}`,
      start: `Started the machine of service ${service}`,
      shutdown: `Shut down the machine of service ${service}`,
      reboot: `Restarted the machine of service ${service}`,
      reinstall: `Reinstalled the machine of service ${service}`,
    })[action],
  ForwardConsentAsked: ({ to }) => `Asked ${to} to agree to forwarded mail`,
  ForwardConsentGiven: ({ by }) => `${by} agreed to forwarded mail`,
  ForwardConsentDeclined: ({ by }) => `${by} declined forwarded mail`,
  PassGiven: ({ service, to, until }) =>
    `Sent ${to} a link to the control panel of ${service}, valid until ${format.moment(until)}`,
  PassWithdrawn: ({ service, to }) => `Ended the access of ${to} to the control panel of ${service}`,
  PassUsed: ({ by, service }) => `Signed in to the control panel of ${service} with the link for ${by}`,
  CancellationRequested: ({ endsOn, service }) => `Set the end of service ${service} to ${format.day(endsOn)}`,
  CancellationDismissed: ({ service }) => `Withdrew the cancellation of service ${service}`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `Lifted the limit of use of service ${service}`
      : `Limited the use of service ${service} to ${format.money(limit)} a month`,
  UsageReported: ({ service }) => `Reported what service ${service} uses`,
  DueDayMoved: ({ service, due }) => `Invoiced service ${service} up to its new due date, ${format.day(due)}`,
  UpgradeApplied: ({ service }) => `Changed the plan of service ${service}`,
  ChangePlanned: ({ service, startsOn }) => `Planned another plan for service ${service} from ${format.day(startsOn)}`,
  ChangeWithdrawn: ({ service }) => `Withdrew the change of service ${service}`,
  ServiceTakenOver: ({ service }) => `Took over service ${service} from its server`,
  ServiceLost: ({ service }) => `Ended service ${service}: no account on its server`,
  ServiceCorrected: ({ service }) => `Aligned service ${service} with its server`,
  ServiceEntered: ({ service }) => `Entered service ${service} by hand`,
  ServiceHandedOver: ({ service, from, to }) => `Moved service ${service} from ${from} to ${to}`,
  PricesChanged: ({ of, count, day }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Planned a new price for ${format.number(count)} service from ${format.day(day)}`,
          other: `Planned new prices for ${format.number(count)} services from ${format.day(day)}`,
        })
      : plural(format.count(count), {
          one: `Planned a new price for ${format.number(count)} domain from ${format.day(day)}`,
          other: `Planned new prices for ${format.number(count)} domains from ${format.day(day)}`,
        }),
  PriceChangeWithdrawn: ({ of, count, day }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Withdrew the new price for ${format.number(count)} service from ${format.day(day)}`,
          other: `Withdrew the new prices for ${format.number(count)} services from ${format.day(day)}`,
        })
      : plural(format.count(count), {
          one: `Withdrew the new price for ${format.number(count)} domain from ${format.day(day)}`,
          other: `Withdrew the new prices for ${format.number(count)} domains from ${format.day(day)}`,
        }),
  DomainEdited: ({ domain }) => `Edited domain ${format.host(domain)}`,
  TransferPrepared: ({ domain }) => `Added the transfer code of ${format.host(domain)}`,
  DomainEntered: ({ domain }) => `Entered domain ${format.host(domain)} by hand`,
  DomainHandedOver: ({ domain, from, to }) => `Moved domain ${format.host(domain)} from ${from} to ${to}`,
  DomainOffered: ({ domain, to, until }) =>
    `Offered the domain ${format.host(domain)} to ${to}, until ${format.day(until)}`,
  DomainOfferWithdrawn: ({ domain, to }) => `Took back the offer of the domain ${format.host(domain)} to ${to}`,
  DomainOfferDeclined: ({ domain, to }) => `Offer of the domain ${format.host(domain)} declined: ${to}`,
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
      sign: `Switched on DNSSEC for ${format.host(domain)}`,
      unsign: `Switched off DNSSEC for ${format.host(domain)}`,
      release: `Handed ${format.host(domain)} over to another registrar`,
      removal: `Requested the deletion of ${format.host(domain)}`,
    })[action],
  ZoneChanged: ({ domain, ...change }) => {
    const { named, way } = outlineOf(change);
    const what = listed(format, named);
    return {
      added: `Added DNS records of ${format.host(domain)}: ${what}`,
      removed: `Deleted DNS records of ${format.host(domain)}: ${what}`,
      changed: `Changed DNS records of ${format.host(domain)}: ${what}`,
    }[way];
  },
  AutoRenewChanged: ({ domain, on }) =>
    on
      ? `Turned on automatic renewal of ${format.host(domain)}`
      : `Turned off automatic renewal of ${format.host(domain)}`,
  DomainExtraOrdered: ({ domain, extra }) => `Ordered ${vocabulary.domainExtra[extra]} for ${format.host(domain)}`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `${vocabulary.domainExtra[extra]} of ${format.host(domain)} ends on ${format.day(endsOn)}`,
  DomainsDiffer: ({ domains }) =>
    `Found differences at registrars: ${plural(format.count(domains), { one: `${format.number(domains)} domain`, other: `${format.number(domains)} domains` })}`,
  AffiliateJoined: () => "Joined the affiliate programme",
  AffiliateCodeChanged: ({ from, to }) => `Changed the affiliate code from ${from} to ${to}`,
  PayoutRequested: ({ account, amount, kind }) =>
    `Requested a payout of ${format.money(amount)} to bank account ${account.ending} (${vocabulary.payoutSource[kind]})`,
  PayoutWithdrawn: ({ amount }) => `Withdrew the request for a payout of ${format.money(amount)}`,
  PayoutDeclined: ({ amount, reason }) => `Declined a payout of ${format.money(amount)}: ${reason}`,
  CommissionPaid: ({ amount }) => `Paid out ${format.money(amount)} of commission as credit`,
  CommissionApproved: ({ amount }) => `Approved ${format.money(amount)} of commission`,
  CommissionReversed: ({ amount }) => `Reversed ${format.money(amount)} of commission`,
  CommissionSettled: ({ amount, reference }) =>
    `Recorded the payout of ${format.money(amount)} of commission (${reference})`,
  BillableAdded: ({ billable }) => `Added the billable item “${billable}”`,
  BillableEdited: ({ billable, cost }) =>
    cost === null
      ? `Changed the billable item “${billable}”`
      : `Changed the billable item “${billable}”: ${format.money(cost.before)} → ${format.money(cost.after)}`,
  BillableStopped: ({ billable }) => `Stopped the billable item “${billable}”`,
  BillableDeleted: ({ billable }) => `Deleted the billable item “${billable}”`,
  QuoteDelivered: ({ quote }) => `Sent quote ${quote}`,
  QuoteMade: ({ quote, recipient, until }) =>
    recipient === null
      ? `Made quote ${quote} for the account owner, valid until ${format.day(until)}`
      : `Sent quote ${quote} to ${recipient}, valid until ${format.day(until)}`,
  QuoteMessaged: ({ quote }) => `Wrote about quote ${quote}`,
  QuoteChangeRequested: ({ quote }) => `Requested a change of quote ${quote}`,
  QuoteRenewalRequested: ({ quote }) => `Requested quote ${quote} again`,
  QuoteAccepted: ({ quote, invoice: number }) => `Accepted quote ${quote}, invoice ${number}`,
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
  TaskRemoved: ({ project, projectTask: task }) => `Deleted the task “${task}” of the project “${project}”`,
  TasksArranged: ({ project }) => `Put the tasks of the project “${project}” in a new order`,
  TaskListTaken: ({ list, project }) => `Added the tasks of the list “${list}” to the project “${project}”`,
  TimerStarted: ({ project }) => `Started a timer in the project “${project}”`,
  TimerStopped: ({ minutes, project }) =>
    `Stopped a timer in the project “${project}” after ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `Entered ${format.minutes(minutes)} of work in the project “${project}”`,
  TimeEdited: ({ project }) => `Edited time worked in the project “${project}”`,
  TimeRemoved: ({ project }) => `Deleted time worked in the project “${project}”`,
  TimeBilled: ({ amount, minutes, project }) =>
    `Billed ${format.minutes(minutes)} of work in the project “${project}” for ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `Added ${file} to the project “${project}”`,
  ProjectFileRemoved: ({ file, project }) => `Deleted ${file} from the project “${project}”`,
  ProjectNoted: ({ project }) => `Wrote to staff in the project “${project}”`,
  ProjectMessaged: ({ project }) => `Wrote to the customer in the project “${project}”`,
  ProjectAnswered: ({ project }) => `Wrote in the project “${project}”`,
  TaskConfirmed: ({ project, projectTask: task }) => `Confirmed the task “${task}” in the project “${project}”`,
  TaskReturned: ({ project, projectTask: task }) => `Gave back the task “${task}” in the project “${project}”`,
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
  TicketMailAdmitted: ({ sender, ticket }) => `Accepted a mail from ${sender} in ticket ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `Declined a mail from ${sender} in ticket ${ticket}`,
  TicketEdited: ({ ticket, changes }) => `Edited ticket ${ticket}: ${Array.join(Array.map(changes, changed), "; ")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `Changed ${format.list(Array.map(fields, (name) => `“${name}”`))} in ticket ${ticket}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `Looked up the password under “${field}” in ticket ${ticket}`,
  TicketDeleted: ({ ticket }) => `Deleted ticket ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `Merged ${format.list(merged)} into ticket ${ticket}`,
  TicketSplit: ({ ticket, into }) => `Moved messages of ticket ${ticket} to the new ticket ${into}`,
  TicketRedacted: ({ ticket }) => `Blacked out words in ticket ${ticket}`,
  TicketMessageDeleted: ({ ticket }) => `Deleted a message in ticket ${ticket}`,
  TicketRuled: ({ rule, ticket }) => `Applied the rule “${rule}” to ticket ${ticket}`,
  TicketPlanned: ({ ticket }) => `Planned an action for ticket ${ticket}`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `Carried out the planned action for ticket ${ticket}`,
      dropped: `Cancelled the planned action for ticket ${ticket}`,
      failed: `Planned action for ticket ${ticket} failed`,
    })[state],
  TicketJudged: ({ ticket }) => `Rated the support in ticket ${ticket}`,
  TicketLinkSent: ({ ticket }) => `Sent a new link to ticket ${ticket}`,
  TicketsClaimed: ({ tickets }) => `Took over tickets from before the account: ${format.list(tickets)}`,
  TicketClosed: ({ ticket }) => `Closed ticket ${ticket}`,
  TicketReopened: ({ ticket }) => `Reopened ticket ${ticket}`,
  AccountCreated: () => "Created the account",
  AccountClosed: () => "Closed the account",
  ClosurePlanned: ({ closesOn, erasesOn }) =>
    erasesOn === null
      ? `Set the account to close on ${format.day(closesOn)}`
      : `Set the account to close on ${format.day(closesOn)}; data erased on ${format.day(erasesOn)}`,
  ClosureWithdrawn: () => "Kept the account open that was to close",
  ErasurePlanned: ({ day }) =>
    day === null ? "Left it open when the customer is erased" : `Set the customer to be erased on ${format.day(day)}`,
  CustomerErased: () => "Erased the customer; accounting records kept",
  CustomersMerged: ({ from }) => `Merged account ${from} into this one`,
  CustomersSplit: ({ from }) => `Split from account ${from} again`,
  DuplicateIgnored: () => "Marked as not the same customer as another account",
  DuplicateRestored: () => "Listed as a possible duplicate of another account again",
  AccountMarked: ({ status }) =>
    ({ active: "Marked the customer as active", inactive: "Marked the customer as inactive" })[status],
  AccountEntered: () => "Switched to this account",
  AccountJoined: () => "Accepted the invitation to the account",
  AccountLeft: () => "Left the account",
  InvitationDeclined: ({ name }) => `Invitation declined: ${name}`,
  InvitationWanted: ({ name }) => `New invitation requested: ${name}`,
  PermissionsRequested: ({ name, permissions }) => `${name} requested permissions: ${allowed(format, permissions)}`,
  PermissionsGranted: ({ name, permissions, until }) =>
    until === null
      ? `Gave ${name} permissions: ${allowed(format, permissions)}`
      : `Gave ${name} permissions until ${format.instant(until)}: ${allowed(format, permissions)}`,
  PermissionsDeclined: ({ name }) => `Declined permissions for ${name}`,
  PermissionsEnded: ({ name }) => `Ended temporary permissions of ${name}`,
  AccountOffered: ({ name, until }) => `Offered the account to ${name}, until ${format.day(until)}`,
  OfferWithdrawn: ({ name }) => `Took back the offer of the account to ${name}`,
  OfferDeclined: ({ name }) => `Offer of the account declined: ${name}`,
  OwnerChanged: ({ owner }) => `Handed the account over to ${owner}`,
  ProfileChanged: ({ parts }) =>
    parts === undefined
      ? "Changed the account details"
      : `Changed in the account details: ${format.list(Array.map(parts, (part) => vocabulary.profileField[part]))}`,
  TermChanged: ({ on, term }) =>
    on ? `Agreed: ${vocabulary.term[term]}` : `No longer agreed: ${vocabulary.term[term]}`,
  GroupChanged: ({ group }) =>
    group === null ? "Removed from the customer group" : `Added to the customer group ${group}`,
  FieldPasswordShown: ({ field }) => `Looked up the password under “${field}”`,
  PayerChanged: ({ payer }) =>
    payer === null ? "Invoices in the name of the customer again" : `Invoices in the name of ${payer}`,
  MailsChosen: () => "Changed the mails to receive",
  CreditUseChosen: ({ isAutomatic }) =>
    isAutomatic ? "Credit is used for new invoices" : "Credit is no longer used for new invoices",
  ReceivingChosen: () => "Changed the delivery of invoices",
  ConsentGiven: ({ choice, words }) => {
    const said = choice === "all" ? "Agreed to news and offers" : "Agreed to news and offers once per quarter";
    return words === null ? said : `${said}: “${words}”`;
  },
  ConsentWithdrawn: () => "Withdrew consent to news and offers",
  EmailChanged: ({ email }) => `Changed the e-mail address to ${email}`,
  EmailChangeRequested: ({ email }) => `Asked to change the e-mail address to ${email}`,
  EmailRestored: ({ email }) => `Took back the e-mail address ${email}`,
  EmailVerified: () => "Confirmed the e-mail address",
  TaxIdConfirmed: ({ taxId }) => `Number ${taxId} confirmed by the tax authority`,
  TaxIdUnknown: ({ taxId }) => `Number ${taxId} unknown to the tax authority`,
  PasswordChanged: () => "Changed the password",
  PasswordRemoved: () => "Removed the password",
  MailCodesAllowed: () => "Turned on codes by mail for signing in",
  MailCodesForbidden: () => "Turned off codes by mail for signing in",
  SignInNoticesChosen: ({ notices }) => `Chose the mails about signing in: ${noticed(format, notices)}`,
  PersonConfirmed: () => "Confirmed identity again",
  PasswordResetRequested: () => "Requested a password reset",
  TotpEnabled: () => "Set up an authenticator",
  TotpDisabled: () => "Removed the authenticator",
  PasskeyAdded: ({ name }) => `Added the passkey ${name}`,
  PasskeyRemoved: ({ name }) => `Deleted the passkey ${name}`,
  RecoveryCodesRenewed: () => "Created new recovery codes",
  RecoveryCodeUsed: () => "Used a recovery code",
  SecondStepsRemoved: () => "Removed two-step sign-in",
  LetIn: ({ device: from }) => `Let in from another device: ${device(from)}`,
  LetInRefused: ({ device: from }) => `Refused to let in: ${device(from)}`,
  SecondStepsEnding: ({ reason }) => `Two-step sign-in is to end: ${reason}`,
  SecondStepsKept: () => "Kept two-step sign-in",
  SignedIn: ({ device: from, ways }) => `Signed in: ${device(from)}${signedInWith(format, ways)}`,
  SignInFailed: ({ device: from, guessed }) => `Failed to sign in: ${device(from)} (${vocabulary.guessed[guessed]})`,
  SessionsEnded: ({ name, sessions }) =>
    `Signed ${name} out in ${plural(format.count(sessions), { one: `${format.number(sessions)} place`, other: `${format.number(sessions)} places` })}`,
  EntryLinkMade: ({ name }) => `Created a sign-in link for ${name}`,
  PhonePinMade: () => "Created a telephone PIN",
  IdentityConnected: ({ name }) => `Connected an account at ${name}`,
  IdentityDisconnected: ({ name }) => `Disconnected the account at ${name}`,
  ApplicationAllowed: ({ name }) => `Allowed the application ${name}`,
  ApplicationWithdrawn: ({ name }) => `Revoked the access of ${name}`,
  ApplicationSecretRenewed: ({ name }) => `Renewed the secret of ${name}`,
  ApiKeyReplaced: ({ name, until }) => `Replaced API key ${name}; the one before works until ${format.day(until)}`,
  SecretReplaced: ({ name, secret }) => `Replaced “${secret}” of ${name}`,
  SigningKeyReplaced: () => "Replaced the signing key for applications",
  CalendarShared: () => "Made an iCal address for the calendar",
  CalendarUnshared: () => "Revoked the iCal address of the calendar",
  ColleagueLeft: ({ name }) => `Locked the account of ${name}`,
  SiteClosingPlanned: ({ endsAt, startsAt }) =>
    endsAt === null
      ? `Planned to close the pages from ${format.instant(startsAt)}`
      : `Planned to close the pages: ${format.instants({ from: startsAt, until: endsAt })}`,
  SiteClosingDropped: ({ startsAt }) => `Cancelled the closing of the pages planned for ${format.instant(startsAt)}`,
  SiteOpened: () => "Opened the pages for customers",
  ColleagueLeaving: ({ at, name }) => `Planned to lock the account of ${name} on ${format.instant(at)}`,
  ColleagueStays: ({ name }) => `Called off locking the account of ${name}`,
  ColleagueReturned: ({ name }) => `Unlocked the account of ${name}`,
  AccessRequested: () => "Requested further permissions",
  AccessDeclined: ({ name }) => `Declined the permission request of ${name}`,
  LookedAsRole: ({ name }) => `Looked at everything as the role ${name}`,
  PhonePinCompared: ({ isRight }) => (isRight ? "Telephone PIN correct" : "Telephone PIN wrong"),
  PhoneCodeSent: () => "Code for a call sent",
  PhoneCodeHeard: () => "Code for a call correct",
  EntryLinksAllowed: ({ on }) => (on ? "Allowed sign-in links" : "Disallowed sign-in links"),
  SignInServiceSwitched: ({ on, service }) =>
    on ? `Offered sign-in with ${service}` : `Stopped offering sign-in with ${service}`,
  MailsSwitched: ({ on }) => (on ? "Resumed all mails" : "Stopped all mails"),
  MailReturned: ({ reason, recipient }) => `Mail to ${recipient} returned: ${reason}`,
  VisitorBlocked: ({ network }) => `Staff sign-in from ${network} blocked for a while: too many failed attempts`,
  ErrandBegun: ({ as, mayChange, minutes, reason }) => {
    const errand = `Opened the account as ${as} for ${format.minutes(minutes)}, ${mayChange ? "with changes" : "read-only"}`;
    return reason === "" ? errand : `${errand}: ${reason}`;
  },
  TodoAdded: ({ todo }) => `Added the to-do “${todo}”`,
  TodoEdited: ({ todo }) => `Edited the to-do “${todo}”`,
  TodoHanded: ({ from, to, todo }) => {
    if (to === null)
      return from === null ? `Left the to-do “${todo}” to everyone` : `Took the to-do “${todo}” from ${from}`;
    return from === null ? `Gave the to-do “${todo}” to ${to}` : `Passed the to-do “${todo}” from ${from} to ${to}`;
  },
  TodoDone: ({ todo }) => `Marked the to-do “${todo}” as done`,
  TodoReopened: ({ todo }) => `Marked the to-do “${todo}” as not done`,
  TodoStepDone: ({ step, todo }) => `Marked the step “${step}” of the to-do “${todo}” as done`,
  TodoStepReopened: ({ step, todo }) => `Marked the step “${step}” of the to-do “${todo}” as not done`,
  TodoRemoved: ({ todo }) => `Deleted the to-do “${todo}”`,
  RecordSaved: ({ record, name }) => `Saved ${records[record]} ${name}`,
  IssueTold: ({ name, status }) => `Network issue “${name}”: ${vocabulary.issueStatus[status]}`,
  FollowingChanged: () => "Changed the notifications about the network",
  NameWatched: ({ domain }) => `Watched the domain ${format.host(domain)}`,
  NameUnwatched: ({ domain }) => `Stopped watching the domain ${format.host(domain)}`,
  WatchedNameFree: ({ domain }) => `The watched domain ${format.host(domain)} is available`,
  StockAwaited: ({ name, quantity }) => `Joined the waiting list: ${format.number(quantity)} × ${name}`,
  StockForgone: ({ name }) => `Left the waiting list: ${name}`,
  StockKept: ({ name, quantity, until }) =>
    `Reserved for the waiting list until ${format.instant(until)}: ${format.number(quantity)} × ${name}`,
  StockReleased: ({ name, quantity }) => `Reservation for the waiting list ended: ${format.number(quantity)} × ${name}`,
  IssueFollowed: ({ name }) => `Subscribed to the network issue “${name}”`,
  IssueUnfollowed: ({ name }) => `Unsubscribed from the network issue “${name}”`,
  FollowerAdded: () => "Network status followed by a visitor",
  FollowerRemoved: () => "Network status no longer followed by a visitor",
  ServerSilent: ({ checks, name }) => `Server ${name} not available: ${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `Server ${name} available again: ${asked(format, checks)}`,
  ServerEntered: ({ name }) => `Signed in to the panel of server ${name}`,
  CertificateTrusted: ({ fingerprint, name }) => `Trusted the certificate ${fingerprint} of server ${name}`,
  RecordDeleted: ({ record, name }) => `Deleted ${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `Changed a page text (${endonyms[language]}): ${text}`,
  ArticleSaved: ({ name }) => `Saved help article “${name}”`,
  ArticleWritten: ({ language, name }) => `Wrote help article “${name}” (${endonyms[language]})`,
  ArticlePublished: ({ languages, name }) =>
    `Published help article “${name}” (${format.list(Array.map(languages, (language) => endonyms[language]))})`,
  TranslationRemoved: ({ language, name }) => `Deleted a translation of help article “${name}” (${endonyms[language]})`,
  RecordsArranged: ({ record }) => `Changed the order: ${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) =>
    `Made ${plural(format.count(count), { one: `${format.number(count)} promotion code`, other: `${format.number(count)} promotion codes` })} that begin with ${prefix}`,
  ProductTried: ({ name, server }) => `Tested the setup of ${name} on ${server}`,
  CostsChanged: ({ registrar, extensions }) =>
    `${registrar} asks something else for ${plural(format.count(extensions), { one: `${format.number(extensions)} extension`, other: `${format.number(extensions)} extensions` })}`,
  PricesAdopted: ({ extensions }) =>
    `Made the prices of ${plural(format.count(extensions), { one: `${format.number(extensions)} extension`, other: `${format.number(extensions)} extensions` })} from what they cost`,
  ExtensionsChanged: ({ extensions }) =>
    `Changed ${plural(format.count(extensions), { one: `${format.number(extensions)} domain extension`, other: `${format.number(extensions)} domain extensions` })}`,
  UnionRulesAdded: ({ rules }) =>
    `Added ${plural(format.count(rules), { one: `${format.number(rules)} tax rule`, other: `${format.number(rules)} tax rules` })} for the European Union`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `Adopted the exchange rates of the European Central Bank of ${format.day(day)}; prices adjusted`
      : `Adopted the exchange rates of the European Central Bank of ${format.day(day)}`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Tax rate of ${format.country(country)} changed from ${format.rate(before)} to ${format.rate(rate)}`,
  JobFailed: ({ task, subject }) => `Failed job: ${vocabulary.task[task]}${subject === "" ? "" : ` (${subject})`}`,
  JobRetried: ({ task, subject }) => `Retried a failed job: ${vocabulary.task[task]} (${subject})`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]} (${subject})`;
    if (to === null) return from === null ? `Left work to everyone: ${work}` : `Took work from ${from}: ${work}`;
    return from === null ? `Gave work to ${to}: ${work}` : `Passed work from ${from} to ${to}: ${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `Removed the due day of work: ${vocabulary.queueKind[kind]} (${subject})`
      : `Set the due day of work to ${format.day(dueOn)}: ${vocabulary.queueKind[kind]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Dismissed a failed job: ${vocabulary.task[task]} (${subject})`,
  TaskPostponed: ({ name, note, task, until }) => {
    const what = `${vocabulary.scheduledTask[task]}, ${name}${note === "" ? "" : ` – ${note}`}`;
    return until === null ? `Skipped once: ${what}` : `Postponed until ${format.day(until)}: ${what}`;
  },
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null
      ? "Started the daily work by hand"
      : `Started tasks of the daily work by hand: ${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `Sent a test through the notification ${hook}`,
  ReportsSent: ({ reports }) => `Sent reports: ${reports}`,
  BooksHandedOver: ({ entries, month }) =>
    `Handed over the books of ${format.month(month)}: ${plural(format.count(entries), { one: `${format.number(entries)} entry`, other: `${format.number(entries)} entries` })}`,
  BooksTakenBack: ({ month }) => `Undid a handover of the books of ${format.month(month)}`,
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
    `Requested a new check of ${plural(format.count(services), { one: `the domain of ${format.number(services)} hosting service`, other: `the domains of ${format.number(services)} hosting services` })}`,
  FileHomeChanged: ({ fileKind, store }) =>
    `Changed the file storage: ${vocabulary.fileKind[fileKind]} → ${store ?? "this server"}`,
  FilesMoved: ({ fileKind, files }) =>
    `Moved ${plural(format.count(files), { one: `${format.number(files)} file`, other: `${format.number(files)} files` })}: ${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null
      ? "Turned off daily backups"
      : `Daily backups to ${where}, kept for ${plural(format.count(keepDays), { one: `${format.number(keepDays)} day`, other: `${format.number(keepDays)} days` })}`,
  BackupKeyMade: () => "Created a new key for the backup server",
  BackupMade: ({ name, size }) => `Made the backup ${name} (${format.fileSize(size)})`,
  BackupTaken: ({ name }) => `Downloaded the backup ${name}`,
  ImportDone: ({ added, source }) =>
    `Took over ${plural(format.count(added), { one: `${format.number(added)} record`, other: `${format.number(added)} records` })} from ${source}`,
  VersionChanged: ({ backup, from, to }) =>
    from === null
      ? `Updated the plugins of wsctl ${to}; backup before: ${backup}`
      : `Updated wsctl from ${from} to ${to}; backup before: ${backup}`,
  NoteAdded: ({ sticky }) => (sticky ? "Added a pinned note" : "Added a note"),
  NoteEdited: ({ sticky }) => (sticky ? "Edited a pinned note" : "Edited a note"),
  NoteRemoved: () => "Deleted a note",
  AccountFileAdded: ({ shared, title }) =>
    shared ? `Shared the file “${title}” with the customer` : `Added the file “${title}”`,
  AccountFileChanged: ({ shared, title }) =>
    shared
      ? `Edited the file “${title}”, visible to the customer`
      : `Edited the file “${title}”, visible to staff only`,
  AccountFileRemoved: ({ title }) => `Deleted the file “${title}”`,
  TicketFeeProposed: ({ amount, description, ticket }) =>
    `Proposed “${description}” for ${format.money(amount)} in ticket ${ticket}`,
  TicketFeeAccepted: ({ amount, description, ticket }) =>
    `Accepted “${description}” for ${format.money(amount)} in ticket ${ticket}`,
  TicketFeeDeclined: ({ amount, description, ticket }) =>
    `Declined “${description}” for ${format.money(amount)} in ticket ${ticket}`,
  TicketFeeWithdrawn: ({ amount, description, ticket }) =>
    `Withdrew “${description}” for ${format.money(amount)} in ticket ${ticket}`,
  ProjectAgreed: ({ amount, project }) => `Agreed on ${format.money(amount)} for the project “${project}”`,
  ProjectPriceBilled: ({ amount, project }) => `Billed the project “${project}” for ${format.money(amount)}`,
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
  block: "blocking rule",
  trustedNetwork: "network on the allow list",
  identity_provider: "sign-in service",
  captcha: "bot protection",
  application: "application",
  accessPoint: "Peppol access point",
  authority: "tax authority",
  staffNote: "note",
  calendarEvent: "event",
  campaign: "campaign",
  cannedReply: "canned reply",
  category: "category",
  contact: "contact",
  currency: "currency",
  customer: "customer",
  customerGroup: "customer group",
  department: "department",
  dispatch: "regular sending",
  domain: "domain",
  followUp: "follow-up",
  extensionCategory: "extension category",
  field: "custom field",
  download: "download",
  export: "export",
  gateway: "payment provider",
  hook: "notification",
  mailAccount: "mail account",
  mailFilter: "mail filter",
  networkIssue: "network issue",
  optionGroup: "option group",
  order: "order",
  plugin: "plugin",
  picture: "picture",
  product: "product",
  productGroup: "product group",
  projectStatus: "project status",
  promotion: "promotion",
  quote: "quote",
  registrar: "registrar",
  role: "role",
  savedView: "view",
  server: "server",
  serverGroup: "server group",
  service: "service",
  store: "bucket",
  settings: "settings",
  taskList: "task list",
  taxRule: "tax rule",
  template: "mail template",
  ticketRule: "ticket rule",
  ticketStatus: "ticket status",
  tld: "domain extension",
  user: "person",
};

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "Prefix of the first name server",
  secondPrefix: "Prefix of the second name server",
  prefixHint: "ns1 → ns1.example.com",
};

export const installation: Messages["installation"] = {
  full: "Full access",
  support: "Support",
  billing: "Billing",
  onHold: "On hold",
  inProgress: "In progress",
  notSetUp: "wsctl is not set up yet; the link for it is in the output of the server",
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

export const objection: Messages["objection"] = {
  fact: (name, value) => `${name}: ${value}`,
  subject: (number) => `Correction of invoice ${number}`,
  kind: "Type",
  expected: "Expected amount",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `To be set up: ${service}`,
      suspend: `To be suspended: ${service}`,
      unsuspend: `To be resumed: ${service}`,
      terminate: `To be terminated: ${service}`,
      change: `To be changed: ${service}`,
    })[action],
  note: "No panel; nothing changed on a server",
};
