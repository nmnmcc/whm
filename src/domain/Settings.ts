/**
 * The business rules of the operator. They are stored as one document, in
 * which whatever is missing has the value of a fresh installation.
 */
import { Effect, Predicate, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { Nameservers } from "./Cart.ts";
import { Charge } from "./Charge.ts";
import { FileNamePattern, PaperChoice } from "./Documents.ts";
import { MaybeLine, Menu, OwnLink, SocialAccount, StartPanel, StartPart } from "./Front.ts";
import { Language } from "./Language.ts";
import { Color, Corners, forEachFile, LookFile, Palette, usualColor } from "./Look.ts";
import { OwnScript, Statistics } from "./Others.ts";
import { OwnWords } from "./OwnWords.ts";
import { expects, fitting } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { ShareNetwork } from "./Sharing.ts";
import { NumberPattern } from "./Support.ts";
import { CountryCode, Email, Line, Notes, OptionalLine, WebAddress } from "./Text.ts";
import { inEach, TranslatedNotes } from "./Translated.ts";
import { Readers } from "./Vocabulary.ts";

const setting = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);

const Days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));
const Hours = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8760 }));

const FileExtension = Schema.String.check(Schema.isPattern(/^\.[a-z0-9]{1,10}$/, expects("file_extension")));

interface Ending {
  readonly suspendAfter: number | null;
  readonly terminateAfter: number | null;
}

/** Nobody's services are deleted without a warning. */
export const warnsFirst = ({ suspendAfter, terminateAfter }: Ending): boolean =>
  Predicate.isNull(terminateAfter) || (Predicate.isNotNull(suspendAfter) && terminateAfter > suspendAfter);
const suspendsFirst = fitting<Ending>("terminateAfter", "termination_after_suspension", warnsFirst);

