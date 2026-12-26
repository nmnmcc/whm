/**
 * What stands in each mail of wsctl, from top to bottom. A mail is a record:
 * its subject says what has happened, then come the values with their names,
 * and at the end the page where the reader goes on. Sentences are only there
 * where a value is not enough, above all in what protects an account.
 *
 * That is the same in every language, so a catalog only has the subjects, the
 * names of the values, and the sentences. What comes of both are templates in
 * the form of Mustache: `{{name}}` stands for a fact, and what is between
 * `{{#name}}` and `{{/name}}` is only said if there is that fact.
 */
import { Array, Option, Predicate, Record } from "effect";

import { given } from "#domain/MailText";
import type { Draft, WordedName } from "#domain/Message";
import type { Variable } from "#domain/Templates";

/** What stands behind a name, for each that is not that of a fact by itself. */
const others = {
  account: "customer",
  answer: "event",
  atMost: "total",
  begin: "at",
  chargedNow: "invoice",
  changedBy: "amount",
  chargedOn: "day",
  closesOn: "day",
  dated: "day",
  endsAt: "until",
  erasedOn: "until",
  expectedEnd: "until",
  firstDue: "dueOn",
  key: "description",
  keptUntil: "until",
  lastUsed: "at",
  forwarded: "mailbox",
  linkUntil: "validUntil",
  lockedUntil: "until",
  mailUser: "mailbox",
  newAddress: "email",
  openUntil: "until",
  plans: "change",
  soFar: "amount",
  takenBackUntil: "until",
  transaction: "reference",
  triedAs: "email",
  work: "description",
} as const satisfies Record<string, Variable>;

/** The facts that stand in a line of their own by the name that they have. */
type Plain = Extract<
  Variable,
  | "actor"
  | "amount"
  | "at"
  | "awaitedUntil"
  | "balance"
  | "chargeOn"
  | "closing"
  | "credit"
  | "customer"
  | "daysLate"
  | "deposit"
  | "device"
  | "domain"
  | "dueBy"
  | "dueOn"
  | "earned"
  | "email"
  | "ending"
  | "endsOn"
  | "event"
  | "expiresOn"
  | "failures"
  | "file"
  | "holder"
  | "holdings"
  | "included"
  | "invited"
  | "invoice"
  | "ip"
  | "issuedOn"
  | "limit"
  | "maturing"
  | "member"
  | "metric"
  | "name"
  | "nameservers"
  | "network"
  | "note"
  | "opinion"
  | "origin"
  | "other"
  | "owner"
  | "paidOn"
  | "paidOut"
  | "payMethod"
  | "payable"
  | "payment"
  | "period"
  | "permissions"
  | "project"
  | "provider"
  | "reason"
  | "reference"
  | "referred"
  | "renewableUntil"
  | "renewal"
  | "resumesOn"
  | "rest"
  | "restOn"
  | "rule"
  | "server"
  | "status"
  | "subject"
  | "suspendOn"
  | "task"
  | "taxId"
  | "time"
  | "total"
  | "until"
  | "used"
  | "username"
  | "validUntil"
>;

/** The values that are made of more than one fact. */
const joined = {
  price: { value: "{{price}} · {{cycle}}", needs: "price" },
  renewsOn: { value: "{{renewsOn}}{{#price}} · {{price}}{{/price}}", needs: "renewsOn" },
  service: { value: "{{product}}{{#domain}} · {{domain}}{{/domain}}", needs: "product" },
} as const satisfies Record<string, { readonly value: string; readonly needs: Variable }>;

/** Names with which no fact stands: they are above other lines, or their value is the same for everybody. */
type Fixed = "heldBack" | "incoming" | "outgoing" | "password";

/** The names of values. */
export type Label = Plain | keyof typeof joined | keyof typeof others | Fixed;

