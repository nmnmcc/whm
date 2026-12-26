/**
 * The business rules of the operator. They are stored as one document, in
 * which whatever is missing has the value of a fresh installation.
 */
import { Array, Effect, Predicate, Record, Schema, Struct } from "effect";

import { Address } from "./Address.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Nameservers } from "./Cart.ts";
import { Charge } from "./Charge.ts";
import { completed } from "./Completed.ts";
import { PremiumPricing } from "./Costs.ts";
import { monthsOf, type Recurring } from "./Cycle.ts";
import { LimitedTask } from "./DailyWork.ts";
import { FileNamePattern, PaperChoice } from "./Documents.ts";
import { BankAccount, type BankDetails, Bic, Format, Untaxed } from "./Electronic.ts";
import { FrameParts, Menu, OwnLink, SocialAccount, StartPanel, StartParts } from "./Front.ts";
import { DepartmentId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Color, Corners, LookFile, Palette, usualColor } from "./Look.ts";
import { GatewayName, MachineAction } from "./Modules.ts";
import { Network } from "./Network.ts";
import { areDistinct, Series } from "./Numbering.ts";
import { OwnScript, Statistics } from "./Others.ts";
import { OwnAmount, PositiveOwnAmount } from "./OwnAmount.ts";
import { OwnWords } from "./OwnWords.ts";
import { PanelLinks } from "./PanelLinks.ts";
import { minimumLength } from "./Password.ts";
import { ParticipantId } from "./Peppol.ts";
import { dialledIn, Phone } from "./Phone.ts";
import { expects, fitting } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { Registrant } from "./Registrant.ts";
import { DaysAhead, earliest } from "./Renewals.ts";
import { ShareNetwork } from "./Sharing.ts";
import { NumberPattern } from "./Support.ts";
import { CountryCode, Email, Extension, Line, Notes, OptionalLine, WebAddress } from "./Text.ts";
import { inEach, MaybeLine, TranslatedNotes } from "./Translated.ts";
import {
  type DocumentKind,
  LockableField,
  ProfileField,
  ProjectPart,
  OutdatedText,
  Readers,
  RegistrationMode,
} from "./Vocabulary.ts";

/** A rule with the value that it has until somebody chooses another. */
export const setting = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);

export const AccountNames = Schema.Literals(["domain", "random"]);

/** What a rule counts that is a number, unless its name says that already. */
export const RuleUnit = Schema.Literals(["days", "hours", "months", "megabytes", "money", "named"]);
export type RuleUnit = typeof RuleUnit.Type;

/** Marks a number with what it counts, so that it can be changed wherever the rule stands, and not only among its like. */
export const counts = "wsctl/counts";

const counting = (unit: RuleUnit, minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum })).annotate({ [counts]: unit });

const Money = OwnAmount.annotate({ [counts]: "money" satisfies RuleUnit });

const Days = counting("days", 0, 3650);
/** For how long something is kept. A slip must not empty a log in the next night. */
const Age = counting("days", 30, 36_500);
const Months = counting("months", 1, 1200);
const NoticeDays = Schema.UniqueArray(Days).check(Schema.isMaxLength(10));
const Hours = counting("hours", 1, 8760);
/** A day that every month has. */
const DayOfMonth = counting("named", 1, 28);

/** What is renewed, as far as it is invoiced earlier or later: what is paid several times a year, once in one or more, and domains. */
export const Renewed = Schema.Literals(["months", "years", "domains"]);
export type Renewed = typeof Renewed.Type;
export const renewedAs = (cycle: Recurring): Renewed => (monthsOf(cycle) < 12 ? "months" : "years");

const FileExtension = Schema.String.check(Schema.isPattern(/^\.[a-z0-9]{1,10}$/, expects("file_extension")));

/** The number of an account in the books, as programs for accounting take it. */
export const AccountNumber = Schema.String.check(Schema.isPattern(/^\d{4,8}$/, expects("account_number")));

/**
 * Where the books put each kind of money. Programs for accounting tell an
 * account of the ledger from one of a person by its length, so all have one.
 */
export const BookAccounts = Schema.Struct({
  /** What customers owe. */
  receivable: AccountNumber,
  /** What customers have paid in advance, as credit. */
  credit: AccountNumber,
  /**
   * Revenue that is taxed, by the rate of its tax. An account with a country is for buyers there whose tax has that
   * rate, and comes before one without.
   */
  revenue: Schema.Array(
    Schema.Struct({ rate: Rate.Rate, country: Schema.optionalKey(CountryCode), account: AccountNumber }),
  ).check(Schema.isMaxLength(200)),
  untaxed: AccountNumber,
  reverseCharge: AccountNumber,
  tax: AccountNumber,
  /** Where the money of a way to pay arrives. That of a way without an account of its own arrives as from elsewhere. */
  money: Schema.Record(GatewayName, AccountNumber),
  /** Where money arrives that came another way, as staff entered it. */
  elsewhere: AccountNumber,
  /** Money that staff noted without giving it to an invoice or to the credit of the customer. */
  noted: AccountNumber,
  /** What payment providers keep of a payment. */
  fees: AccountNumber,
  /** Credit that is given away, and what is written off. */
  grants: AccountNumber,
}).check(
  fitting("receivable", "same_length", (accounts) =>
    Array.every(
      [
        ...Record.values(Struct.omit(accounts, ["money", "revenue"])),
        ...Record.values(accounts.money),
        ...Array.map(accounts.revenue, Struct.get("account")),
      ],
      ({ length }) => length === accounts.receivable.length,
    ),
  ),
);
export type BookAccounts = typeof BookAccounts.Type;

