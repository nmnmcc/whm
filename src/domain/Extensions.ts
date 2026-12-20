/** The domain extensions on sale, as staff edit them. */
import { Array, Number, Option, Record, Schema, String, Struct } from "effect";

import { Amount, Price } from "./Amount.ts";
import { Years } from "./Cart.ts";
import { CustomerGroupId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { CurrencyCode, Extension } from "./Text.ts";
import { DomainStatus } from "./Vocabulary.ts";

const OptionalPrice = Schema.NullOr(Price);
const prices = { register: OptionalPrice, transfer: OptionalPrice, renew: OptionalPrice };

/** What a domain costs for a number of years. What has no price is not offered. */
export const DomainPrices = Schema.Struct({ years: Years, ...prices });
export type DomainPrices = typeof DomainPrices.Type;

/** What an expired domain goes through, as long as it can be renewed. */
export const LateStage = DomainStatus.pick(["grace", "redemption"]);
export type LateStage = typeof LateStage.Type;

/** How long a stage lasts, and what a renewal costs in it beside its price. */
export const LateTerm = Schema.Struct({ stage: LateStage, days: Schema.Int, fee: Amount });
export type LateTerm = typeof LateTerm.Type;

/** How long some stages last together. */
export const daysOf = (late: ReadonlyArray<LateTerm>): number => Number.sumAll(Array.map(late, Struct.get("days")));

/** The stage in which a domain is so many days after its expiry. There is none once it is too late for all. */
export const stageAfter = (late: ReadonlyArray<LateTerm>, days: number): Option.Option<LateTerm> =>
  Array.findFirst(late, (_, index) => days <= daysOf(Array.take(late, index + 1)));

/**
 * What is charged beside the years. Each extra costs so much a year, and
 * without a price it is not offered. Nothing is charged for the grace period
 * without a fee. Without one for the redemption, a domain cannot be renewed
 * any more once that has begun, as the registrar wants money for it.
 */
export const DomainFees = Schema.Struct({
  idProtection: OptionalPrice,
  records: OptionalPrice,
  forwards: OptionalPrice,
  grace: OptionalPrice,
  redemption: OptionalPrice,
});
export type DomainFees = typeof DomainFees.Type;

const Days = Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 365 })));

/** For whom prices are. A group can have prices of its own. Where it has none, it pays those for everyone. */
const payer = { currency: CurrencyCode, groupId: Schema.NullOr(CustomerGroupId) };

/** Refuses two prices for the same. */
const oneEach = <A>(keyOf: (price: A) => string) =>
  Schema.makeFilter((all: ReadonlyArray<A>) => new Set(Array.map(all, keyOf)).size === all.length, expects("unique"));

/** What is changed of an extension that is on sale. */
export const ExtensionEdit = Schema.Struct({
  /** The registrar that its domains are registered at; staff register them if there is none. */
  registrar: Schema.NullOr(RegistrarName),
  /** Whether a transfer needs a code from the registrar before. */
  authCodeRequired: Schema.Boolean,
  /** How long an expired domain can still be renewed, and after that be bought back. Empty ones are as usual. */
  graceDays: Days,
  redemptionDays: Days,
  /** From how many days before its expiry a domain can be renewed by its customer. Empty is as usual. */
  renewDaysBefore: Days,
  prices: Schema.Array(Schema.Struct({ ...payer, ...DomainPrices.fields })).check(
    Schema.isMaxLength(5000),
    oneEach(({ currency, groupId, years }) => `${currency} ${years} ${groupId}`),
  ),
  fees: Schema.Array(Schema.Struct({ ...payer, ...DomainFees.fields })).check(
    Schema.isMaxLength(500),
    oneEach(({ currency, groupId }) => `${currency} ${groupId}`),
  ),
});
export type ExtensionEdit = typeof ExtensionEdit.Type;

export const ExtensionInput = Schema.Struct({ extension: Extension, ...ExtensionEdit.fields });
export type ExtensionInput = typeof ExtensionInput.Type;

/** A line in the list of extensions. */
export const ExtensionEntry = Schema.Struct({
  extension: Extension,
  registrar: Schema.NullOr(RegistrarName),
  /** What a year costs in the default currency. */
  ...prices,
});
export type ExtensionEntry = typeof ExtensionEntry.Type;

interface Periods {
  readonly graceDays: number;
  readonly redemptionDays: number;
  /** Nothing if a domain can be renewed at any time. */
  readonly renewDaysBefore?: number;
}

/** What ICANN has agreed with the registries of generic extensions, at most of which registrars make use. */
const generic: Periods = { graceDays: 30, redemptionDays: 30 };

/** Countries whose registries have rules of their own. */
const national: Readonly<Record<string, Periods>> = {
  au: { graceDays: 30, redemptionDays: 0, renewDaysBefore: 90 },
  be: { graceDays: 0, redemptionDays: 40 },
  ca: { graceDays: 30, redemptionDays: 30 },
  ch: { graceDays: 0, redemptionDays: 40 },
  de: { graceDays: 0, redemptionDays: 30 },
  eu: { graceDays: 0, redemptionDays: 40 },
  fr: { graceDays: 0, redemptionDays: 30 },
  li: { graceDays: 0, redemptionDays: 40 },
  nl: { graceDays: 0, redemptionDays: 40 },
  uk: { graceDays: 90, redemptionDays: 0, renewDaysBefore: 180 },
};

/** When the domains of an extension can usually be renewed, before their expiry and after it. */
export const usualPeriods = (extension: string): Periods =>
  Option.getOrElse(
    Option.flatMap(Array.last(String.split(extension, ".")), (last) => Record.get(national, last)),
    () => generic,
  );
