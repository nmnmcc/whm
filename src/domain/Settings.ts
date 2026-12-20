/**
 * The business rules of the operator. They are stored as one document, in
 * which whatever is missing has the value of a fresh installation.
 */
import { Effect, Predicate, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { Nameservers } from "./Cart.ts";
import { Charge } from "./Charge.ts";
import { PremiumPricing } from "./Costs.ts";
import { Language } from "./Language.ts";
import { expects, fitting } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { Registrant } from "./Registrant.ts";
import { CountryCode, Email, Extension, Line, Notes, OptionalLine, WebAddress } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

const setting = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);

const Days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));
const NoticeDays = Schema.UniqueArray(Days).check(Schema.isMaxLength(10));
const Hours = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8760 }));

const FileExtension = Schema.String.check(Schema.isPattern(/^\.[a-z0-9]{1,10}$/, expects("file_extension")));

const extensionsUpTo = (most: number) => Schema.UniqueArray(Extension).check(Schema.isMaxLength(most));

/** Nobody's services are deleted without a warning. */
const suspendsFirst = fitting<{ readonly suspendAfter: number | null; readonly terminateAfter: number | null }>(
  "terminateAfter",
  "termination_after_suspension",
  ({ suspendAfter, terminateAfter }) =>
    Predicate.isNull(terminateAfter) || (Predicate.isNotNull(suspendAfter) && terminateAfter > suspendAfter),
);

export const Settings = Schema.Struct({
  companyName: setting(Line, "wsctl"),
  /** Where answers of customers go, and what concerns the staff. */
  companyEmail: setting(Schema.NullOr(Email), null),
  companyAddress: setting(Notes, ""),
  companyTaxId: setting(OptionalLine, ""),
  /** Addresses there are written without the country. */
  companyCountry: setting(Schema.NullOr(CountryCode), null),
  /** For visitors whose language wsctl does not speak, and for what is not translated into another. */
  language: setting(Language, "en"),
  /** Links at the foot of each page, such as a legal notice where the law demands one. */
  footerLinks: setting(
    Schema.Array(Schema.Struct({ label: TranslatedLine, url: WebAddress })).check(Schema.isMaxLength(20)),
    [],
  ),
  /** Decides when a day begins. */
  timeZone: setting(Schema.TimeZoneNamedFromString, "UTC"),
  termsUrl: setting(Schema.NullOr(WebAddress), null),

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
  domainsDueBefore: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 60 })), 0),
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
  suggestions: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 50 })), 8),
  /** The extensions that they have. Without any they are the first ones on sale. */
  suggestedExtensions: setting(extensionsUpTo(20), []),

  /** The hour of the day at which the daily work begins. */
  dailyHour: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })), 3),
  /** How many days the calls to panels, registrars and gateways stay in their log. */
  keepModuleLogs: setting(Days, 90),
  /** The same for the mails that came in. What became a ticket stays there. */
  keepIncomingMails: setting(Days, 90),
}).check(suspendsFirst);
export type Settings = typeof Settings.Type;

interface WithoutDefault extends Struct.Lambda {
  <S>(setting: { readonly to: S }): S;
  readonly "~lambda.out": this["~lambda.in"] extends { readonly to: infer S } ? S : never;
}

/** The same rules in a form, where each of them has a value. */
export const SettingsForm = Schema.Struct(
  Struct.map(Settings.fields, Struct.lambda<WithoutDefault>(Struct.get("to"))),
).check(suspendsFirst);

/** The parts of the form in which the rules are edited. */
export const Section = Schema.Literals([
  "company",
  "invoices",
  "services",
  "domains",
  "taxes",
  "accounts",
  "affiliates",
  "support",
  "mails",
  "automation",
]);
export type Section = typeof Section.Type;

/** Where each rule is edited. */
export const sectionOf: Readonly<Record<keyof Settings, Section>> = {
  companyName: "company",
  companyEmail: "company",
  companyAddress: "company",
  companyTaxId: "company",
  companyCountry: "company",
  language: "company",
  footerLinks: "company",
  timeZone: "company",
  termsUrl: "company",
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
  sendMails: "mails",
  copyOfAll: "mails",
  staffSender: "mails",
  mailHeader: "mails",
  mailSignature: "mails",
  mailFooter: "mails",
  dailyHour: "automation",
  keepModuleLogs: "automation",
  keepIncomingMails: "automation",
};
