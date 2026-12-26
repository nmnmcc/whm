/**
 * The store as visitors and customers see it.
 *
 * What a visitor who is not signed in sees of the front, of a product and of
 * the extensions is the same for everyone who reads in the same language and
 * currency, so that it can be kept for them. It has to be forgotten when
 * something of the catalogue, a currency or the rules of the operator are
 * saved, and when the stock of a product runs out or fills up again. Customers
 * see the prices of their group, and quotes are never kept.
 */
import { and, inArray, sql } from "drizzle-orm";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Predicate, Record, Stream, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Cart, CartDomain } from "#domain/Cart";
import type { PremiumCosts } from "#domain/Costs";
import * as Cycle from "#domain/Cycle";
import { charged, type Fees, type Taxable } from "#domain/Discount";
import { nameWith, type WantedDomain, wholeName } from "#domain/DomainIdeas";
import { Refused } from "#domain/Errors";
import { fits, lengthOf } from "#domain/Extensions";
import type { CustomerId, ProductGroupId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { SearchTexts } from "#domain/SearchTexts";
import {
  comparedBy,
  type DomainState,
  type FoundDomain,
  type FoundDomains,
  type FoundSoFar,
  type ListedTaxes,
  type ListLook,
  type Look,
  type Narrowing,
  type Offer,
  type StoreExtension,
  type StoreExtensions,
  type StoreExtra,
  type Storefront,
  type StoreGroup,
  type StoreProduct,
  type StoreSection,
} from "#domain/Store";
import * as Tax from "#domain/Tax";
import type { Taxed } from "#domain/TaxRules";
import { givenUnder, needsName } from "#domain/TemporaryAddress";
import {
  type CurrencyCode,
  type Extension,
  extensionOf,
  type HostName,
  isInternational,
  type Slug,
} from "#domain/Text";
import type { Found, Translated } from "#domain/Translated";
import { SoldProductStatus } from "#domain/Vocabulary";
import { quantityText } from "#localization/Measures";

import { Actor, columns } from "./Actor.ts";
import * as CartQuotes from "./CartQuotes.ts";
import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Limits from "./Limits.ts";
import type { Finding } from "./modules/Authority.ts";
import { asked, first, inquiry, known, ofAccount, Office } from "./Operation.ts";
import * as PanelChoices from "./PanelChoices.ts";
import * as Premiums from "./Premiums.ts";
import * as Pricing from "./Pricing.ts";
import * as Registration from "./Registration.ts";
import * as Renewals from "./Renewals.ts";
import * as StockWaits from "./StockWaits.ts";
import * as Taxes from "./Taxes.ts";
import * as TaxIdStates from "./TaxIdStates.ts";
import * as Traits from "./Traits.ts";
import * as UsagePrices from "./UsagePrices.ts";
import * as Whois from "./Whois.ts";
import { wordingFor } from "./Wording.ts";

/** Who looks at the store, and how. */
export interface Visitor extends ListLook {
  /** The account that they are signed in to. */
  readonly customerId: CustomerId | null;
  /** What decides the taxes of somebody without one, as far as they have said it. */
  readonly stranger?: Taxed;
  /** What an authority has just said of the number of that one. */
  readonly finding?: Finding | null;
}

/** Whoever looks at prices, and how these are listed for them. */
interface Viewer extends Pricing.Buyer {
  readonly prices: ListLook["prices"];
}

interface Shopper {
  readonly buyer: Viewer;
  readonly currency: Currency;
}

/** As long as somebody has not said where they are, they pay what people in the country of the operator do. */
export const unknown: Taxed = { address: null, taxId: "", confirmedTaxId: null, taxExempt: false };

/** A visitor pays in the currency that they have chosen, if it is on offer, and a customer in that of the account. */
const shopperOf = Effect.fn("Store.shopperOf")(function* ({
  customerId,
  language,
  currency: wanted,
  country,
  prices,
  stranger = country === undefined ? unknown : { ...unknown, address: { country, area: "" } },
}: Visitor) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  if (Predicate.isNotNull(customerId)) {
    const { money, ...customer } = yield* asked(
      read.query.customers.findFirst({ where: { id: customerId }, with: { money: true } }),
    );
    return {
      buyer: { ...(yield* Pricing.buyerOf({ ...customer, language })), prices },
      currency: Struct.pick(money, ["code", "decimals"]),
    } satisfies Shopper;
  }
  const currency = Struct.pick(yield* Currencies.chosen(wanted), ["code", "decimals"]);
  const { relief, taxes } = yield* Taxes.of(stranger);
  return {
    buyer: {
      id: null,
      currency: currency.code,
      wording: wordingFor({ language, region: null, timeZone: null }, settings),
      groupId: null,
      terms: { discount: Rate.zero, relief },
      taxes,
      // Who orders registers on the same day.
      billingDay: Pricing.billingDayOf(settings, today),
      seesHidden: false,
      prices,
    },
    currency,
  } satisfies Shopper;
});