/** What only a sentence can say. */
export type Said =
  | "apart"
  | "ask_code"
  | "beyond"
  | "blocked"
  | "closed"
  | "closes"
  | "code_by_mail"
  | "credit_back"
  | "deleted"
  | "domain_ended"
  | "domain_expired"
  | "draft_waits"
  | "first_come"
  | "follow"
  | "forward_consent"
  | "former_links"
  | "former_methods"
  | "goes_on"
  | "held"
  | "invitation_expired"
  | "key_replaced"
  | "locked_password"
  | "locked_step"
  | "mailbox_password"
  | "mails_elsewhere"
  | "merged"
  | "new_password"
  | "new_price"
  | "next_in_line"
  | "no_more_billed"
  | "now_billed"
  | "old_address"
  | "open_ways"
  | "password_stays"
  | "phone_code"
  | "refund_booked"
  | "reopen"
  | "returned"
  | "shared"
  | "sign_out"
  | "split"
  | "step_ending"
  | "take_back"
  | "taxed"
  | "transfer_again"
  | "transfer_code"
  | "transfer_consent"
  | "unknown"
  | "unread"
  | "unseen"
  | "waiting";

/** The mails that stand in a conversation, which mail programs know by its subject. They have a title besides. */
export type Titled =
  | "StaffAnswerUnsent"
  | "StaffAssignment"
  | "StaffHeldMail"
  | "StaffMention"
  | "StaffReplyDue"
  | "StaffTicket"
  | "StaffTicketNews"
  | "StaffTicketRule"
  | "TicketClosed"
  | "TicketFee"
  | "TicketLink"
  | "TicketOpened"
  | "TicketReplied";

/** What a language says in the mails. */
export interface LetterWords {
  readonly subject: Readonly<Record<WordedName, string>>;
  readonly title: Readonly<Record<Titled, string>>;
  readonly label: Readonly<Record<Label, string>>;
  readonly said: Readonly<Record<Said, string>>;
  /** Puts a name in front of a value. */
  readonly item: (name: string, value: string) => string;
}

/** A part of a mail, which stands by itself between two empty lines. */
type Part = (words: LetterWords) => string;

const lines = (...texts: ReadonlyArray<string>): string => Array.join(texts, "\n");

const isJoined = (label: Label): label is keyof typeof joined => label in joined;
const isOther = (label: Label): label is keyof typeof others => label in others;

/** A line that is left out where its fact is missing. */
interface Maybe {
  readonly maybe: Exclude<Label, Fixed>;
}
const maybe = (label: Maybe["maybe"]): Maybe => ({ maybe: label });

const lineOf = (label: Maybe["maybe"], { item, label: names }: LetterWords): string =>
  item(names[label], isJoined(label) ? joined[label].value : `{{${isOther(label) ? others[label] : label}}}`);

/** There is a password, which no mail has unless the operator has written one that does. */
const passwordApart: Part = ({ item, label, said }) => given("password", item(label.password, said.apart));

/** Values below each other, each with its name in front. */
const rows =
  (...entries: ReadonlyArray<Maybe | Maybe["maybe"] | Part>): Part =>
  (words) =>
    lines(
      ...Array.map(entries, (entry) => {
        if (Predicate.isString(entry)) return lineOf(entry, words);
        if (Predicate.isFunction(entry)) return entry(words);
        const { maybe: label } = entry;
        const needs = isJoined(label) ? joined[label].needs : isOther(label) ? others[label] : label;
        return given(needs, lineOf(label, words));
      }),
    );

const say =
  (key: Said): Part =>
  ({ said }) =>
    said[key];

const plain =
  (text: string): Part =>
  () =>
    text;

const link = plain("{{link}}");
const code = plain("{{code}}");
const message = plain("{{message}}");
const details = plain(given("details", "{{details}}"));

/** What something costs, line by line, and below that all of it. */
const cost: Part = (words) => lines("{{items}}", lineOf("total", words));

/** What a person wrote, below their name. */
const saidBy = (who: "actor" | "customer"): Part => plain(`{{${who}}}{{#at}}, {{at}}{{/at}}\n{{message}}`);
const by = (who: "actor" | "customer"): Part => plain(`{{${who}}}\n{{message}}`);

/** With what a mail program gets to a mailbox. The two lines are the same everywhere, as no server has others. */
const mailServers: Part = (words) =>
  lines(
    rows("mailUser", maybe("server"))(words),
    words.item(words.label.incoming, "IMAP, 993, SSL/TLS"),
    words.item(words.label.outgoing, "SMTP, 465, SSL/TLS"),
  );