/** What a tax consultant who uses DATEV needs to import the books. */
export const Datev = Schema.Struct({
  consultant: Schema.Int.check(Schema.isBetween({ minimum: 1001, maximum: 9_999_999 })),
  client: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 99_999 })),
  /** The month in which the fiscal year begins, January being 1. */
  yearBegins: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 12 })),
});
export type Datev = typeof Datev.Type;
const extensionsUpTo = (most: number) => Schema.UniqueArray(Extension).check(Schema.isMaxLength(most));

interface Ending {
  readonly suspendAfter: number | null;
  readonly terminateAfter: number | null;
}

/** Nobody's services are deleted without a warning. */
const warnsFirst = ({ suspendAfter, terminateAfter }: Ending): boolean =>
  Predicate.isNull(terminateAfter) || (Predicate.isNotNull(suspendAfter) && terminateAfter > suspendAfter);

/** How the numbers of each kind of document look if the operator wants nothing else. */
export const usualSeries: Readonly<Record<DocumentKind, typeof Series.Encoded>> = {
  invoice: { format: "INV-{NUMBER}", restarts: "never" },
  proforma: { format: "PF-{NUMBER}", restarts: "never" },
  credit_note: { format: "CN-{NUMBER}", restarts: "never" },
  debit_note: { format: "DN-{NUMBER}", restarts: "never" },
};

interface Exemption {
  readonly untaxedCategory: Untaxed | null;
  readonly untaxedReason: Readonly<Record<string, string>>;
}

/** An exemption has to be explained, as the standard has no code for each reason. */
const explainsExemption = ({ untaxedCategory, untaxedReason }: Exemption): boolean =>
  untaxedCategory !== "E" || Array.some(Record.values(untaxedReason), (reason) => reason !== "");

type Numbering = Readonly<
  Record<"creditNoteNumbers" | "debitNoteNumbers" | "proformaNumbers", Pick<Series, "format"> | null>
> & {
  readonly invoiceNumbers: Pick<Series, "format">;
};

/** Two documents with the same number would be taken for one. */
const numbersDiffer = ({ creditNoteNumbers, debitNoteNumbers, invoiceNumbers, proformaNumbers }: Numbering): boolean =>
  areDistinct([invoiceNumbers, proformaNumbers, creditNoteNumbers, debitNoteNumbers]);

const fits = [
  fitting<Ending>("terminateAfter", "termination_after_suspension", warnsFirst),
  fitting<Numbering>("invoiceNumbers", "number_formats", numbersDiffer),
  fitting<Exemption>("untaxedReason", "some_language", explainsExemption),
] as const;

/** The departments that the rules name. */
export const departmentsIn = ({ handWork, objections }: Pick<Settings, "handWork" | "objections">) =>
  Array.filter([handWork, objections?.departmentId ?? null], Predicate.isNotNull);

/**
 * Which rules do not fit others. A form does not send such rules, but some of those that wait in the draft may not fit
 * without the rest.
 */
export const misfits = (rules: Ending & Exemption & Numbering) =>
  Array.filter(
    [
      {
        rule: "terminateAfter",
        others: ["suspendAfter"],
        shape: "termination_after_suspension",
        isRight: warnsFirst(rules),
      },
      {
        rule: "invoiceNumbers",
        others: ["proformaNumbers", "creditNoteNumbers", "debitNoteNumbers"],
        shape: "number_formats",
        isRight: numbersDiffer(rules),
      },
      {
        rule: "untaxedReason",
        others: ["untaxedCategory"],
        shape: "some_language",
        isRight: explainsExemption(rules),
      },
    ] as const,
    ({ isRight }) => !isRight,
  );

/**
 * What decides who gets in, what of others runs on the pages, and what is deleted for good. Whoever could change that
 * could get in as anybody, or have what they did forgotten, so only those may who can do everything already.
 */