/** Chooses for each text of the operator the language to show it in. */
const textsFor =
  ({ wording }: Pricing.Buyer) =>
  (text: Translated) =>
    wording.find(text) ?? { text: "", language: wording.language };

/** The same for a text that need not be there. */
const maybeTextFor =
  ({ wording }: Pricing.Buyer) =>
  (text: Translated): Found | null =>
    wording.find(text) ?? null;

/** What search engines are told in the language of the buyer, if the operator has written anything for them. */
const searchTextsFor = ({ wording }: Pricing.Buyer, { description, title }: SearchTexts) => ({
  title: wording.find(title)?.text ?? null,
  description: wording.find(description)?.text ?? null,
});

/** An amount as it is listed, with the taxes of the reader in it or without them. */
const listed = (
  amount: Amount.Amount,
  { prices, taxes }: Pick<Viewer, "prices" | "taxes">,
  { taxable }: Taxable,
): Amount.Amount => {
  if (prices === undefined) return amount;
  const { subtotal, total } = Tax.compute(taxes, [{ amount, taxable }]);
  return prices === "with_taxes" ? total : subtotal;
};

/** What the reader is told of the taxes on what is listed. */
const taxesFor = ({ prices, taxes, wording }: Viewer): ListedTaxes => ({
  areIncluded: prices === undefined ? taxes.inclusive : prices === "with_taxes",
  levels: pipe(
    [taxes.tax1, taxes.tax2],
    Array.filter(({ rate }) => rate > 0),
    Array.map(({ name, rate }) => ({ name: wording.translate(name), rate })),
  ),
});

/** What something costs whoever looks at it. */
const offerFor = (cycle: Cycle.Cycle, fees: Fees, viewer: Viewer, what: Taxable): Offer => {
  const { price, setup } = Pricing.charged(fees, viewer, what);
  return { cycle, price: listed(price, viewer, what), setupFee: listed(setup, viewer, what) };
};

/** The cycles in which a product can be ordered, the shortest first, with what it costs the buyer. */
const offersOf = (product: Pick<Pricing.Product, "taxable"> & Pricing.Sold, buyer: Viewer): ReadonlyArray<Offer> =>
  pipe(
    product.payType === "recurring" ? Cycle.Recurring.literals : [product.payType],
    Array.map((wanted) =>
      Option.map(Pricing.offerIn(product, wanted), ({ cycle, fees }) => offerFor(cycle, fees, buyer, product)),
    ),
    Array.getSomes,
  );

const entryOf = (
  product: Pick<
    Pricing.Product,
    "description" | "id" | "name" | "periods" | "quantities" | "slug" | "stock" | "taxable" | "termDays"
  > &
    Pricing.Sold,
  buyer: Viewer,
) => {
  const textOf = textsFor(buyer);
  const offers = offersOf(product, buyer);
  const { slug } = product;
  return Array.isReadonlyArrayNonEmpty(offers) && Predicate.isNotNull(slug)
    ? Option.some({
        ...Struct.pick(product, ["id", "payType", "quantities", "periods", "termDays"]),
        slug,
        name: textOf(product.name),
        description: textOf(product.description),
        offers,
        isSoldOut: Predicate.isNotNull(product.stock) && product.stock <= 0,
      })
    : Option.none();
};

type Entry = Parameters<typeof entryOf>[0];
type Compared = Effect.Success<ReturnType<typeof Traits.inGroups>>;