const rules = {
  companyName: setting(Line, "wsctl"),
  /** Where answers of customers go, and what concerns the staff. */
  companyEmail: setting(Schema.NullOr(Email), null),
  companyAddress: setting(Notes, ""),
  companyTaxId: setting(OptionalLine, ""),
  /** Addresses there are written without the country. */
  companyCountry: setting(Schema.NullOr(CountryCode), null),
  /** For visitors whose language wsctl does not speak, and for what is not translated into another. */
  language: setting(Language, "en"),
  /** Decides when a day begins. */
  timeZone: setting(Schema.TimeZoneNamedFromString, "UTC"),
  termsUrl: setting(Schema.NullOr(WebAddress), null),
  privacyUrl: setting(Schema.NullOr(WebAddress), null),

  /** The colour of the company, from which all others follow. */
  brandColor: setting(Color, usualColor),
  brandPalette: setting(Palette, "tonalSpot"),
  brandCorners: setting(Corners, "round"),

  /** A style sheet for the pages for customers. Staff never get it, so that nobody loses the way back. */
  ownStyles: setting(Notes, ""),

  /** Whether the pages for customers are closed, and what they say then, or where they send everyone. */
  maintenance: setting(Schema.Boolean, false),
  maintenanceText: setting(TranslatedNotes, {}),
  maintenanceUrl: setting(Schema.NullOr(WebAddress), null),

  /** What visitors read first. Without a text of the operator, there is one of wsctl. */
  startHeadline: setting(MaybeLine, {}),
  startText: setting(TranslatedNotes, {}),
  /** What is on the first page, from top to bottom. */
  startParts: setting(Schema.UniqueArray(StartPart), ["panels", "domains", "products", "news", "help"]),
  startPanels: setting(Schema.Array(StartPanel).check(Schema.isMaxLength(24)), []),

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
  /** Texts above and below every page for customers. */
  pageHeader: setting(TranslatedNotes, {}),
  pageFooter: setting(TranslatedNotes, {}),

  /** Whether search engines may list the pages that everyone can read. */
  indexed: setting(Schema.Boolean, true),
  /** The service that counts visits on the pages for customers, and whether visitors are asked first. */
  statistics: setting(Schema.NullOr(Statistics), null),
  statisticsAsks: setting(Schema.Boolean, true),
  /** A script of another maker on the pages for customers, such as that of a chat. */
  ownScript: setting(Schema.NullOr(OwnScript), null),
  /** The own websites of the operator, whose pages may ask the store for prices. */
  websites: setting(Schema.Array(WebAddress).check(Schema.isMaxLength(10)), []),

  documentPaper: setting(PaperChoice, "reader"),
  /** In millimetres. */
  documentLogoWidth: setting(Schema.Int.check(Schema.isBetween({ minimum: 10, maximum: 120 })), 45),
  /** Stand at the top of the first page and at the foot of each. */
  documentHeader: setting(TranslatedNotes, {}),
  documentFooter: setting(TranslatedNotes, {}),
  /** Where the money goes, on documents that wait for some. */
  payTo: setting(TranslatedNotes, {}),
  documentFileName: setting(FileNamePattern, "{{title}}-{{number}}"),
  mailsCarryDocuments: setting(Schema.Boolean, true),

  invoicePrefix: setting(OptionalLine, "INV-"),
  invoiceDaysBefore: setting(Days, 14),
  remindDaysBefore: setting(Schema.NullOr(Days), 7),
  overdueNoticeDays: setting(Schema.Array(Days).check(Schema.isMaxLength(20)), [1, 3, 7]),
  applyCredit: setting(Schema.Boolean, true),
  chargeDaysBefore: setting(Days, 0),
  lateFee: setting(Schema.NullOr(Schema.Struct({ after: Days, fee: Charge })), null),
  suspendAfter: setting(Schema.NullOr(Days), 3),
  unsuspendWhenPaid: setting(Schema.Boolean, true),
  terminateAfter: setting(Schema.NullOr(Days), null),
  cancelOrdersAfter: setting(Schema.NullOr(Days), null),
  creditDowngrades: setting(Schema.Boolean, false),
  acceptPaidOrders: setting(Schema.Boolean, true),

  taxes: setting(Schema.Boolean, false),
  taxInclusive: setting(Schema.Boolean, false),
  taxCompound: setting(Schema.Boolean, false),
  /** Some countries want each tax rounded for each line, and others once for the whole invoice. */
  taxPerLine: setting(Schema.Boolean, false),
  taxDomains: setting(Schema.Boolean, false),
  taxLateFees: setting(Schema.Boolean, false),
  /** Whether a line that staff write by hand is taxed, until they say otherwise at the line. */
  taxWrittenLines: setting(Schema.Boolean, true),

  registration: setting(Schema.Boolean, true),
  verifyEmail: setting(Schema.Boolean, false),
  cancellation: setting(Schema.Boolean, true),

  affiliates: setting(Schema.Boolean, false),
  commission: setting(Charge, { _tag: "Share", rate: Rate.Rate.make(10_000) }),
  commissionMaturesAfter: setting(Days, 30),
  minimumPayout: setting(Amount.Price, Amount.Amount.make(2500)),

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
  attachmentMegabytes: setting(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })), 8),

  /** Who sees the state of the network. Customers learn in their account what their own services suffer from in any case. */
  networkReaders: setting(Readers, "everyone"),
  /** The networks on which readers can tell others about the news. */
  shareOn: setting(Schema.UniqueArray(ShareNetwork), []),

  /** How large a file can be that customers can download. */
  downloadMegabytes: setting(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2000 })), 100),

  /** Otherwise all mails are only written down. */
  sendMails: setting(Schema.Boolean, true),
  /** Gets a copy of every mail, which its readers do not see. */
  copyOfAll: setting(Schema.NullOr(Email), null),
  /** Who sends what goes to the staff. Without a name it is the company. */
  staffSender: setting(OptionalLine, ""),
  /** Stands above every mail to customers. */
  mailHeader: setting(TranslatedNotes, {}),
  /** What `{{signature}}` becomes. Without a text it is that of wsctl. */
  mailSignature: setting(TranslatedNotes, {}),
  /** Stands below every mail to customers, after the name and the address of the company. */
  mailFooter: setting(TranslatedNotes, {}),

  /** The hour of the day at which the daily work begins. */
  dailyHour: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })), 3),
  syncDomainsEvery: setting(Hours, 24),
  /** Where a new domain leads if its customer does not say. Without any the registrar decides. */
  nameservers: setting(Nameservers, []),
  /** How many days the calls to panels, registrars and gateways stay in their log. */
  keepModuleLogs: setting(Days, 90),
  /** The same for the mails that came in. What became a ticket stays there. */
  keepIncomingMails: setting(Days, 90),
};
export type RuleName = keyof typeof rules;

