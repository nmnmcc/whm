/**
 * The business rules of the operator. They are stored as one document, in
 * which whatever is missing has the value of a fresh installation.
 */
import { Effect, Predicate, Schema } from "effect";

import * as Amount from "./Amount.ts";
import { Nameservers } from "./Cart.ts";
import { Charge } from "./Charge.ts";
import { Language } from "./Language.ts";
import * as Rate from "./Rate.ts";
import { CountryCode, Email, Line, Notes, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

const setting = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);

const Days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));
const Hours = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8760 }));

const FileExtension = Schema.String.check(
  Schema.isPattern(/^\.[a-z0-9]{1,10}$/, { expected: "a file extension such as .pdf" }),
);

export const Settings = Schema.Struct({
  companyName: setting(Line, "whm"),
  /** Where answers of customers go, and what concerns the staff. */
  companyEmail: setting(Schema.NullOr(Email), null),
  companyAddress: setting(Notes, ""),
  companyTaxId: setting(OptionalLine, ""),
  /** Addresses there are written without the country. */
  companyCountry: setting(Schema.NullOr(CountryCode), null),
  /** For visitors whose language whm does not speak, and for what is not translated into another. */
  language: setting(Language, "en"),
  /** Links at the foot of each page, such as a legal notice where the law demands one. */
  footerLinks: setting(
    Schema.Array(Schema.Struct({ label: TranslatedLine, url: Schema.URLFromString })).check(Schema.isMaxLength(20)),
    [],
  ),
  /** Decides when a day begins. */
  timeZone: setting(Schema.TimeZoneNamedFromString, "UTC"),
  termsUrl: setting(Schema.NullOr(Schema.URLFromString), null),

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
  taxDomains: setting(Schema.Boolean, false),
  taxLateFees: setting(Schema.Boolean, false),

  registration: setting(Schema.Boolean, true),
  verifyEmail: setting(Schema.Boolean, false),
  cancellation: setting(Schema.Boolean, true),

  affiliates: setting(Schema.Boolean, false),
  commission: setting(Charge, { _tag: "Share", rate: Rate.Rate.make(10_000) }),
  commissionMaturesAfter: setting(Days, 30),
  minimumPayout: setting(Amount.Price, Amount.Amount.make(2500)),

  closeTicketsAfter: setting(Schema.NullOr(Hours), 72),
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

  /** The hour of the day at which the daily work begins. */
  dailyHour: setting(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })), 3),
  syncDomainsEvery: setting(Hours, 24),
  /** Where a new domain leads if its customer does not say. Without any the registrar decides. */
  nameservers: setting(Nameservers, []),
  /** How many days the calls to panels, registrars and gateways stay in their log. */
  keepModuleLogs: setting(Days, 90),
}).check(
  Schema.makeFilter(
    ({ suspendAfter, terminateAfter }) =>
      Predicate.isNull(terminateAfter) || (Predicate.isNotNull(suspendAfter) && terminateAfter > suspendAfter),
    { expected: "a termination that follows a suspension" },
  ),
);
export type Settings = typeof Settings.Type;