/** A section with some products, each with what it has of what the section compares them by. */
const sectionOf = (
  {
    headline,
    id,
    name,
    products: sold,
    searchTexts,
    slug,
  }: Pick<typeof tables.productGroups.$inferSelect, "headline" | "id" | "name" | "searchTexts" | "slug"> & {
    readonly products: ReadonlyArray<Entry>;
  },
  compared: Compared,
  buyer: Viewer,
): StoreGroup => {
  const textOf = textsFor(buyer);
  const maybeTextOf = maybeTextFor(buyer);
  const traits = Array.filter(compared, ({ groupId }) => groupId === id);
  const products = Array.getSomes(
    Array.map(sold, (product) =>
      Option.map(entryOf(product, buyer), (entry) => ({
        ...entry,
        traits: Record.fromEntries(
          Array.flatMap(traits, ({ had, id: trait }) =>
            Option.match(Record.get(had, product.id), {
              onNone: () => [],
              onSome: (value) => [[trait, maybeTextOf(value)] as const],
            }),
          ),
        ),
      })),
    ),
  );
  return {
    id,
    slug,
    name: textOf(name),
    headline: textOf(headline),
    searchTexts: searchTextsFor(buyer, searchTexts),
    traits: comparedBy({
      products,
      traits: Array.map(traits, (trait) => ({ id: trait.id, name: textOf(trait.name) })),
    }),
    products,
  };
};

const sectionColumns = { id: true, slug: true, name: true, headline: true, searchTexts: true } as const;

/** Everything that can be chosen for a product. */
const optionsOf = ({ optionGroups }: Pick<Pricing.Product, "optionGroups">) =>
  Array.flatMap(optionGroups, ({ options }) => options);

/** What can be had in addition to some products, with each of them that it is for. */
const extrasOf = (products: ReadonlyArray<Pricing.Product>, buyer: Viewer): ReadonlyArray<StoreExtra> => {
  const { format, language, messages, translate } = buyer.wording;
  const textOf = textsFor(buyer);
  const all = Array.flatMap(products, (product) => [
    ...Array.flatMap(Pricing.addonsAtOrder(product, buyer), (addon) =>
      addon.stock === 0
        ? []
        : [
            {
              id: addon.id,
              name: textOf(addon.name),
              value: null,
              product: product.id,
              offers: offersOf(addon, buyer),
            },
          ],
    ),
    ...Array.flatMap(optionsOf(product), (option) =>
      Array.flatMap(option.values, (value) => {
        // What is sold in steps is listed by one of them.
        const quantity = option.kind === "quantity" ? option.step : 1;
        const offers = Array.map(
          offersOf({ ...Struct.pick(product, ["payType", "taxable"]), prices: value.prices }, buyer),
          ({ cycle, price, setupFee }) => ({
            cycle,
            price: Amount.times(price, quantity),
            setupFee: Amount.times(setupFee, quantity),
          }),
        );
        return option.hidden || value.hidden || Array.every(offers, ({ price, setupFee }) => price + setupFee === 0)
          ? []
          : [
              {
                id: value.id,
                name: textOf(option.name),
                value: {
                  select: textOf(value.name),
                  toggle: null,
                  quantity: { text: quantityText({ format, messages, translate }, quantity, option.unit), language },
                }[option.kind],
                product: product.id,
                offers,
              },
            ];
      }),
    ),
  ]);
  return Array.flatMap(Record.values(Array.groupBy(all, ({ id }) => id)), (same) => {
    const [{ id, name, offers, value }] = same;
    return Array.isReadonlyArrayNonEmpty(offers)
      ? [{ id, name, value, products: Array.map(same, ({ product }) => product), offers }]
      : [];
  });
};

/** Sections with the products that are for sale there in the currency of the buyer, and what these can have beside. */
const sections = Effect.fnUntraced(function* (
  where: { readonly hidden: false } | { readonly slug: Slug },
  buyer: Viewer,
) {
  const { read } = yield* Database;
  const found = yield* read.query.productGroups.findMany({
    columns: sectionColumns,
    where,
    orderBy: { position: "asc", id: "asc" },
    with: {
      products: {
        columns: { id: true },
        where: { status: "listed" },
        orderBy: { position: "asc", id: "asc" },
      },
    },
  });
  const compared = yield* Traits.inGroups(Array.map(found, Struct.get("id")));
  const products = yield* Pricing.findProducts(
    Array.map(Array.flatMap(found, Struct.get("products")), Struct.get("id")),
    buyer.currency,
  );
  const sold = Array.map(found, (group) => ({
    ...group,
    products: Array.getSomes(
      Array.map(group.products, ({ id }) => Array.findFirst(products, (product) => product.id === id)),
    ),
  }));
  return {
    groups: Array.map(sold, (group) => sectionOf(group, compared, buyer)),
    extras: extrasOf(Array.flatMap(sold, Struct.get("products")), buyer),
    taxes: taxesFor(buyer),
  };
});

