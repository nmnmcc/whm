/**
 * The store as visitors and customers see it. Texts of the operator come in
 * the language of the reader, or else in another one that there is.
 */
import { Array, Option, Order, pipe, Predicate, Record, Schema, Struct } from "effect";

import { Address } from "./Address.ts";
import { Amount, Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart, isOrderable } from "./Cart.ts";
import { AskedField } from "./CustomFields.ts";
import { Cycle, Period } from "./Cycle.ts";
import { Reason } from "./Errors.ts";
import { DomainPrices, LateTerm, NameLength } from "./Extensions.ts";
import {
  DomainId,
  ExtensionCategoryId,
  OptionId,
  OptionValueId,
  ProductGroupId,
  ProductId,
  ServiceId,
  TraitId,
} from "./Ids.ts";
import { Language } from "./Language.ts";
import { UsageOffer } from "./Metering.ts";
import { Currency } from "./Money.ts";
import { Range } from "./Options.ts";
import { WordsInUse } from "./OwnWords.ts";
import { WayToPay } from "./Payments.ts";
import { PromotionCode } from "./Promotions.ts";
import { Rate } from "./Rate.ts";
import { SearchTextsView } from "./SearchTexts.ts";
import { Arrival } from "./StockWaits.ts";
import { Charged } from "./Tax.ts";
import { TaxIdState } from "./TaxId.ts";
import { CountryCode, CurrencyCode, Extension, HostName, OptionalLine, Slug } from "./Text.ts";
import { FoundText } from "./Translated.ts";
import { DomainExtra, DomainKind, ExtensionLabel, OptionKind, PayType, Quantities } from "./Vocabulary.ts";

/** How someone looks at the store. Customers see it in the currency of their account. */
export const Look = Schema.Struct({
  language: Language,
  /** The currency that a visitor has chosen before. One that is not on offer any more is the default one. */
  currency: Schema.optionalKey(CurrencyCode),
  /** Where a visitor is, which decides the taxes. Without it, that is the country of the operator. */
  country: Schema.optionalKey(CountryCode),
});
export type Look = typeof Look.Type;

/** Whether prices are listed with the taxes of the reader in them. */
export const PricesListed = Schema.Literals(["with_taxes", "without_taxes"]);
export type PricesListed = typeof PricesListed.Type;

/** How someone looks at a list of prices. */
export const ListLook = Schema.Struct({
  ...Look.fields,
  /** Without it, prices are listed as the operator sets them. */
  prices: Schema.optionalKey(PricesListed),
});
export type ListLook = typeof ListLook.Type;

/** The taxes of the reader on what is listed, and whether the prices contain them. */
export const ListedTaxes = Schema.Struct({
  areIncluded: Schema.Boolean,
  /** None if the reader pays none. */
  levels: Schema.Array(Schema.Struct({ name: Schema.String, rate: Rate })),
});
export type ListedTaxes = typeof ListedTaxes.Type;

/**
 * What decides the taxes of somebody who has no account yet: where they are, and the tax number of their company. An
 * authority is asked about the number at once.
 */
export const Stranger = Schema.Struct({ ...Struct.pick(Address.fields, ["country", "area"]), taxId: OptionalLine });
export type Stranger = typeof Stranger.Type;

/** What is known of the number of a buyer who would owe the taxes themselves with it. */
const QuotedTaxId = Schema.Struct({
  /** Taxes are charged unless it is confirmed. */
  state: TaxIdState,
  /** Whose it is, for somebody without an account, if the authority tells that. */
  name: Schema.String,
  /** The same of the address, as far as it can be read as one of its country. */
  address: Schema.NullOr(Address),
});

/** A cart of which somebody wants to know what it costs. */
export const QuoteRequest = Schema.Struct({
  ...Cart.fields,
  /** Without it, visitors are told the taxes in the country of the operator. Those of customers follow their account. */
  stranger: Schema.optionalKey(Stranger),
}).check(...isOrderable);
export type QuoteRequest = typeof QuoteRequest.Type;

/** What something costs in a cycle, with the discount of the customer's group. */
export const Offer = Schema.Struct({ cycle: Cycle, price: Price, setupFee: Price });
export type Offer = typeof Offer.Type;

const product = {
  id: ProductId,
  slug: Slug,
  name: FoundText,
  description: FoundText,
  payType: PayType,
  /** The cycles in which it can be ordered, the shortest first. */
  offers: Schema.NonEmptyArray(Offer),
  quantities: Quantities,
  isSoldOut: Schema.Boolean,
  /** After how many periods it is paid for in full, unless it never is. */
  periods: Schema.NullOr(Schema.Int),
  /** After how many days it ends by itself, unless it goes on. */
  termDays: Schema.NullOr(Schema.Int),
};