export const Settings = Schema.Struct({
  ...rules,
  /** The files that make the look. They are sent one by one, so that no form has them. */
  /** What is said in place of the texts of wsctl. */
  ownWords: setting(inEach(OwnWords), {}),

  lookFiles: setting(forEachFile(Schema.NullOr(LookFile)), {
    logo: null,
    darkLogo: null,
    paperLogo: null,
    icon: null,
    typeface: null,
  }),
}).check(suspendsFirst);
export type Settings = typeof Settings.Type;

interface WithoutDefault extends Struct.Lambda {
  <S>(setting: { readonly to: S }): S;
  readonly "~lambda.out": this["~lambda.in"] extends { readonly to: infer S } ? S : never;
}
const written = Struct.map(rules, Struct.lambda<WithoutDefault>(Struct.get("to")));

/** The rules in a form, where each of them has a value. */
export const SettingsForm = Schema.Struct(written).check(suspendsFirst);
export type SettingsForm = typeof SettingsForm.Type;

/** Some of the rules. Those that are not among them stay as they are. */
export const SettingsChange = Schema.Struct(Struct.map(written, Schema.optionalKey));
export type SettingsChange = typeof SettingsChange.Type;

/** The parts of the form in which the rules are edited. */
export const Section = Schema.Literals([
  "company",
  "look",
  "front",
  "frame",
  "web",
  "documents",
  "maintenance",
  "invoices",
  "services",
  "taxes",
  "accounts",
  "affiliates",
  "support",
  "content",
  "mails",
  "automation",
]);
export type Section = typeof Section.Type;

/** Where each rule is edited. */
export const sectionOf: Readonly<Record<RuleName, Section>> = {
  companyName: "company",
  companyEmail: "company",
  companyAddress: "company",
  companyTaxId: "company",
  companyCountry: "company",
  language: "company",
  timeZone: "company",
  termsUrl: "company",
  privacyUrl: "company",
  brandColor: "look",
  brandPalette: "look",
  brandCorners: "look",
  ownStyles: "look",
  maintenance: "maintenance",
  maintenanceText: "maintenance",
  maintenanceUrl: "maintenance",
  startHeadline: "front",
  startText: "front",
  startParts: "front",
  startPanels: "front",
  menu: "frame",
  footerLinks: "frame",
  socialAccounts: "frame",
  pageHeader: "frame",
  pageFooter: "frame",
  indexed: "web",
  statistics: "web",
  statisticsAsks: "web",
  ownScript: "web",
  websites: "web",
  documentPaper: "documents",
  documentLogoWidth: "documents",
  documentHeader: "documents",
  documentFooter: "documents",
  payTo: "documents",
  documentFileName: "documents",
  mailsCarryDocuments: "documents",
  invoicePrefix: "invoices",
  invoiceDaysBefore: "invoices",
  remindDaysBefore: "invoices",
  overdueNoticeDays: "invoices",
  applyCredit: "invoices",
  chargeDaysBefore: "invoices",
  lateFee: "invoices",
  suspendAfter: "services",
  unsuspendWhenPaid: "services",
  terminateAfter: "services",
  cancelOrdersAfter: "services",
  creditDowngrades: "services",
  acceptPaidOrders: "services",
  cancellation: "services",
  taxes: "taxes",
  taxInclusive: "taxes",
  taxCompound: "taxes",
  taxPerLine: "taxes",
  taxDomains: "taxes",
  taxLateFees: "taxes",
  taxWrittenLines: "taxes",
  registration: "accounts",
  verifyEmail: "accounts",
  affiliates: "affiliates",
  commission: "affiliates",
  commissionMaturesAfter: "affiliates",
  minimumPayout: "affiliates",
  closeTicketsAfter: "support",
  reopenByMail: "support",
  copiesByMail: "support",
  ticketNumbers: "support",
  keepPlaceInQueue: "support",
  latestMessageFirst: "support",
  attachmentTypes: "support",
  attachmentMegabytes: "support",
  networkReaders: "content",
  shareOn: "content",
  downloadMegabytes: "content",
  sendMails: "mails",
  copyOfAll: "mails",
  staffSender: "mails",
  mailHeader: "mails",
  mailSignature: "mails",
  mailFooter: "mails",
  dailyHour: "automation",
  syncDomainsEvery: "automation",
  nameservers: "automation",
  keepModuleLogs: "automation",
  keepIncomingMails: "automation",
};
