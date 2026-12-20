import type { RecordKind } from "#domain/Activity";

import type { Messages } from "../../Messages.ts";
import { pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("en");

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Invoice ${number} – ${company}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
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
  quote: (number, subject) => `Quote ${number}: ${subject}`,
  times: (count, what) => `${count} × ${what}`,
  lateFee: "Fee for late payment",
  funds: "Account credit",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Overdue on payment",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Used for invoice ${number}`,
  Overpaid: ({ invoice: number }) => `Overpayment of invoice ${number}`,
  FundsAdded: ({ invoice: number }) => `Bought with invoice ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Returned from cancelled invoice ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Returned from reduced invoice ${number}`,
  PaymentCredited: ({ payment }) => `Refund of payment ${payment}`,
  RefundTaken: ({ refund }) => `Paid back with refund ${refund}`,
  WrittenOff: ({ refund }) => `Written off: refund ${refund} included credit already spent`,
  Downgraded: ({ service }) => `Unused time of ${service}`,
  Commission: () => "Affiliate commission",
  Adjusted: ({ note }) => note,
});

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Wrote the draft of an invoice for ${format.money(total)}`,
  DraftEdited: () => "Edited the draft of an invoice",
  DraftCancelled: () => "Cancelled the draft of an invoice",
  InvoiceCreated: ({ invoice: number, total }) => `Created invoice ${number} for ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `Issued invoice ${number}`,
  InvoiceEdited: ({ invoice: number }) => `Edited invoice ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Removed items from invoice ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Cancelled invoice ${number}`,
  InvoiceWaived: ({ invoice: number }) => `Waived invoice ${number}: what it was for is free of charge`,
  InvoicePaid: ({ invoice: number }) => `Invoice ${number} was paid`,
  LateFeeAdded: ({ invoice: number, fee }) => `Added a late fee of ${format.money(fee)} to invoice ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `Received ${format.money(amount)} for invoice ${number} through ${gateway} (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `Paid back ${format.money(amount)} of payment ${reference} for invoice ${number}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `Turned ${format.money(amount)} of payment ${reference} for invoice ${number} into credit`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `Could not charge invoice ${number} through ${gateway}: ${reason}`,
  CreditAdjusted: ({ amount, note }) => `Changed the credit by ${format.money(amount)}: ${note}`,
  PayMethodKept: ({ label }) => `Saved the payment method ${label}`,
  PayMethodPreferred: ({ label }) => `Chose the payment method ${label} for automatic payments`,
  PayMethodRemoved: ({ label }) => `Removed the payment method ${label}`,
  OrderPlaced: ({ order }) => `Placed order ${order}`,
  OrderAccepted: ({ order }) => `Accepted order ${order}`,
  OrderCancelled: ({ order }) => `Cancelled order ${order}`,
  OrderMarkedFraud: ({ order }) => `Marked order ${order} as fraudulent`,
  ServiceEdited: ({ service }) => `Edited service ${service}`,
  ServicePasswordShown: ({ service }) => `Looked up the password of service ${service}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Set up service ${service}`,
      suspend: `Suspended service ${service}`,
      unsuspend: `Lifted the suspension of service ${service}`,
      terminate: `Deleted service ${service}`,
      change: `Changed the plan of service ${service} at its panel`,
      password: `Changed the password of service ${service}`,
      login: `Signed in to the panel of service ${service}`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Requested the immediate cancellation of service ${service}`,
      end_of_period: `Requested the cancellation of service ${service} at the end of its term`,
    })[kind],
  CancellationDismissed: ({ service }) => `Dismissed the cancellation of service ${service}`,
  UpgradeApplied: ({ service }) => `Changed the plan of service ${service}`,
  AddonOrdered: ({ service, addon }) => `Ordered the add-on ${addon} for service ${service}`,
  DomainEdited: ({ domain }) => `Edited domain ${format.host(domain)}`,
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
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    on
      ? `Turned on automatic renewal of ${format.host(domain)}`
      : `Turned off automatic renewal of ${format.host(domain)}`,
  AffiliateJoined: () => "Joined the affiliate programme",
  CommissionPaid: ({ amount }) => `Paid out ${format.money(amount)} of commission as credit`,
  CommissionApproved: ({ amount }) => `Approved ${format.money(amount)} of commission`,
  CommissionReversed: ({ amount }) => `Reversed ${format.money(amount)} of commission`,
  CommissionSettled: ({ amount, reference }) =>
    `Noted that ${format.money(amount)} of commission was paid out (${reference})`,
  QuoteDelivered: ({ quote }) => `Sent quote ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `Accepted quote ${quote}, invoiced as ${number}`,
  QuoteDeclined: ({ quote }) => `Declined quote ${quote}`,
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
  TicketEdited: ({ ticket }) => `Edited ticket ${ticket}`,
  TicketClosed: ({ ticket }) => `Closed ticket ${ticket}`,
  AccountCreated: () => "Created the account",
  AccountClosed: () => "Closed the account",
  AccountMarked: ({ status }) =>
    ({ active: "Marked the customer as active", inactive: "Marked the customer as inactive" })[status],
  AccountEntered: () => "Went on in this account",
  AccountJoined: () => "Accepted the invitation to the account",
  AccountLeft: () => "Left the account",
  OwnerChanged: ({ owner }) => `Handed the account over to ${owner}`,
  ProfileChanged: () => "Changed the account details",
  PayerChanged: ({ payer }) =>
    payer === null ? "Has invoices written to the customer again" : `Has invoices written to ${payer}`,
  MailsChosen: () => "Chose which mails to get",
  ConsentGiven: ({ words }) => (words === null ? "Wants news and offers" : `Wants news and offers: “${words}”`),
  ConsentWithdrawn: () => "Wants no more news and offers",
  EmailChanged: ({ email }) => `Changed the e-mail address to ${email}`,
  EmailVerified: () => "Confirmed the e-mail address",
  TaxIdConfirmed: ({ taxId }) => `The tax authority confirmed the number ${taxId}`,
  TaxIdUnknown: ({ taxId }) => `The tax authority does not know the number ${taxId}`,
  PasswordChanged: () => "Changed the password",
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
  PhonePinCompared: ({ isRight }) => (isRight ? "The right telephone PIN was said" : "A wrong telephone PIN was said"),
  EntryLinksAllowed: ({ on }) => (on ? "Allowed links that sign in" : "Refused links that sign in"),
  VisitorBlocked: ({ network }) =>
    `Nobody can sign in as staff from ${network} for a while after too many failed attempts`,
  ActingBegun: () => "Began to act for the customer",
  RecordSaved: ({ record, name }) => `Saved ${records[record]} ${name}`,
  RecordDeleted: ({ record, name }) => `Deleted ${records[record]} ${name}`,
  RecordsArranged: ({ record }) => `Changed the order: ${records[record]}`,
  UnionRulesAdded: ({ rules }) =>
    `Added ${plural(format.count(rules), { one: `${format.number(rules)} tax rule`, other: `${format.number(rules)} tax rules` })} for the European Union`,
  TaxRateChanged: ({ before, country, rate }) =>
    `The tax rate of ${format.country(country)} went from ${format.rate(before)} to ${format.rate(rate)}`,
  JobRetried: ({ task, subject }) => `Had a failed task done again: ${vocabulary.task[task]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Dismissed a failed task: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: () => "Started the daily work by hand",
  DailyWorkDone: ({ failures }) =>
    failures === 0
      ? "Finished the daily work"
      : `Finished the daily work with ${plural(format.count(failures), {
          one: `${format.number(failures)} failure`,
          other: `${format.number(failures)} failures`,
        })}`,
});

const records: Readonly<Record<RecordKind, string>> = {
  addon: "add-on",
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
  authority: "tax authority",
  cannedReply: "canned reply",
  category: "category",
  contact: "contact",
  currency: "currency",
  customer: "customer",
  customerGroup: "customer group",
  department: "department",
  gateway: "payment provider",
  mailAccount: "mail account",
  mailFilter: "mail filter",
  networkIssue: "network issue",
  optionGroup: "option group",
  product: "product",
  productGroup: "product group",
  promotion: "promotion",
  quote: "quote",
  registrar: "registrar",
  role: "role",
  server: "server",
  settings: "settings",
  taxRule: "tax rule",
  template: "mail template",
  tld: "domain extension",
  user: "person",
};

export const installation: Messages["installation"] = {
  full: "Full access",
  support: "Support",
  billing: "Billing",
};