/** How much a product has of a trait. Without a text it simply has it. */
const TraitValue = Schema.NullOr(FoundText);

/** A section of the store with what is sold there. */
export const StoreGroup = Schema.Struct({
  id: ProductGroupId,
  slug: Slug,
  name: FoundText,
  headline: FoundText,
  searchTexts: SearchTextsView,
  /** What its products are compared by: first what tells them apart, then what all of them have alike. */
  traits: Schema.Array(Schema.Struct({ id: TraitId, name: FoundText })),
  products: Schema.Array(
    Schema.Struct({
      ...product,
      /** What it has of these traits. One that is missing it has not. */
      traits: Schema.Record(TraitId, TraitValue),
    }),
  ),
});
export type StoreGroup = typeof StoreGroup.Type;

/** How much a product has of a trait, for whoever compares: nothing at all, or that it has it, or a text. */
const hadOf = ({ traits }: StoreGroup["products"][number], id: TraitId): string | null =>
  Option.match(Record.get(traits, id), { onNone: () => null, onSome: (value) => value?.text ?? "" });

/** Puts what tells products apart before what all of them have alike, and leaves out what none of them has. */
export const comparedBy = ({ products, traits }: Pick<StoreGroup, "products" | "traits">): StoreGroup["traits"] =>
  pipe(
    Array.map(traits, (trait) => ({ trait, had: Array.dedupe(Array.map(products, (one) => hadOf(one, trait.id))) })),
    Array.filter(({ had }) => Array.some(had, Predicate.isNotNull)),
    Array.sortBy(Order.mapInput(Order.Boolean, ({ had }) => had.length === 1)),
    Array.map(Struct.get("trait")),
  );

/** What some products can have for more money: an add-on, or something that can be chosen for them. */
export const StoreExtra = Schema.Struct({
  id: Schema.Union([ProductId, OptionValueId]),
  name: FoundText,
  /** What is chosen, such as "50 GB". An add-on has nothing like that. */
  value: Schema.NullOr(FoundText),
  products: Schema.Array(ProductId),
  offers: Schema.NonEmptyArray(Offer),
});
export type StoreExtra = typeof StoreExtra.Type;

const listed = { currency: Currency, taxes: ListedTaxes, extras: Schema.Array(StoreExtra) };

export const Storefront = Schema.Struct({ ...listed, groups: Schema.Array(StoreGroup) });
export type Storefront = typeof Storefront.Type;

export const StoreSection = Schema.Struct({ ...listed, group: StoreGroup });
export type StoreSection = typeof StoreSection.Type;

/** A product alone in its section, for staff who look at it before customers do. */
export const ProductPreview = Schema.Struct({
  ...StoreSection.fields,
  /** What the pages for customers say otherwise than usual in the language. */
  words: WordsInUse,
});
export type ProductPreview = typeof ProductPreview.Type;

const StoreOption = Schema.Struct({
  id: OptionId,
  name: FoundText,
  kind: OptionKind,
  /** How many can be ordered of a quantity, and in which unit; no limit without a maximum. */
  ...Range.fields,
  unit: Schema.NullOr(FoundText),
  /** What can be chosen, with what it adds to the price in each cycle of the product. */
  values: Schema.NonEmptyArray(
    Schema.Struct({ id: OptionValueId, name: FoundText, offers: Schema.NonEmptyArray(Offer) }),
  ),
});

const StoreAddon = Schema.Struct({
  id: ProductId,
  name: FoundText,
  description: FoundText,
  quantities: Quantities,
  /** For each cycle of the product in which it can be had, in which cycle it is billed and what it costs. */
  offers: Schema.NonEmptyArray(Schema.Struct({ with: Cycle, ...Offer.fields })),
});

/** Whether a domain is registered or brought here together with what it is for, or is there already. */
export const DomainSource = Schema.Literals(["register", "transfer", "own", "temporary"]);
export type DomainSource = typeof DomainSource.Type;