/** The section in which a product is to stand, with nothing else in it, as a visitor would see it. */
export const sectionWith = Effect.fn("Store.sectionWith")(function* (
  id: ProductGroupId,
  /** The product with its prices in the currency in which it is seen. */
  priced: (currency: CurrencyCode) => Entry,
  look: Look,
) {
  const { read } = yield* Database;
  const { buyer, currency } = yield* shopperOf({ ...look, customerId: null });
  const found = yield* asked(read.query.productGroups.findFirst({ columns: sectionColumns, where: { id } }));
  return {
    currency,
    taxes: taxesFor(buyer),
    group: sectionOf({ ...found, products: [priced(buyer.currency)] }, yield* Traits.inGroups([id]), buyer),
    extras: [],
  } satisfies StoreSection;
});

/** The front of the store: every section that is not hidden and has something for sale. */
export const front = Effect.fn("Store.front")(function* (visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  const { groups, ...listing } = yield* sections({ hidden: false }, buyer);
  return {
    currency,
    ...listing,
    groups: Array.filter(groups, ({ products }) => products.length > 0),
  } satisfies Storefront;
});

/** One section by its address, also a hidden one. */
export const section = Effect.fn("Store.section")(function* (slug: Slug, visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  const { groups, ...listing } = yield* sections({ slug }, buyer);
  const group = yield* asked(Effect.succeed(groups[0]));
  return { currency, ...listing, group } satisfies StoreSection;
});

type Offers = StoreProduct["offers"];

/** An option with what can be chosen for it, unless nothing can be any more. */
const optionOf = (
  { hidden, values, ...option }: Pricing.Product["optionGroups"][number]["options"][number],
  offers: Offers,
  product: Taxable,
  buyer: Viewer,
) => {
  const textOf = textsFor(buyer);
  const shown = Array.map(
    Array.filter(values, (value) => !(hidden || value.hidden)),
    ({ id, name, prices }) => ({
      id,
      name: textOf(name),
      offers: Array.map(offers, ({ cycle }) => {
        const fees = Option.getOrElse(Pricing.feesIn(prices, cycle), () => Pricing.free);
        return offerFor(cycle, fees, buyer, product);
      }),
    }),
  );
  return Array.isReadonlyArrayNonEmpty(shown)
    ? Option.some({
        ...Struct.pick(option, ["id", "kind", "minimum", "maximum", "step"]),
        name: textOf(option.name),
        unit: Struct.keys(option.unit).length === 0 ? null : textOf(option.unit),
        values: shown,
      })
    : Option.none();
};

/** An add-on with the cycles of the product that it can be had in, if there are any. */
const addonOf = (
  { id, name, description, payType, prices, quantities, stock, taxable }: Pricing.Product["addons"][number],
  offers: Offers,
  buyer: Viewer,
) => {
  const textOf = textsFor(buyer);
  const priced = pipe(
    offers,
    Array.map(({ cycle }) =>
      Option.map(Pricing.offerIn({ payType, prices }, cycle), ({ cycle: billed, fees }) => ({
        with: cycle,
        ...offerFor(billed, fees, buyer, { taxable }),
      })),
    ),
    Array.getSomes,
  );
  return stock !== 0 && Array.isReadonlyArrayNonEmpty(priced)
    ? Option.some({ id, name: textOf(name), description: textOf(description), quantities, offers: priced })
    : Option.none();
};

/** The product that an address in the store leads to: its own, or the one that stands in for it now that its sale has ended. */
const standing = Effect.fn("Store.standing")(function* (slug: Slug) {
  const { read } = yield* Database;
  // Nothing is taken twice, so that two that stand in for each other are no circle.
  const line = sql`(
    with recursive line as (
      select ${tables.products.id}, ${tables.products.status}, ${tables.products.replacementId} from ${tables.products} where ${tables.products.slug} = ${slug}
      union
      select ${tables.products.id}, ${tables.products.status}, ${tables.products.replacementId} from ${tables.products}
      join line on line.replacement_id = ${tables.products.id} and line.status = 'retired'
    )
    select id from line
  )`;
  return yield* first(
    read
      .select({ id: tables.products.id })
      .from(tables.products)
      .where(and(sql`${tables.products.id} in ${line}`, inArray(tables.products.status, SoldProductStatus.literals))),
  );
});