const safeguards = {
  /** Whether everyone has to show more than a password. Who has not set that up yet can do nothing else before. */
  staffSecondStep: setting(Schema.Boolean, false),
  customerSecondStep: setting(Schema.Boolean, false),

  /** How long a password has to be that someone chooses, and how many of their former ones they cannot choose again. */
  passwordLength: setting(counting("named", minimumLength, 64), minimumLength),
  passwordHistory: setting(counting("named", 0, 10), 4),
  /** Whether a service that knows leaked passwords is asked as well. It is not told the password. */
  askForLeaks: setting(Schema.Boolean, false),
  entryLinks: setting(Schema.Boolean, false),
  phonePin: setting(Schema.Boolean, false),
  /** Whether staff who have forgotten their password can have a link sent by themselves. */
  staffReset: setting(Schema.Boolean, true),

  /** After how many failed tries nobody signs in as staff from a network, and for how many minutes. */
  blockStaffAfter: setting(Schema.NullOr(counting("named", 1, 100)), 3),
  blockStaffFor: setting(counting("named", 1, 10_080), 15),
  /** Where staff and their programs have to be to get in. If no network is named, they get in from anywhere. */
  staffNetworks: setting(Schema.Array(Network).check(Schema.isMaxLength(50)), []),

  /** How long somebody stays signed in who does nothing meanwhile, and how long in any case. */
  staffIdleMinutes: setting(counting("named", 15, 10_080), 720),
  staffSessionHours: setting(counting("named", 1, 720), 168),
  customerIdleHours: setting(counting("named", 1, 2160), 336),
  customerSessionDays: setting(counting("named", 1, 365), 90),

  /** Whether search engines may list the pages that everyone can read. */
  indexed: setting(Schema.Boolean, true),
  /** The service that counts visits on the pages for customers, and whether visitors are asked first. */
  statistics: setting(Schema.NullOr(Statistics), null),
  statisticsAsks: setting(Schema.Boolean, true),
  /** A script of another maker on the pages for customers, such as that of a chat. */
  ownScript: setting(Schema.NullOr(OwnScript), null),
  /** The own websites of the operator, whose pages may ask the store for prices. */
  websites: setting(Schema.Array(WebAddress).check(Schema.isMaxLength(10)), []),

  /** After how many days something is deleted, if it is at all. */
  deleteActivitiesAfter: setting(Schema.NullOr(Age), null),
  deleteMailsAfter: setting(Schema.NullOr(Age), null),
  deleteAttachmentsAfter: setting(Schema.NullOr(Age), null),
  deleteTicketsAfter: setting(Schema.NullOr(Age), null),
  /**
   * After how many months without a payment an account that is inactive or
   * closed is erased, if it is at all. One that has never paid is erased at once.
   */
  eraseAccountsAfter: setting(Schema.NullOr(Months), null),
  /** Whether those who can get into no other account go with it. */
  eraseLoneUsers: setting(Schema.Boolean, false),
};

