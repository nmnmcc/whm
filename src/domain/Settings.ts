/**
 * The business rules of the operator. They are stored as one document, in
 * which whatever is missing has the value of a fresh installation.
 */
import { Effect, Predicate, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { Nameservers } from "./Cart.ts";
import { Charge } from "./Charge.ts";
import { Language } from "./Language.ts";
import { Network } from "./Network.ts";
import { PanelLinks } from "./PanelLinks.ts";
import { minimumLength } from "./Password.ts";
import { expects, fitting } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { CountryCode, Email, Line, Notes, OptionalLine, WebAddress } from "./Text.ts";
import { inEach, TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { ConsentBox, LockableField, ProfileField, RegistrationMode } from "./Vocabulary.ts";

const setting = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);

const Days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));
const Hours = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8760 }));

const FileExtension = Schema.String.check(Schema.isPattern(/^\.[a-z0-9]{1,10}$/, expects("file_extension")));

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
  restAfter: setting(Schema.NullOr(Days), 90),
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

  /** Who can make an account: everyone, whoever orders something, or nobody but staff for them. */
  registration: setting(RegistrationMode, "open"),
  verifyEmail: setting(Schema.Boolean, false),
  requiredFields: setting(Schema.Array(ProfileField), ["address"]),
  lockedFields: setting(Schema.Array(LockableField), []),
  consentBox: setting(ConsentBox, "unticked"),
  /** What stands beside the box, if the words of wsctl are not enough. */
  consentText: setting(inEach(Line), {}),
  chooseMails: setting(Schema.Boolean, false),
  cancellation: setting(Schema.Boolean, true),
  /** Links in the panels of services to pages here. A panel that cannot show them leaves them out. */
  panelLinks: setting(PanelLinks, []),

  /** Whether everyone has to show more than a password. Who has not set that up yet can do nothing else before. */
  staffSecondStep: setting(Schema.Boolean, false),
  customerSecondStep: setting(Schema.Boolean, false),

  /** How long a password has to be that someone chooses, and how many of their former ones they cannot choose again. */
  passwordLength: setting(Schema.Int.check(Schema.isBetween({ minimum: minimumLength, maximum: 64 })), minimumLength),
  passwordHistory: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 })), 4),
  /** Whether a service that knows leaked passwords is asked as well. It is not told the password. */
  askForLeaks: setting(Schema.Boolean, false),
  entryLinks: setting(Schema.Boolean, false),
  phonePin: setting(Schema.Boolean, false),
  /** Whether staff who have forgotten their password can have a link sent by themselves. */
  staffReset: setting(Schema.Boolean, true),

  /** After how many failed tries nobody signs in as staff from a network, and for how many minutes. */
  blockStaffAfter: setting(Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))), 3),
  blockStaffFor: setting(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10_080 })), 15),
  /** Nobody there is ever kept out. */
  trustedNetworks: setting(Schema.Array(Network).check(Schema.isMaxLength(50)), []),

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

  /** The hour of the day at which the daily work begins. */
  dailyHour: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })), 3),
  syncDomainsEvery: setting(Hours, 24),
  /** Where a new domain leads if its customer does not say. Without any the registrar decides. */
  nameservers: setting(Nameservers, []),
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
  "taxes",
  "accounts",
  "security",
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
  restAfter: "accounts",
  creditDowngrades: "services",
  acceptPaidOrders: "services",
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
  consentBox: "accounts",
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
  trustedNetworks: "security",
  affiliates: "affiliates",
  commission: "affiliates",
  commissionMaturesAfter: "affiliates",
  minimumPayout: "affiliates",
  closeTicketsAfter: "support",
  reopenByMail: "support",
  copiesByMail: "support",
  attachmentTypes: "support",
  attachmentMegabytes: "support",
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