/** When something would end that somebody orders today, as far as it begins without anybody looking at it. */
const termOf = Effect.fnUntraced(function* ({ setup, termDays }: Pricing.Product, isNewcomer: boolean) {
  const { settings, today } = yield* Office;
  const { acceptPaidOrders, checkNewCustomers, remindLastDay } = settings;
  const isLeftToStaff =
    setup === "never" || (setup === "accept" && !acceptPaidOrders) || (isNewcomer && checkNewCustomers);
  if (Predicate.isNull(termDays) || isLeftToStaff) return null;
  const endsOn = CalendarDate.addDays(today, termDays);
  const remindedOn = Predicate.isNull(remindLastDay) ? null : CalendarDate.addDays(endsOn, -remindLastDay);
  return { endsOn, remindedOn: remindedOn !== null && CalendarDate.isAfter(remindedOn, today) ? remindedOn : null };
});

/** A product by its address, also one that is not listed, with everything that can be chosen for it. */
export const product = Effect.fn("Store.product")(function* (slug: Slug, visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  const { today } = yield* Office;
  const textOf = textsFor(buyer);
  const { id } = yield* asked(standing(slug));
  const found = yield* known(Pricing.findProduct(id, buyer.currency));
  const entry = yield* asked(Effect.succeed(Option.getOrUndefined(entryOf(found, buyer))));
  const group = yield* asked(Effect.succeed(found.group ?? undefined));
  const maybeTextOf = maybeTextFor(buyer);
  const extensions = yield* extensionsFor(buyer);
  const sells = (kind: "register" | "transfer") =>
    Array.some(extensions, ({ prices }) => Array.some(prices, (price) => price[kind] !== null));
  const temporaryUnder = givenUnder(found);
  const naming = needsName(found) ? (found.kind === "server" ? "hostname" : "domain") : null;
  return {
    ...entry,
    currency,
    traits: Array.flatMap(yield* Traits.ofProducts([id]), ({ had, name }) =>
      Option.match(Record.get(had, id), {
        onNone: () => [],
        onSome: (value) => [{ name: textOf(name), value: maybeTextOf(value) }],
      }),
    ),
    group: { slug: group.slug, name: textOf(group.name) },
    searchTexts: searchTextsFor(buyer, found.searchTexts),
    naming,
    arrival: !entry.isSoldOut
      ? null
      : {
          on: found.arrivesOn === null || CalendarDate.isBefore(found.arrivesOn, today) ? null : found.arrivesOn,
          waiting: (yield* StockWaits.countsFor(id)).waiting,
        },
    sources: {
      domain: [
        ...(found.requireDomain ? [...Array.filter(["register", "transfer"] as const, sells), "own" as const] : []),
        ...(temporaryUnder === null ? [] : ["temporary" as const]),
      ],
      hostname: [],
      none: [],
    }[naming ?? "none"],
    takesKey: yield* PanelChoices.takesKey(found),
    temporaryUnder,
    term: yield* termOf(found, Predicate.isNull(buyer.id)),
    options: pipe(
      optionsOf(found),
      Array.map((option) => optionOf(option, entry.offers, found, buyer)),
      Array.getSomes,
    ),
    addons: Array.getSomes(
      Array.map(Pricing.addonsAtOrder(found, buyer), (addon) => addonOf(addon, entry.offers, buyer)),
    ),
    usage: yield* UsagePrices.offersFor(found, buyer),
  } satisfies StoreProduct;
});

/** Why a name of an extension on sale could not be registered here, even if it is free. */
const hindrance = (name: HostName, extension: StoreExtension): DomainState | null =>
  !fits(name, extension) ? "misfit" : isInternational(name) && !extension.international ? "ascii_only" : null;