const usual = {
  companyName: setting(Line, "wsctl"),
  /** Where answers of customers go, and what concerns the staff. */
  companyEmail: setting(Schema.NullOr(Email), null),
  /** Where the company is. Addresses in its country are written without its name, and it has the taxes of home. */
  companyAddress: setting(Schema.NullOr(Address), null),
  companyTaxId: setting(OptionalLine, ""),
  /** For visitors whose language wsctl does not speak, and for what is not translated into another. */
  language: setting(Language, "en"),
  /** Decides when a day begins. */
  timeZone: setting(Schema.TimeZoneNamedFromString, "UTC"),
  termsUrl: setting(Schema.NullOr(WebAddress), null),
  privacyUrl: setting(Schema.NullOr(WebAddress), null),

  /** The colour of the company, from which all others follow. */
  brandColor: setting(Color, usualColor),
  brandPalette: setting(Palette, "close"),
  brandCorners: setting(Corners, "sharp"),
  /** The files of the look, each of which was sent before. Without a logo the name of the company stands there. */
  logo: setting(Schema.NullOr(LookFile), null),
  /** The logo on dark pages. */
  darkLogo: setting(Schema.NullOr(LookFile), null),
  /** The logo in mails and documents, which show no drawings. */
  paperLogo: setting(Schema.NullOr(LookFile), null),
  /** The icon in the tab. Without one wsctl draws it. */
  icon: setting(Schema.NullOr(LookFile), null),
  /** The typeface of the pages. */
  typeface: setting(Schema.NullOr(LookFile), null),

  /** A style sheet for the pages for customers. Staff never get it, so that nobody loses the way back. */
  ownStyles: setting(Notes, ""),

  /** Whether the pages for customers are closed, and what they say then, or where they send everyone. */
  maintenance: setting(Schema.Boolean, false),
  maintenanceText: setting(TranslatedNotes, {}),
  maintenanceUrl: setting(Schema.NullOr(WebAddress), null),

  /** What visitors read on the first page, where its part `headline` is. */
  startHeadline: setting(MaybeLine, {}),
  startText: setting(TranslatedNotes, {}),
  /** What is on the first page, from top to bottom, and what of it is shown. */
  startParts: setting(StartParts, [
    { part: "headline", isShown: true },
    { part: "panels", isShown: true },
    { part: "domains", isShown: true },
    { part: "products", isShown: true },
    { part: "status", isShown: true },
    { part: "news", isShown: true },
    { part: "help", isShown: false },
  ]),
  startPanels: setting(Schema.Array(StartPanel).check(Schema.isMaxLength(24)), []),

  /** What stands around every page: the texts above and below it, the menu, the links and the accounts. */
  frameParts: setting(FrameParts, { header: true, menu: true, links: true, accounts: true, footer: true }),
  menu: setting(Menu, [
    { _tag: "Page", page: "Store" },
    { _tag: "Page", page: "DomainSearch" },
    { _tag: "Page", page: "Help" },
    { _tag: "Page", page: "News" },
    { _tag: "Page", page: "Status" },
  ]),
  /** Links at the foot of each page, such as a legal notice where the law demands one. */
  footerLinks: setting(Schema.Array(OwnLink).check(Schema.isMaxLength(20)), []),
  socialAccounts: setting(Schema.Array(SocialAccount).check(Schema.isMaxLength(24)), []),
  /** An announcement above every page for customers, and the last day on which it is there. */
  pageHeader: setting(TranslatedNotes, {}),
  pageHeaderUntil: setting(Schema.NullOr(CalendarDate), null),
  /** A text below every page for customers. */
  pageFooter: setting(TranslatedNotes, {}),

  documentPaper: setting(PaperChoice, "reader"),
  /** In millimetres. */
  documentLogoWidth: setting(counting("named", 10, 120), 45),
  /** Stand at the top of the first page and at the foot of each. */
  documentHeader: setting(TranslatedNotes, {}),
  documentFooter: setting(TranslatedNotes, {}),
  /** Whether documents that wait for money say to which bank account it goes. */
  documentsNameAccount: setting(Schema.Boolean, true),
  documentFileName: setting(FileNamePattern, "{{title}}-{{number}}"),
  mailsCarryDocuments: setting(Schema.Boolean, true),

  invoiceNumbers: setting(Series, usualSeries.invoice),
  /** What is not paid is a proforma with such a number, and becomes an invoice with its payment. */
  proformaNumbers: setting(Schema.NullOr(Series), null),
  /** Without numbers of their own, corrections count on with the invoices. */
  creditNoteNumbers: setting(Schema.NullOr(Series), usualSeries.credit_note),
  debitNoteNumbers: setting(Schema.NullOr(Series), usualSeries.debit_note),
  /** Who pays for a year needs more time than who pays for a month. */
  invoiceDaysBefore: setting(Schema.Record(Renewed, Days), { months: 14, years: 14, domains: 14 }),
  /** Whether every customer pays for everything on the day of the month on which they have registered. */
  billOnRegistrationDay: setting(Schema.Boolean, false),
  /** Whether customers can renew their services before they get the invoice for it, and how early. */
  renewAhead: setting(Schema.Boolean, false),
  renewAheadDays: setting(DaysAhead, earliest),
  /** A service has no second unpaid invoice. What was missed is invoiced later, one period a day. */
  onlyOneUnpaid: setting(Schema.Boolean, false),
  remindDaysBefore: setting(Schema.NullOr(Days), 7),
  /** How many days before a quote ends its reader is reminded of it. */
  remindQuotes: setting(Schema.NullOr(Days), 3),
  overdueNoticeDays: setting(Schema.Array(Days).check(Schema.isMaxLength(20)), [1, 3, 7]),
  applyCredit: setting(Schema.Boolean, true),
  /** How much credit customers can buy at once, and up to which balance, in the currency of the operator. */
  creditMinimum: setting(Schema.NullOr(Money), null),
  creditMaximum: setting(Schema.NullOr(Money), null),
  creditLimit: setting(Schema.NullOr(Money), null),
  /** The amounts that are proposed to customers who buy credit. */
  creditSteps: setting(Schema.Array(PositiveOwnAmount).check(Schema.isMaxLength(6), Schema.isUnique()), []),
  creditNeedsOrder: setting(Schema.Boolean, false),
  /** Whether customers can have their credit sent to a bank account. */
  creditToBank: setting(Schema.Boolean, false),
  groupLines: setting(Schema.Boolean, true),
  /** Whether customers can pay several invoices at once. Staff can always ask them to. */
  jointPayments: setting(Schema.Boolean, true),
  /** For how many days wsctl waits for a transfer that a customer has announced, once for each invoice. */
  transferDays: setting(Schema.NullOr(Days), 7),
  /**
   * By how many days after the one on which an invoice is due customers can move its charge. They never can as far as the
   * day on which a late fee, a suspension or an end would come. With null they cannot move it.
   */
  postponeDays: setting(Schema.NullOr(Days), 7),
  /**
   * The department that looks into it when a customer says that an invoice is wrong, and for how many days the invoice is
   * left alone meanwhile. With null they write a ticket as about anything else.
   */
  objections: setting(Schema.NullOr(Schema.Struct({ departmentId: DepartmentId, days: Days })), null),
  chargeDaysBefore: setting(Days, 0),
  /** Counted from the first try. Processors count declined tries, so they are not made every day. */
  chargeAgain: setting(
    Schema.NullOr(
      Schema.Struct({
        every: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 90 })),
        times: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
      }),
    ),
    { every: 3, times: 3 },
  ),
  /** Otherwise an invoice is paid in the way of its service or order, if it has one. */
  gatewayChoice: setting(Schema.Boolean, true),
  /** Otherwise only staff remove what is kept, so that renewals are charged as agreed. */
  payMethodsRemovable: setting(Schema.Boolean, true),
  /** The day of the month on which those whose card ends in it are told. */
  endingNoticeDay: setting(Schema.NullOr(DayOfMonth), 1),
  /** Otherwise a card is forgotten in the month after its last one. */
  keepExpiredMethods: setting(Schema.Boolean, true),
  lateFee: setting(
    /** The minimum is in the currency of the operator, as a fixed fee is. */
    Schema.NullOr(Schema.Struct({ after: Days, fee: Charge, minimum: Schema.NullOr(OwnAmount) })),
    null,
  ),
  /** Nothing was paid for them, and they are for nothing that goes on. */
  cancelInvoicesAfter: setting(Schema.NullOr(Days), null),
  suspendAfter: setting(Schema.NullOr(Days), 3),
  unsuspendWhenPaid: setting(Schema.Boolean, true),
  terminateAfter: setting(Schema.NullOr(Days), null),
  cancelOrdersAfter: setting(Schema.NullOr(Days), null),
  /** How many days before a service ends by itself its customer is reminded of that. */
  remindLastDay: setting(Schema.NullOr(Days), 3),
  restAfter: setting(Schema.NullOr(Days), 90),
  creditDowngrades: setting(Schema.Boolean, false),
  /** What customers may do to their machines themselves, where the panel can. */
  customerActions: setting(Schema.UniqueArray(MachineAction), []),
  /** The department that gets a ticket when something is to be done by hand for a service without a panel. */
  handWork: setting(Schema.NullOr(DepartmentId), null),
  /** Whether the names of new accounts at panels come from their domain or are random. */
  accountNames: setting(AccountNames, "domain"),
  /** Of new passwords of accounts at panels. */
  panelPasswordLength: setting(counting("named", 12, 64), 20),
  panelPasswordSigns: setting(Schema.Boolean, true),
  acceptPaidOrders: setting(Schema.Boolean, true),
  /** Whether orders of customers without a running service wait until staff have looked at them. */
  checkNewCustomers: setting(Schema.Boolean, false),
  mailFirstInvoice: setting(Schema.Boolean, true),
  /** How many days customers have for the first invoice of an order. */
  firstInvoiceDays: setting(Days, 0),
  /** How many days before they pay a new price customers have to be told of it. */
  priceNoticeDays: setting(Days, 30),

  taxes: setting(Schema.Boolean, false),
  taxInclusive: setting(Schema.Boolean, false),
  taxCompound: setting(Schema.Boolean, false),
  /** Some countries want each tax rounded for each line, and others once for the whole invoice. */
  taxPerLine: setting(Schema.Boolean, false),
  taxDomains: setting(Schema.Boolean, false),
  taxLateFees: setting(Schema.Boolean, false),
  /** Whether a line that staff write by hand is taxed, until they say otherwise at the line. */
  taxWrittenLines: setting(Schema.Boolean, true),

  /** Who can make an account: everyone, whoever orders something, or nobody but staff for them. */
  registration: setting(RegistrationMode, "open"),
  verifyEmail: setting(Schema.Boolean, false),
  requiredFields: setting(Schema.Array(ProfileField), []),
  lockedFields: setting(Schema.Array(LockableField), []),
  askForConsent: setting(Schema.Boolean, true),
  /** What stands beside the box, if the words of wsctl are not enough. */
  consentText: setting(MaybeLine, {}),
  chooseMails: setting(Schema.Boolean, false),
  cancellation: setting(Schema.Boolean, true),
  /** Links in the panels of services to pages here. A panel that cannot show them leaves them out. */
  panelLinks: setting(PanelLinks, []),

  affiliates: setting(Schema.Boolean, false),
  commission: setting(Charge, { _tag: "Share", rate: Rate.Rate.make(10_000) }),
  commissionMaturesAfter: setting(Days, 30),
  minimumPayout: setting(Money, OwnAmount.make(2500)),
  /** Whether affiliates can have their commission sent to a bank account, and not only have it as credit. */
  commissionToBank: setting(Schema.Boolean, false),

  closeTicketsAfter: setting(Schema.NullOr(Hours), 72),
  /** How the numbers of tickets are made, such as `{{year}}-{{number}}`. */
  ticketNumbers: setting(NumberPattern, "{{code}}"),
  /** Whether a customer who writes again waits since their first message that nobody has answered. */
  keepPlaceInQueue: setting(Schema.Boolean, true),
  /** In which order the messages of a ticket stand. */
  latestMessageFirst: setting(Schema.Boolean, false),
  /** Otherwise a mail to a closed ticket is refused. */
  reopenByMail: setting(Schema.Boolean, true),
  /** Whether those who are named in a mail besides get copies of the ticket from then on. */
  copiesByMail: setting(Schema.Boolean, false),
  attachmentTypes: setting(Schema.Array(FileExtension), [
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".pdf",
    ".txt",
    ".log",
    ".zip",
  ]),
  attachmentMegabytes: setting(counting("megabytes", 1, 100), 8),

  /** Who sees the state of the network. Customers learn in their account what their own services suffer from in any case. */
  networkReaders: setting(Readers, "everyone"),
  /** The networks on which readers can tell others about the news. */
  shareOn: setting(Schema.UniqueArray(ShareNetwork), []),
  /** What readers of the help get while a translation is outdated: what it says, or what the original says by now. */
  outdatedArticles: setting(OutdatedText, "translation"),

  /** Whether staff keep projects here at all. */
  projects: setting(Schema.Boolean, false),
  /** What an hour of work costs when nothing else was agreed, in the currency of the operator. */
  projectRate: setting(Schema.NullOr(Money), null),
  /** What customers see of their projects: nothing at all, or how they stand and the parts that are chosen. */
  projectsShown: setting(Schema.NullOr(Schema.UniqueArray(ProjectPart)), null),

  /** How large a file can be that customers can download. */
  downloadMegabytes: setting(counting("megabytes", 1, 2000), 100),

  /** Gets a copy of every mail, which its readers do not see. */
  copyOfAll: setting(Schema.NullOr(Email), null),
  /** Who sends what goes to the staff. Without a name it is the company. */
  staffSender: setting(OptionalLine, ""),
  /** Stands above every mail to customers. */
  mailHeader: setting(TranslatedNotes, {}),
  /** Ends every mail of wsctl to customers, or stands where a text says `{{signature}}`. */
  mailSignature: setting(TranslatedNotes, {}),
  /** Stands below every mail to customers, after the name and the address of the company. */
  mailFooter: setting(TranslatedNotes, {}),

  /** How many days before and after its expiry someone is told of a domain. */
  domainNoticesBefore: setting(NoticeDays, [30, 7]),
  domainNoticesAfter: setting(NoticeDays, [3]),
  /** After how many hours a registrar is asked about a domain again, and about one that has not come yet. */
  syncDomainsEvery: setting(Hours, 24),
  syncComingEvery: setting(Hours, 4),
  /** Whether the record of a domain follows its registrar. Otherwise staff decide about each difference. */
  followRegistrars: setting(Schema.Boolean, true),
  /** Whether names in other letters than a to z are sold, where the registrar registers them. */
  internationalNames: setting(Schema.Boolean, true),
  /** How many days before its expiry the renewal of a domain is due. */
  domainsDueBefore: setting(counting("days", 0, 60), 0),
  /** Where a new domain leads if its customer does not say. Without any the registrar decides. */
  nameservers: setting(Nameservers, []),
  /** Who looks after all domains for their registrants. Without anyone the registrants do so themselves. */
  domainContact: setting(Schema.NullOr(Registrant), null),
  /** Whether an expired domain can still be renewed for a while, as its extension says. */
  lateRenewals: setting(Schema.Boolean, true),
  /** What customers may have done by themselves: give a domain to another registrar by its tag, and delete it. */
  customersRelease: setting(Schema.Boolean, true),
  customersRemove: setting(Schema.Boolean, false),
  /** What is added to the price of names that a registry wants more for. Without this nobody can order them. */
  premiumDomains: setting(Schema.NullOr(PremiumPricing), null),
  /** The extensions that come first for whatever name someone looks for. */
  spotlight: setting(extensionsUpTo(8), []),
  /** How many other names someone is shown who looks for one. */
  suggestions: setting(counting("named", 0, 50), 8),
  /** The extensions that they have. Without any they are the first ones on sale. */
  suggestedExtensions: setting(extensionsUpTo(20), []),

  /** The hour of the day at which the daily work begins. */
  dailyHour: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })), 3),
  /** For how much a task may do something by itself in one run. If there is more, none of it is done before staff want it. */
  taskLimits: setting(
    Schema.Record(LimitedTask, Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10_000 })))),
    { give_up: null, suspend: null, terminate: null, withdraw: null, erase: null },
  ),
  /** Whether the daily work takes the exchange rates that the European Central Bank publishes. */
  ratesDaily: setting(Schema.Boolean, false),
  /** Whether prices in other currencies are made from those in the default one whenever rates are taken. */
  pricesFollowRates: setting(Schema.Boolean, false),
  /** How many days the calls to panels, registrars and gateways stay in their log. */
  keepModuleLogs: setting(Days, 90),
  /** The same for the mails that came in. What became a ticket stays there. */
  keepIncomingMails: setting(Days, 90),
  /** Whether each process asks GitHub, when it starts and then once a day, whether a newer release of wsctl is out. */
  askForReleases: setting(Schema.Boolean, true),
  /** Whether the servers are asked every minute, as far as each is set up for it. */
  watchServers: setting(Schema.Boolean, true),
  /** Whether the daily work looks where hosted and registered domains lead, and which certificates their websites show. */
  lookAtDomains: setting(Schema.Boolean, true),
  /** What customers receive of their documents who choose nothing themselves. */
  invoiceFormat: setting(Format, "pdf"),
  /** BT-30: the number of the company in the trade register, which e-invoices need from those without a VAT number. */
  companyRegistration: setting(OptionalLine, ""),
  /** BT-41 and BT-42: whom buyers can ask about a document. The e-mail address is that of the company. */
  invoiceContact: setting(OptionalLine, ""),
  invoicePhone: setting(Schema.NullOr(Phone), null),
  /** BT-84, BT-86 and BT-85: where those transfer the money who pay so. Without a holder it is the company. */
  bankAccount: setting(BankAccount, ""),
  bankCode: setting(Bic, ""),
  bankAccountHolder: setting(OptionalLine, ""),
  /** BT-151 and BT-120: how and why the standard calls what the tax rules do not tax. */
  untaxedCategory: setting(Schema.NullOr(Untaxed), null),
  untaxedReason: setting(MaybeLine, {}),
  /** Where the company receives documents through Peppol, and sends them from. */
  peppolId: setting(Schema.NullOr(ParticipantId), null),
  /** Without them there are no books to export. */
  bookAccounts: setting(Schema.NullOr(BookAccounts), null),
  datev: setting(Schema.NullOr(Datev), null),
};