const parts: Readonly<Record<WordedName, ReadonlyArray<Part>>> = {
  Welcome: [rows(maybe("name"), "email"), link],
  VerifyEmail: [rows("email", "until"), link],
  ResetPassword: [rows("email", maybe("device"), maybe("origin"), "until"), say("password_stays"), link],
  SignInCode: [code, rows("until", "device", "origin"), say("ask_code")],
  AccountCode: [code, rows("email", "until", "device", "origin"), say("ask_code")],
  PhoneCode: [code, rows("until"), say("phone_code")],
  MailCodesOff: [rows("device", "origin"), say("open_ways")],
  SignInServiceOff: [rows("email"), say("code_by_mail"), link],
  PasswordLocked: [rows("lockedUntil", "device", "origin"), say("locked_password")],
  SecondStepLocked: [rows("lockedUntil", "device", "origin"), say("locked_step"), link],
  SecondStepsEnding: [rows("endsAt"), say("step_ending"), link],
  Invitation: [rows("email", "until"), link],
  AccountInvitation: [rows("account", "until"), link],
  InvitationDeclined: [rows("invited", "account")],
  InvitationWanted: [rows("invited", "account"), say("invitation_expired"), link],
  PermissionsRequested: [rows("member", "account", "permissions", "time", maybe("reason")), link],
  PermissionsGranted: [rows("account", "permissions", maybe("until")), link],
  PermissionsDeclined: [rows("account", "permissions")],
  EmailChanged: [rows("newAddress"), say("old_address"), say("unknown")],
  EmailReplaced: [rows("newAddress", "takenBackUntil"), say("take_back"), link],
  SignInChanged: [say("new_password")],
  NewSignIn: [rows("at", "device", "origin"), say("sign_out"), link],
  AddressChanged: [rows("newAddress"), say("mails_elsewhere"), say("unknown")],
  OwnerChanged: [rows("account", "owner"), say("former_methods"), say("unknown")],
  AccountsMerged: [rows("account", "other", "email"), say("merged"), say("unknown")],
  AccountsSplit: [rows("account", "other", "email"), say("split"), say("unknown")],
  AccountOffered: [rows("account", "owner", "openUntil"), link],
  OfferDeclined: [rows("invited", "account")],
  AccountCloses: [rows("account", "closesOn", maybe("erasedOn")), say("closes"), say("unknown"), link],
  AccountClosed: [rows("account", maybe("erasedOn")), say("closed"), say("unknown")],
  SignatureWanted: [rows("file", maybe("dueOn")), link],
  OrderConfirmation: [cost, link],
  OrderCancelled: [message, link],
  InvoiceCreated: [cost, rows("issuedOn", "dueOn", "balance", maybe("chargeOn"), maybe("payMethod")), link],
  InvoiceReminder: [rows("balance", "dueOn", maybe("chargeOn"), maybe("payMethod")), link],
  InvoiceOverdue: [rows("balance", "dueOn", maybe("holdings"), maybe("suspendOn")), link],
  InvoicePaid: [rows("total", "paidOn", maybe("payMethod")), link],
  PaymentPending: [rows("invoice", "balance", "awaitedUntil"), link],
  PaymentFailed: [
    rows("balance", "dueOn", maybe("payMethod"), maybe("reason"), maybe("chargeOn"), maybe("suspendOn")),
    link,
  ],
  ChargeAhead: [rows("balance", "chargedOn", "payMethod"), link],
  ChargeImpossible: [rows("balance", "dueOn"), link],
  PayMethodEnding: [rows("payMethod", "validUntil"), link],
  PaymentReminder: [rows("invoice", "balance", "dueOn", maybe("daysLate"), maybe("awaitedUntil")), link],
  PaymentRequested: [rows("invoice", "balance", "firstDue"), link],
  PaymentShared: [say("shared"), message, rows("invoice", "balance", "dueOn", "linkUntil"), link],
  SharedPaid: [rows("customer", "invoice", "total")],
  MethodRequested: [rows("account", maybe("chargedNow"), maybe("balance"), "linkUntil"), say("unseen"), link],
  PaymentRefunded: [rows("amount", "invoice"), link],
  PaymentCredited: [rows("amount", "invoice"), link],
  PaymentRecorded: [rows("amount", "dated", maybe("transaction"), maybe("invoice"), maybe("credit")), link],
  PayoutRecorded: [rows("amount", "dated", maybe("transaction"), maybe("credit")), link],
  CreditChanged: [rows("changedBy", "reason", "credit"), link],
  CreditNoteIssued: [rows("note", "invoice", "total", "reason"), link],
  DebitNoteIssued: [rows("note", "invoice", "total", "reason", "balance", "dueOn"), link],
  ServiceWelcome: [
    rows(
      maybe("domain"),
      maybe("server"),
      maybe("ip"),
      maybe("nameservers"),
      maybe("username"),
      passwordApart,
      maybe("renewsOn"),
    ),
    link,
  ],
  ServicePassword: [rows("service", "until"), link],
  ForwardRequested: [rows("customer", "forwarded", "linkUntil"), say("forward_consent"), link],
  PassGiven: [rows("service", "customer", "linkUntil"), link],
  MailboxSettings: [mailServers, say("mailbox_password")],
  ServiceSuspended: [rows("service", "reason", maybe("resumesOn")), link],
  ServiceUnsuspended: [rows("service"), link],
  ServiceChanged: [rows("service", maybe("price")), link],
  PricesChanged: [plain("{{items}}"), rows(maybe("reason")), say("new_price"), link],
  UsageWarning: [rows("service", "metric", "used", "included"), say("beyond"), link],
  UsageLimitReached: [rows("service", "soFar", "limit"), say("goes_on"), link],
  CancellationReceived: [rows("service", maybe("endsOn")), say("deleted"), link],
  ServiceEnding: [rows("service", "endsOn", maybe("reason")), say("deleted"), link],
  LastDayAhead: [rows("service", "endsOn", maybe("plans")), say("deleted"), link],
  ServiceEnded: [rows("service")],
  HoldingsGiven: [rows("holdings"), say("no_more_billed"), say("unknown")],
  HoldingsTaken: [rows("holdings"), say("now_billed"), link],
  DomainRegistered: [rows("domain", maybe("expiresOn")), link],
  TransferCodeMissing: [rows("domain"), say("transfer_code"), link],
  DomainTransferBegun: [rows("domain"), say("transfer_consent"), link],
  DomainTransferred: [rows("domain", maybe("expiresOn")), link],
  DomainTransferFailed: [rows("domain", maybe("reason")), say("transfer_again"), link],
  DomainRenewed: [rows("domain", maybe("expiresOn")), link],
  DomainFree: [rows("domain"), say("first_come"), link],
  DomainOffered: [rows("domain", maybe("expiresOn"), "openUntil"), link],
  DomainOfferDeclined: [rows("invited", "domain")],
  DomainExpiring: [
    rows("domain", "expiresOn", "renewal", maybe("invoice"), maybe("balance"), maybe("dueOn"), "renewableUntil"),
    link,
  ],
  DomainExpired: [
    rows("domain", "expiresOn", "renewableUntil", "renewal", maybe("invoice"), maybe("balance")),
    say("domain_expired"),
    link,
  ],
  DomainEnded: [rows("domain", "expiresOn"), say("domain_ended")],
  TicketOpened: [rows("subject"), link],
  TicketReplied: [saidBy("actor"), link],
  TicketLink: [rows("subject", "validUntil"), say("former_links"), link],
  TicketFee: [rows("work", "atMost", "validUntil"), link],
  TicketClosed: [rows("subject", maybe("opinion")), say("reopen"), link],
  TicketOpinion: [rows("subject"), link],
  MailRefused: [rows(maybe("subject"), "reason"), say("unread")],
  IssueTold: [message, rows("status", maybe("expectedEnd")), link],
  WorkAhead: [rows("begin", maybe("expectedEnd")), message, link],
  IssueSummary: [message, link],
  StockWaitInvited: [say("waiting"), rows("validUntil"), link],
  StockArrived: [rows("keptUntil"), say("next_in_line"), link],
  FollowerInvited: [say("follow"), rows("validUntil"), link],
  QuoteDelivered: [rows("subject"), cost, rows("validUntil"), link],
  QuoteShared: [rows("customer", "subject"), plain(given("message", "{{message}}")), cost, rows("validUntil"), link],
  QuoteEnding: [rows("subject"), cost, rows("validUntil"), link],
  QuoteAccepted: [rows("subject"), cost, rows(maybe("deposit"), "dueOn", maybe("rest"), maybe("restOn")), link],
  QuoteMessage: [rows("subject"), by("actor"), link],
  ProjectMessage: [by("actor"), link],
  TaskWaiting: [rows("project", "task", maybe("dueOn")), link],
  TaskAnswered: [rows("project", "task", "answer"), details, message, link],
  CommissionPaid: [rows("amount")],
  PayoutRequested: [rows("amount", "holder", "ending"), say("unknown")],
  PayoutSent: [rows("amount", "holder", "ending", "reference")],
  PayoutDeclined: [rows("amount", "reason"), say("credit_back")],
  AffiliateMonthly: [rows("referred", "earned", "paidOut"), rows("payable", "maturing"), link],
  Statement: [rows("period", "closing"), link],
  TaxIdUnknown: [rows("taxId"), say("taxed"), link],
  StaffNewOrder: [rows("customer"), cost, link],
  StaffTicket: [by("customer"), link],
  StaffHeldMail: [say("held"), by("customer"), link],
  StaffAssignment: [by("customer"), link],
  StaffCancellation: [rows("customer", "service", "endsOn", maybe("reason")), link],
  StaffQuoteAnswered: [rows("customer", "subject", "answer", "total"), link],
  StaffQuoteMessage: [rows("customer", "subject", maybe("event")), details, message, link],
  StaffProfileChanged: [plain("{{changes}}"), link],
  StaffFileReceived: [rows("customer", "file"), link],
  StaffReplyDue: [rows("dueBy"), by("customer"), link],
  StaffAnswerUnsent: [rows("reason"), say("draft_waits"), by("customer"), link],
  StaffTicketRule: [rows("rule"), by("customer"), link],
  StaffTicketNews: [rows("actor", "event"), message, link],
  StaffMention: [by("actor"), link],
  StaffProjectNews: [rows("actor", "event"), link],
  StaffProjectMention: [by("actor"), link],
  StaffNoteMention: [by("actor"), link],
  StaffDigest: [plain("{{#entries}}\n{{at}} · {{subject}}\n{{link}}\n\n{{/entries}}")],
  StaffFailure: [rows("task", maybe("subject"), "reason"), link],
  StaffTodo: [rows(maybe("dueOn")), details, link],
  StaffView: [details, link],
  StaffReports: [
    rows("period"),
    plain(
      "{{#reports}}\n{{report}}\n{{details}}\n{{#reason}}\n{{reason}}\n{{/reason}}\n{{#link}}\n{{link}}\n{{/link}}\n\n{{/reports}}",
    ),
  ],
  StaffSummary: [
    plain("{{details}}"),
    rows(maybe("failures")),
    ({ label }) => given("heldBack", lines(label.heldBack, "{{heldBack}}")),
    link,
  ],
  StaffEvent: [plain("{{details}}"), link],
  StaffDispute: [rows("customer", "amount", "payment", "provider", "reason", maybe("dueBy")), link],
  StaffDisputeDecided: [rows("customer", "amount", "payment", "provider"), plain("{{event}}"), link],
  StaffRefundFailed: [rows("customer"), plain("{{event}}"), say("refund_booked"), link],
  StaffDelivery: [rows("customer", maybe("reason")), link],
  StaffMailReturned: [rows("email", maybe("customer"), "reason"), say("returned"), link],
  StaffCampaignHalted: [rows("reason"), link],
  StaffServer: [link],
  StaffVisitorBlocked: [rows("network", "triedAs", "lockedUntil"), say("blocked"), link],
  StaffDomains: [plain("{{items}}"), link],
  StaffKeyEnding: [rows("key", "ending", "endsAt", maybe("lastUsed")), say("key_replaced"), link],
};

/** What begins the first line of a text that has its own title. */
const heading = "# ";

/** The templates of all mails in the words of a language. */
export const draftsOf = (words: LetterWords): Readonly<Record<WordedName, Draft>> => {
  const titles: Readonly<Record<string, string>> = words.title;
  return Record.map(parts, (of, name) => ({
    subject: words.subject[name],
    body: Array.join(
      [
        ...Option.match(Record.get(titles, name), { onNone: () => [], onSome: (title) => [`${heading}${title}`] }),
        ...Array.map(of, (part) => part(words)),
      ],
      "\n\n",
    ),
  }));
};