export const extensionsFor = Effect.fnUntraced(function* (buyer: Viewer) {
  const { settings } = yield* Office;
  const found = yield* Pricing.findExtensions(buyer);
  const taxed = { taxable: settings.taxDomains };
  const costs = (price: Amount.Amount) => listed(charged(price, buyer.terms, taxed), buyer, taxed);
  const shown = (price: Amount.Amount | null) => (Predicate.isNull(price) ? null : costs(price));
  const sold = Array.filter(found, ({ isOnSale, prices }) => isOnSale && prices.length > 0);
  return yield* Effect.forEach(
    sold,
    Effect.fnUntraced(function* ({ late, prices, ...extension }) {
      const { registrar } = extension;
      return {
        extension: extension.tld,
        ...Struct.pick(extension, ["authCodeRequired", "label", "shortest", "longest"]),
        international: yield* Pricing.isInternationalAt(settings, registrar),
        categories: Array.map(extension.categories, Struct.get("id")),
        extras: Array.map(yield* Pricing.extrasAt(registrar, extension), ({ extra, price }) => ({
          extra,
          price: costs(price),
        })),
        redirects: yield* Pricing.redirectsAt(registrar),
        late: Array.map(late, (term) => ({ ...term, fee: costs(term.fee) })),
        prices: Array.map(prices, ({ register, renew, transfer, years }) => ({
          years,
          register: shown(register),
          transfer: shown(transfer),
          renew: shown(renew),
        })),
      } satisfies StoreExtension;
    }),
  );
});

/** The domain extensions on sale in the currency of the visitor, in the order of the operator. */
export const extensions = Effect.fn("Store.extensions")(function* (visitor: Visitor) {
  const { read } = yield* Database;
  const { buyer, currency } = yield* shopperOf(visitor);
  const textOf = textsFor(buyer);
  const offered = yield* extensionsFor(buyer);
  const used = HashSet.fromIterable(Array.flatMap(offered, Struct.get("categories")));
  const categories = yield* read.query.extensionCategories.findMany({ orderBy: { position: "asc", id: "asc" } });
  return {
    currency,
    taxes: taxesFor(buyer),
    extensions: offered,
    categories: pipe(
      categories,
      Array.filter(({ id }) => HashSet.has(used, id)),
      Array.map(({ id, name }) => ({ id, name: textOf(name) })),
    ),
  } satisfies StoreExtensions;
});

const mostNames = 12;

const searches: Limits.Limit = { limit: 60, window: "1 minute" };

interface Search extends Narrowing {
  readonly wanted: WantedDomain;
}

/** Whether a search looks at an extension. */
const isSought =
  ({ category, extension }: Narrowing) =>
  (one: StoreExtension): boolean =>
    extension === undefined
      ? category === undefined || Array.contains(one.categories, category)
      : one.extension === extension;

const isShort =
  ({ longest }: Narrowing) =>
  (name: HostName): boolean =>
    longest === undefined || lengthOf(name) <= longest;

/** Counts a search, as each asks the registrars. */
const countSearch = Effect.gen(function* () {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["domains", Limits.visitorOf(ip)], searches);
});

/** What is on sale for a visitor who looks for a name, and how names for which more is asked are priced. */
const counterFor = (visitor: Visitor) =>
  inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { settings } = yield* Office;
      const { buyer } = yield* shopperOf(visitor);
      const { currency, extensions: offered } = yield* extensions(visitor);
      const to = yield* known(read.query.currencies.findFirst({ where: { code: currency.code } }));
      const pricesOf = yield* Premiums.pricer;
      const premiumOf = (costs: PremiumCosts | null): FoundDomain["premium"] => {
        const prices = Predicate.isNull(costs) ? null : pricesOf(costs, to);
        const taxed = { taxable: settings.taxDomains };
        return Predicate.isNull(prices)
          ? null
          : {
              register: charged(prices.register, buyer.terms, taxed),
              renew: charged(prices.renew, buyer.terms, taxed),
            };
      };
      const extensionFor = (name: HostName) =>
        Option.getOrNull(Array.findFirst(offered, (one) => Option.contains(extensionOf(name), one.extension)));
      const misfits = (name: HostName) => {
        const extension = extensionFor(name);
        return Predicate.isNotNull(extension) && Predicate.isNotNull(hindrance(name, extension));
      };
      const domainOf = (name: HostName, { costs, status }: Pick<Registration.Availability, "costs" | "status">) => {
        const extension = extensionFor(name);
        return {
          name,
          state: Predicate.isNull(extension) ? "not_offered" : (hindrance(name, extension) ?? status),
          extension,
          premium: premiumOf(costs),
        } satisfies FoundDomain;
      };
      return { buyer, currency, domainOf, misfits, offered, settings };
    }),
  );