const rules = { ...usual, ...safeguards };

export const Settings = Schema.Struct({
  ...rules,
  /** What is said in place of the texts of wsctl. */
  ownWords: setting(inEach(OwnWords), {}),
  /** Otherwise all mails are only written down. This is switched by itself, so that no form that is saved later undoes it. */
  sendMails: setting(Schema.Boolean, true),
}).check(...fits);
export type Settings = typeof Settings.Type;

/** The country of the company, whose addresses are written without its name. */
export const companyCountry = ({ companyAddress }: Pick<Settings, "companyAddress">): CountryCode | null =>
  companyAddress?.country ?? null;

/** The bank account of the company and whose it is, as the bank asks for the name with a transfer. */
export const companyAccount = ({
  bankAccount,
  bankAccountHolder,
  bankCode,
  companyName,
}: Pick<Settings, "bankAccount" | "bankAccountHolder" | "bankCode" | "companyName">): BankDetails | null =>
  bankAccount === ""
    ? null
    : { id: bankAccount, bic: bankCode, name: bankAccountHolder === "" ? companyName : bankAccountHolder };

interface WithoutDefault extends Struct.Lambda {
  <S>(setting: { readonly to: S }): S;
  readonly "~lambda.out": this["~lambda.in"] extends { readonly to: infer S } ? S : never;
}
const whole = Struct.lambda<WithoutDefault>(Struct.get("to"));