/** A product with everything that can be chosen for it. What the choices come to is told by a quote. */
export const StoreProduct = Schema.Struct({
  ...product,
  currency: Currency,
  group: Schema.Struct({ slug: Slug, name: FoundText }),
  searchTexts: SearchTextsView,
  /** What it has, in the order of its section. */
  traits: Schema.Array(Schema.Struct({ name: FoundText, value: TraitValue })),
  /** What it is ordered for, if anything: a domain, which can be registered along with it, or the host name of a server. */
  naming: Schema.NullOr(Schema.Literals(["domain", "hostname"])),
  /** What is known of the day on which there will be more of it, if it is sold out. */
  arrival: Schema.NullOr(Arrival),
  /** How customers can come by the domain for it, the usual way first. The store registers and transfers what it sells. */
  sources: Schema.Array(DomainSource),
  /** Whether they can say which SSH key gets in, as it is a server. */
  takesKey: Schema.Boolean,
  /** The name below which they choose a temporary address, if there are any. */
  temporaryUnder: Schema.NullOr(HostName),
  /** When it would end if it was ordered today. Nothing if it goes on, or if staff have to do something before it begins. */
  term: Schema.NullOr(
    Schema.Struct({
      /** The day on which a mail reminds of that, if one does. */
      remindedOn: Schema.NullOr(CalendarDate),
      endsOn: CalendarDate,
    }),
  ),
  options: Schema.Array(StoreOption),
  addons: Schema.Array(StoreAddon),
  /** What it costs by how much of it is used, on top of its price. It is invoiced after the end of each month. */
  usage: Schema.Array(UsageOffer),
});
export type StoreProduct = typeof StoreProduct.Type;

/** Records of the domain name system that have to change before a domain leads to a product. */
export const DomainDirection = Schema.Struct({
  type: Schema.Literals(["NS", "A"]),
  /** What they say now. Nothing if nobody could tell. */
  now: Schema.NullOr(Schema.Array(Schema.String)),
  /** What they have to say once the product is set up. */
  target: Schema.NonEmptyArray(Schema.String),
});
export type DomainDirection = typeof DomainDirection.Type;

/** A domain extension on sale. */
export const StoreExtension = Schema.Struct({
  extension: Extension,
  /** Whether a transfer needs a code from the registrar before. */
  authCodeRequired: Schema.Boolean,
  /** How many characters a name has before the extension, to be registered. */
  shortest: NameLength,
  longest: NameLength,
  /** Whether names in other letters than a to z can be had. */
  international: Schema.Boolean,
  label: Schema.NullOr(ExtensionLabel),
  categories: Schema.Array(ExtensionCategoryId),
  prices: Schema.Array(DomainPrices),
  /** What domains can have beside their name, and what a year of it costs. */
  extras: Schema.Array(Schema.Struct({ extra: DomainExtra, price: Amount })),
  /** Whether a domain with DNS records can send its visitors on to another address. */
  redirects: Schema.Boolean,
  /** For how long a domain that has expired can still be renewed, and what that costs beside the renewal. */
  late: Schema.Array(LateTerm),
});
export type StoreExtension = typeof StoreExtension.Type;

export const StoreExtensions = Schema.Struct({
  currency: Currency,
  taxes: ListedTaxes,
  extensions: Schema.Array(StoreExtension),
  /** What the extensions can be looked for by. */
  categories: Schema.Array(Schema.Struct({ id: ExtensionCategoryId, name: FoundText })),
});
export type StoreExtensions = typeof StoreExtensions.Type;

/** What a search for a domain is narrowed down to, beside the name that was written with its extension. */
export const Narrowing = Schema.Struct({
  /** Only names with extensions in it. */
  category: Schema.optionalKey(ExtensionCategoryId),
  /** Only names with this one, whatever its categories are. */
  extension: Schema.optionalKey(Extension),
  /** How many characters names have before their extension, at most. */
  longest: Schema.optionalKey(Schema.FiniteFromString.pipe(Schema.decodeTo(NameLength))),
});
export type Narrowing = typeof Narrowing.Type;

/**
 * Whether a domain can be had: the registry wants more for `premium` ones,
 * `unknown` ones are checked by staff, and those `not_offered` have an
 * extension that is not on sale. `misfit` names are shorter or longer than
 * names of their extension may be, and `ascii_only` ones have other letters
 * than a to z where nobody sells such.
 */
export const DomainState = Schema.Literals([
  "available",
  "premium",
  "taken",
  "unknown",
  "not_offered",
  "misfit",
  "ascii_only",
]);
export type DomainState = typeof DomainState.Type;

export const FoundDomain = Schema.Struct({
  name: HostName,
  state: DomainState,
  /** Nothing if its extension is not on sale. */
  extension: Schema.NullOr(StoreExtension),
  /** What a year of a `premium` one costs. Nothing if nobody can order it here. */
  premium: Schema.NullOr(Schema.Struct({ register: Amount, renew: Amount })),
});
export type FoundDomain = typeof FoundDomain.Type;

/** The wanted name comes first if it was a whole one. */
export const FoundDomains = Schema.Struct({ currency: Currency, domains: Schema.Array(FoundDomain) });
export type FoundDomains = typeof FoundDomains.Type;