const uncertain = { status: "unknown", costs: null } as const;

/** The names that a search is about, and what is on sale for whoever looks for them. */
const searchFor = Effect.fnUntraced(function* ({ wanted, ...narrowing }: Search, visitor: Visitor) {
  yield* countSearch;
  const counter = yield* counterFor(visitor);
  const { offered, settings } = counter;
  /** Those that the operator puts first come in their order, and the others as they stand in the store. */
  const rankOf = (extension: Extension) =>
    Option.getOrElse(
      Array.findFirstIndex(settings.spotlight, (one) => one === extension),
      () => settings.spotlight.length,
    );
  const names = pipe(
    offered,
    Array.filter(isSought(narrowing)),
    Array.map(Struct.get("extension")),
    Array.sortBy(Order.mapInput(Order.Number, rankOf)),
    Array.map((extension) => nameWith(wanted, extension)),
    Array.getSomes,
    Array.filter(isShort(narrowing)),
    // Whoever writes a whole name wants to know about it, however the others are narrowed down.
    Array.prependAll(Option.toArray(wholeName(wanted))),
    Array.dedupe,
    Array.take(mostNames),
  );
  return { counter, names };
});

/** Looks whether a domain can be had, and the same name with other extensions. This asks the registrars. */
export const findDomains = Effect.fn("Store.findDomains")(function* (search: Search, visitor: Visitor) {
  const { counter, names } = yield* searchFor(search, visitor);
  const { currency, domainOf, misfits } = counter;
  // Nobody is asked about names that could not be registered here anyway.
  const answers = yield* Registration.check(Array.filter(names, (name) => !misfits(name)));
  const found = HashMap.fromIterable(Array.map(answers, (answer) => [answer.name, answer] as const));
  return {
    currency,
    domains: Array.map(names, (name) =>
      domainOf(
        name,
        Option.getOrElse(HashMap.get(found, name), () => uncertain),
      ),
    ),
  } satisfies FoundDomains;
});

/** What becomes known of some names. All of them stand there at once, before anybody has answered. */
const following = (
  names: ReadonlyArray<HostName>,
  { currency, domainOf }: Pick<Effect.Success<ReturnType<typeof counterFor>>, "currency" | "domainOf">,
) => {
  const domains = Array.map(names, (name) => domainOf(name, uncertain));
  // Nobody is asked about names that could not be registered here anyway.
  const awaited = Array.flatMap(domains, ({ extension, name, state }) =>
    extension !== null && state === uncertain.status ? [name] : [],
  );
  return Stream.concat(
    Stream.succeed<FoundSoFar>({ currency, domains, awaited }),
    Registration.answers(awaited).pipe(
      Stream.mapAccum(
        () => awaited,
        (before, answers): readonly [ReadonlyArray<HostName>, ReadonlyArray<FoundSoFar>] => {
          const left = Array.difference(before, Array.map(answers, Struct.get("name")));
          return [left, [{ currency, domains: Array.map(answers, (one) => domainOf(one.name, one)), awaited: left }]];
        },
      ),
    ),
  );
};

/** The same as it becomes known. */
export const followDomains = Effect.fn("Store.followDomains")(function* (search: Search, visitor: Visitor) {
  const { counter, names } = yield* searchFor(search, visitor);
  return following(names, counter);
});

/** A list asks as much of the registries as many searches. */
const lists: Limits.Limit = { limit: 20, window: "1 hour" };

/** Looks whether the domains of a list can be had, as it becomes known. */
export const followNames = Effect.fn("Store.followNames")(function* (names: ReadonlyArray<HostName>, visitor: Visitor) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["domain lists", Limits.visitorOf(ip)], lists);
  return following(names, yield* counterFor(visitor));
});

/** What the registry says of a name with an extension that is on sale. This asks the registry. */
export const whois = Effect.fn("Store.whois")(function* (name: HostName) {
  yield* countSearch;
  const { read } = yield* Database;
  const tld = yield* asked(Effect.succeed(Option.getOrUndefined(extensionOf(name))));
  yield* asked(inquiry(read.query.tlds.findFirst({ columns: { tld: true }, where: { tld } })));
  return yield* Whois.record(name);
});

