/** The domain extensions on sale, as staff edit them. */
import { Array, Number, Option, pipe, Record, Schema, String, Struct } from "effect";
import punycode from "punycode/punycode.js";

import { Amount, Price, sum, times } from "./Amount.ts";
import { Years } from "./Cart.ts";
import { CustomerGroupId, ExtensionCategoryId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { expects, fitting } from "./Problem.ts";
import { CurrencyCode, Extension, HostName, Line, SecureAddress } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { DomainExtra, DomainStatus, ExtensionLabel } from "./Vocabulary.ts";

const OptionalPrice = Schema.NullOr(Price);
const prices = { register: OptionalPrice, transfer: OptionalPrice, renew: OptionalPrice };

/** What a domain costs for a number of years. What has no price is not offered. */
export const DomainPrices = Schema.Struct({ years: Years, ...prices });
export type DomainPrices = typeof DomainPrices.Type;

/**
 * What domains cost for up to so many years where this is what one year costs:
 * a new domain is registered for the first year and renewed for the others. A
 * transfer comes with one year.
 */
export const overYears = (
  { register, renew, transfer }: Omit<DomainPrices, "years">,
  years: number,
): ReadonlyArray<DomainPrices> =>
  Array.makeBy(years, (more) => ({
    years: more + 1,
    register: more === 0 || register === null ? register : renew === null ? null : sum(register, times(renew, more)),
    transfer: more === 0 ? transfer : null,
    renew: renew === null ? null : times(renew, more + 1),
  }));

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

const Categories = Schema.UniqueArray(ExtensionCategoryId).check(Schema.isMaxLength(50));

/** Something that extensions have in common, such as a country, by which customers look for them. */
export const ExtensionCategoryInput = Schema.Struct({ name: TranslatedLine, position: Schema.Int });
export type ExtensionCategoryInput = typeof ExtensionCategoryInput.Type;

export const ExtensionCategoryView = Schema.Struct({ id: ExtensionCategoryId, ...ExtensionCategoryInput.fields });
export type ExtensionCategoryView = typeof ExtensionCategoryView.Type;

/** How many characters a name may have before its extension. No registry allows more than 63. */
export const NameLength = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 63 }));

/** How many characters a name has before its extension, as people write them: `bücher.example` has six. */
export const lengthOf = (name: HostName): number =>
  pipe(String.split(name, "."), Array.headNonEmpty, punycode.toUnicode, (label) => Array.fromIterable(label).length);

/** Whether a name is as long as names of its extension may be. */
export const fits = (name: HostName, { longest, shortest }: { readonly shortest: number; readonly longest: number }) =>
  Number.between(lengthOf(name), { minimum: shortest, maximum: longest });

/** The server of a registry that tells about the names of an extension. */
export const Lookup = Schema.Union([
  /** RDAP: what is below the address at `domain/<name>`. */
  Schema.TaggedStruct("rdap", { server: SecureAddress }),
  /** WHOIS on port 43, whose answers are text. Those about a free name say something that the others do not. */
  Schema.TaggedStruct("whois", { server: HostName, free: Line.check(Schema.isMaxLength(200)) }),
]);
export type Lookup = typeof Lookup.Type;

const lengths = fitting<{ readonly shortest: number; readonly longest: number }>(
  "longest",
  "maximum_after_minimum",
  ({ longest, shortest }) => shortest <= longest,
);

/** What is changed of an extension that is on sale. */
export const ExtensionEdit = Schema.Struct({
  /** The registrar that its domains are registered at; staff register them if there is none. */
  registrar: Schema.NullOr(RegistrarName),
  /** Whether a transfer needs a code from the registrar before. */
  authCodeRequired: Schema.Boolean,
  /** Whether a domain is ordered at its registrar only once its order is accepted, beside being paid for. */
  acceptanceRequired: Schema.Boolean,
  label: Schema.NullOr(ExtensionLabel),
  categories: Categories,
  /** How long an expired domain can still be renewed, and after that be bought back. Empty ones are as usual. */
  graceDays: Days,
  redemptionDays: Days,
  /** From how many days before its expiry a domain can be renewed by its customer. Empty is as usual. */
  renewDaysBefore: Days,
  /** How many characters the names have that are registered here. Transfers bring names that exist already. */
  shortest: NameLength,
  longest: NameLength,
  /** Where wsctl asks about names itself, instead of the RDAP server that IANA lists for the extension. */
  lookup: Schema.NullOr(Lookup),
  prices: Schema.Array(Schema.Struct({ ...payer, ...DomainPrices.fields })).check(
    Schema.isMaxLength(5000),
    oneEach(({ currency, groupId, years }) => `${currency} ${years} ${groupId}`),
  ),
  fees: Schema.Array(Schema.Struct({ ...payer, ...DomainFees.fields })).check(
    Schema.isMaxLength(500),
    oneEach(({ currency, groupId }) => `${currency} ${groupId}`),
  ),
}).check(lengths);
export type ExtensionEdit = typeof ExtensionEdit.Type;

export const ExtensionInput = Schema.Struct({ extension: Extension, ...ExtensionEdit.fields }).check(lengths);
export type ExtensionInput = typeof ExtensionInput.Type;

/** A line in the list of extensions. */
export const ExtensionEntry = Schema.Struct({
  extension: Extension,
  registrar: Schema.NullOr(RegistrarName),
  label: Schema.NullOr(ExtensionLabel),
  categories: Categories,
  /** What a year costs in the default currency. */
  ...prices,
});
export type ExtensionEntry = typeof ExtensionEntry.Type;

/** Extensions with which the same is done. */
export const SomeExtensions = Schema.UniqueArray(Extension).check(Schema.isMinLength(1), Schema.isMaxLength(2000));

/** What is changed of several extensions at once. What is left out stays as it is at each of them. */
export const ExtensionsChange = Schema.Struct({
  extensions: SomeExtensions,
  registrar: Schema.optionalKey(ExtensionEdit.fields.registrar),
  authCodeRequired: Schema.optionalKey(Schema.Boolean),
  acceptanceRequired: Schema.optionalKey(Schema.Boolean),
  label: Schema.optionalKey(ExtensionEdit.fields.label),
  /** The categories that they come into, and those that they leave. */
  join: Schema.optionalKey(Categories),
  leave: Schema.optionalKey(Categories),
  /** Offers them for up to so many years, at what `overYears` makes of the prices for one. */
  years: Schema.optionalKey(Years),
  /** What a year of an extra costs in the default currency. Others follow by their rates. Without a price it is not offered. */
  extras: Schema.optionalKey(
    Schema.Struct(Record.fromIterableWith(DomainExtra.literals, (extra) => [extra, Schema.optionalKey(OptionalPrice)])),
  ),
});
export type ExtensionsChange = typeof ExtensionsChange.Type;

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