/** The same while some registries have not answered yet: all names at first, and later those of which more is known. */
export const FoundSoFar = Schema.Struct({
  ...FoundDomains.fields,
  /** The names of which nobody has told yet whether they can be had. */
  awaited: Schema.Array(HostName),
});
export type FoundSoFar = typeof FoundSoFar.Type;

/** All that is known once more has become known. */
export const joined = (before: FoundSoFar, { awaited, currency, domains }: FoundSoFar): FoundSoFar => ({
  currency,
  domains: Array.map(before.domains, (known) =>
    Option.getOrElse(
      Array.findFirst(domains, ({ name }) => name === known.name),
      () => known,
    ),
  ),
  awaited,
});

const QuotedLine = Schema.Struct({
  name: Schema.String,
  /** What else there is to say of it, such as its period, and what was chosen for it. */
  details: Schema.Array(Schema.String),
  /** Before what a promotion takes off it. */
  amount: Amount,
});

/** Why it cannot be ordered, if it cannot. It has no lines then, and the sums are those of the rest. */
const refusal = { refusal: Schema.NullOr(Reason) } as const;

/** A line of a product that is ordered. */
const QuotedProductLine = Schema.Struct({
  ...QuotedLine.fields,
  /** The add-on that it is for, or nothing if it is for the product itself. */
  addonId: Schema.NullOr(ProductId),
  /** How often it is paid, which a set-up fee is only once. */
  cycle: Cycle,
});

/** A line of a domain that is ordered. */
const QuotedDomainLine = Schema.Struct({
  ...QuotedLine.fields,
  /** The extra that it is for, or nothing if it is for the domain itself. */
  extra: Schema.NullOr(DomainExtra),
});

/** What is paid again and again after an order, each time for everything that is renewed together. */
const Returning = Schema.Struct({
  /** How many months there are from one time to the next. */
  months: Schema.Int,
  from: CalendarDate,
  /** The last time at this price, if it changes or ends then. */
  until: Schema.NullOr(CalendarDate),
  /** With the taxes of today. */
  amount: Amount,
});

/** All that is paid for the periods that begin within twelve months, the first ones included. */
const FirstYear = Schema.Struct({
  /** Each line of the quote in the same order, with its renewals. */
  items: Schema.Array(Schema.Struct(Struct.pick(QuotedLine.fields, ["name", "amount"]))),
  /** What a promotion takes off all of them. */
  off: Amount,
  taxes: Schema.Array(Charged),
  total: Amount,
  /** When it is paid. Payments of the same amount that follow each other are one entry. */
  payments: Schema.Array(Schema.Struct({ from: CalendarDate, until: CalendarDate, count: Schema.Int, each: Amount })),
});

/** What a cart costs, in the order of the cart: now, each time that it is renewed, and in a year. */
export const CartQuote = Schema.Struct({
  currency: Currency,
  products: Schema.Array(
    Schema.Struct({
      productId: ProductId,
      cycle: Cycle,
      ...refusal,
      lines: Schema.Array(QuotedProductLine),
      /** The first period; nothing if it does not recur. */
      period: Schema.NullOr(Period),
      /** The custom fields of the product, which the order asks. */
      fields: Schema.Array(AskedField),
    }),
  ),
  domains: Schema.Array(
    Schema.Struct({
      name: HostName,
      kind: DomainKind,
      ...refusal,
      lines: Schema.Array(QuotedDomainLine),
      /** Whether the registry wants more for this name than for others. It is ordered and renewed year by year. */
      premium: Schema.Boolean,
      /** What the registry asks, in the language of the reader, and has to know when the name is ordered. */
      fields: Schema.Array(AskedField),
    }),
  ),
  renewals: Schema.Array(Schema.Struct({ domainId: DomainId, lines: Schema.Array(QuotedLine) })),
  renewedServices: Schema.Array(Schema.Struct({ serviceId: ServiceId, lines: Schema.Array(QuotedLine) })),
  /** The promotion, with what it takes off the lines, or why it does not count for this cart. */
  promotion: Schema.NullOr(Schema.Struct({ code: PromotionCode, off: Amount, refusal: Schema.NullOr(Reason) })),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount,
  taxes: Schema.Array(Charged),
  taxInclusive: Schema.Boolean,
  /** The tax number of the buyer. Nothing if it changes nothing about the taxes. */
  taxId: Schema.NullOr(QuotedTaxId),
  total: Amount,
  later: Schema.Array(Returning),
  year: FirstYear,
  /** The ways in which whoever orders can pay for it, in their order. */
  ways: Schema.Array(WayToPay),
});
export type CartQuote = typeof CartQuote.Type;