/** Other names that are free, for whoever looks for one. */
export const suggestDomains = Effect.fn("Store.suggestDomains")(function* (
  { wanted, ...narrowing }: Search,
  visitor: Visitor,
) {
  yield* countSearch;
  const { buyer, currency, domainOf, misfits, offered } = yield* counterFor(visitor);
  const fitsIn = isShort(narrowing);
  /** The search tells about what is wanted most already. */
  const isWanted = (name: HostName) =>
    Option.exists(extensionOf(name), (extension) => Option.contains(nameWith(wanted, extension), name));
  const answers = yield* Registration.suggest({
    wanted,
    extensions: pipe(
      offered,
      Array.filter(isSought(narrowing)),
      Array.filter(({ prices }) => Array.some(prices, ({ register }) => Predicate.isNotNull(register))),
      Array.map(Struct.get("extension")),
    ),
    ideas: buyer.wording.messages.ideas,
    suits: (name) => fitsIn(name) && !misfits(name) && !isWanted(name),
  });
  return {
    currency,
    domains: Array.map(answers, (answer) => domainOf(answer.name, answer)),
  } satisfies FoundDomains;
});

/**
 * Asks the registrars once more before names are ordered. None is registered
 * that somebody else has, or for another price than was shown. Nobody knows
 * what the transfer of a premium name costs, so staff agree on that.
 */
export const confirm = Effect.fn("Store.confirm")(function* ({
  domains,
}: {
  readonly domains: ReadonlyArray<Pick<CartDomain, "kind" | "name">>;
}) {
  if (domains.length === 0) return;
  yield* countSearch;
  const sellsPremium = yield* inquiry(
    Effect.map(Office, ({ settings }) => Predicate.isNotNull(settings.premiumDomains)),
  );
  const answers = yield* Registration.check(Array.map(domains, Struct.get("name")));
  yield* Effect.forEach(
    answers,
    Effect.fnUntraced(function* ({ costs, isNews, isPremium, name, status }) {
      const index = Option.getOrElse(
        Array.findFirstIndex(domains, (one) => one.name === name),
        () => 0,
      );
      const which = { part: `domains.${index}`, detail: name };
      if (domains[index]?.kind === "transfer") {
        return isPremium ? yield* new Refused({ rule: "domain_not_offered", ...which }) : undefined;
      }
      if (status === "taken") return yield* new Refused({ rule: "domain_not_available", ...which });
      if (status === "premium" && (Predicate.isNull(costs) || !sellsPremium)) {
        return yield* new Refused({ rule: "domain_not_offered", ...which });
      }
      return isNews ? yield* new Refused({ rule: "price_changed", ...which }) : undefined;
    }),
    { discard: true },
  );
});

const codes: Limits.Limit = { limit: 60, window: "1 minute" };

/** Nobody shall find the codes of promotions by trying. */
const limitCodes = Effect.fnUntraced(function* ({ promotion }: Cart) {
  const { ip } = columns(yield* Actor);
  if (Predicate.isNotNull(promotion)) yield* Limits.allow(["promotion", Limits.visitorOf(ip)], codes);
});

/** Refuses a cart that a visitor cannot order as it is. */
export const expectOrderable = Effect.fn("Store.expectOrderable")(function* (cart: Cart, visitor: Visitor) {
  yield* limitCodes(cart);
  const { buyer } = yield* shopperOf(visitor);
  yield* Renewals.cart(cart, buyer);
});

/** What a cart costs without ordering it, and what of it cannot be ordered. */
export const quote = Effect.fn("Store.quote")(function* (cart: Cart, visitor: Visitor) {
  yield* limitCodes(cart);
  const { buyer, currency } = yield* shopperOf(visitor);
  const { customerId, finding = null, stranger = unknown } = visitor;
  const taxId = yield* customerId === null
    ? TaxIdStates.ofStranger(stranger, finding)
    : ofAccount(customerId)(TaxIdStates.ofPayer);
  return yield* CartQuotes.quoteOf(cart, yield* Renewals.quoted(cart, buyer), buyer, currency, taxId);
});