const written = Struct.map(rules, whole);

/** The rules in a form, where each of them has a value. The telephone may be written as it is dialled where the company is. */
export const SettingsForm = completed(Schema.Struct(written).check(...fits), (form) => ({
  ...form,
  invoicePhone: form.invoicePhone === null ? null : dialledIn(form.companyAddress?.country, form.invoicePhone),
}));
export type SettingsForm = typeof SettingsForm.Type;

/** Some of the rules. Those that are not among them stay as they are. */
export const SettingsChange = Schema.Struct(Struct.map(Struct.map(usual, whole), Schema.optionalKey));
export type SettingsChange = typeof SettingsChange.Type;

/** The same for the rules on which it depends who gets in. */
export const SafeguardsChange = Schema.Struct(Struct.map(Struct.map(safeguards, whole), Schema.optionalKey));
export type SafeguardsChange = typeof SafeguardsChange.Type;

/** The parts of the form in which the rules are edited. */
export const Section = Schema.Literals([
  "company",
  "look",
  "pages",
  "web",
  "documents",
  "maintenance",
  "flow",
  "invoices",
  "numbers",
  "currencies",
  "services",
  "domains",
  "taxes",
  "accounts",
  "security",
  "retention",
  "affiliates",
  "support",
  "projects",
  "content",
  "mails",
  "automation",
  "books",
  "einvoicing",
]);
export type Section = typeof Section.Type;

/** Sections whose rules stand on a page of another kind, such as that of the records that they are about. */
const Embedded = Section.pick(["pages", "numbers", "currencies", "taxes"]);
/** Sections with a page of rules and nothing else. */
export const RulesPage = Schema.Literals(
  Array.filter(
    Section.literals,
    (section): section is Exclude<Section, typeof Embedded.Type> => !Schema.is(Embedded)(section),
  ),
);
export type RulesPage = typeof RulesPage.Type;

const Guarded = Section.pick(["security", "web", "retention"]);
type Guarded = typeof Guarded.Type;
/** Whether a part has rules that only those may change who can do everything. */
export const isGuarded = Schema.is(Guarded);

/** Where each rule is edited. */
export const sectionOf: Readonly<
  Record<keyof typeof usual, Exclude<Section, Guarded>> & Record<keyof typeof safeguards, Guarded>
> = {
  companyName: "company",
  companyEmail: "company",
  companyAddress: "company",
  companyTaxId: "company",
  language: "company",
  timeZone: "company",
  termsUrl: "pages",
  privacyUrl: "pages",
  brandColor: "look",
  brandPalette: "look",
  brandCorners: "look",
  logo: "look",
  darkLogo: "look",
  paperLogo: "look",
  icon: "look",
  typeface: "look",
  ownStyles: "look",
  maintenance: "maintenance",
  maintenanceText: "maintenance",
  maintenanceUrl: "maintenance",
  startHeadline: "pages",
  startText: "pages",
  startParts: "pages",
  startPanels: "pages",
  frameParts: "pages",
  menu: "pages",
  footerLinks: "pages",
  socialAccounts: "pages",
  pageHeader: "pages",
  pageHeaderUntil: "pages",
  pageFooter: "pages",
  indexed: "web",
  statistics: "web",
  statisticsAsks: "web",
  ownScript: "web",
  websites: "web",
  documentPaper: "documents",
  documentLogoWidth: "documents",
  documentHeader: "documents",
  documentFooter: "documents",
  documentsNameAccount: "documents",
  documentFileName: "documents",
  mailsCarryDocuments: "documents",
  invoiceNumbers: "numbers",
  proformaNumbers: "numbers",
  creditNoteNumbers: "numbers",
  debitNoteNumbers: "numbers",
  invoiceDaysBefore: "flow",
  billOnRegistrationDay: "invoices",
  renewAhead: "invoices",
  renewAheadDays: "invoices",
  onlyOneUnpaid: "invoices",
  remindDaysBefore: "flow",
  remindQuotes: "invoices",
  overdueNoticeDays: "flow",
  applyCredit: "invoices",
  creditMinimum: "invoices",
  creditMaximum: "invoices",
  creditLimit: "invoices",
  creditSteps: "invoices",
  creditNeedsOrder: "invoices",
  creditToBank: "invoices",
  groupLines: "invoices",
  jointPayments: "invoices",
  transferDays: "invoices",
  postponeDays: "invoices",
  objections: "invoices",
  chargeDaysBefore: "flow",
  chargeAgain: "flow",
  gatewayChoice: "invoices",
  payMethodsRemovable: "invoices",
  endingNoticeDay: "invoices",
  keepExpiredMethods: "invoices",
  lateFee: "flow",
  cancelInvoicesAfter: "flow",
  suspendAfter: "flow",
  unsuspendWhenPaid: "flow",
  terminateAfter: "flow",
  cancelOrdersAfter: "services",
  remindLastDay: "services",
  restAfter: "accounts",
  creditDowngrades: "services",
  customerActions: "services",
  handWork: "services",
  accountNames: "services",
  panelPasswordLength: "services",
  panelPasswordSigns: "services",
  acceptPaidOrders: "services",
  checkNewCustomers: "services",
  mailFirstInvoice: "services",
  firstInvoiceDays: "services",
  priceNoticeDays: "services",
  cancellation: "services",
  panelLinks: "services",
  taxes: "taxes",
  taxInclusive: "taxes",
  taxCompound: "taxes",
  taxPerLine: "taxes",
  taxDomains: "taxes",
  taxLateFees: "taxes",
  taxWrittenLines: "taxes",
  registration: "accounts",
  verifyEmail: "accounts",
  requiredFields: "accounts",
  lockedFields: "accounts",
  askForConsent: "accounts",
  consentText: "accounts",
  chooseMails: "accounts",
  staffSecondStep: "security",
  customerSecondStep: "security",
  passwordLength: "security",
  passwordHistory: "security",
  askForLeaks: "security",
  entryLinks: "security",
  phonePin: "security",
  staffReset: "security",
  blockStaffAfter: "security",
  blockStaffFor: "security",
  staffNetworks: "security",
  staffIdleMinutes: "security",
  staffSessionHours: "security",
  customerIdleHours: "security",
  customerSessionDays: "security",
  affiliates: "affiliates",
  commission: "affiliates",
  commissionMaturesAfter: "affiliates",
  minimumPayout: "affiliates",
  commissionToBank: "affiliates",
  closeTicketsAfter: "support",
  reopenByMail: "support",
  copiesByMail: "support",
  ticketNumbers: "support",
  keepPlaceInQueue: "support",
  latestMessageFirst: "support",
  attachmentTypes: "support",
  attachmentMegabytes: "support",
  domainNoticesBefore: "domains",
  domainNoticesAfter: "domains",
  syncDomainsEvery: "domains",
  syncComingEvery: "domains",
  followRegistrars: "domains",
  internationalNames: "domains",
  domainsDueBefore: "domains",
  nameservers: "domains",
  domainContact: "domains",
  lateRenewals: "domains",
  customersRelease: "domains",
  customersRemove: "domains",
  premiumDomains: "domains",
  spotlight: "domains",
  suggestions: "domains",
  suggestedExtensions: "domains",
  projects: "projects",
  projectRate: "projects",
  projectsShown: "projects",
  networkReaders: "content",
  shareOn: "content",
  outdatedArticles: "content",
  downloadMegabytes: "content",
  copyOfAll: "mails",
  staffSender: "mails",
  mailHeader: "mails",
  mailSignature: "mails",
  mailFooter: "mails",
  dailyHour: "automation",
  taskLimits: "automation",
  ratesDaily: "currencies",
  pricesFollowRates: "currencies",
  keepModuleLogs: "automation",
  deleteActivitiesAfter: "retention",
  deleteMailsAfter: "retention",
  deleteAttachmentsAfter: "retention",
  deleteTicketsAfter: "retention",
  eraseAccountsAfter: "retention",
  eraseLoneUsers: "retention",
  keepIncomingMails: "automation",
  askForReleases: "automation",
  watchServers: "automation",
  lookAtDomains: "automation",
  bookAccounts: "books",
  datev: "books",
  invoiceFormat: "einvoicing",
  companyRegistration: "company",
  invoiceContact: "company",
  invoicePhone: "company",
  bankAccount: "company",
  bankCode: "company",
  bankAccountHolder: "company",
  untaxedCategory: "einvoicing",
  untaxedReason: "einvoicing",
  peppolId: "einvoicing",
};
