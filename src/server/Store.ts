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
import { Array, Effect, HashMap, Option, pipe, Predicate, Schema, String, Struct } from "effect";

import { type Amount, sumAll, times } from "#domain/Amount";
import type { Cart } from "#domain/Cart";
import * as Cycle from "#domain/Cycle";
import { charged, due, type Fees } from "#domain/Discount";
import type { CustomerId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type {
  CartQuote,
  FoundDomain,
  FoundDomains,
  Look,
  Offer,
  StoreExtension,
  StoreExtensions,
  Storefront,
  StoreGroup,
  StoreProduct,
  StoreSection,
} from "#domain/Store";
import { type Extension, extensionOf, HostName, type Slug } from "#domain/Text";
import type { Translated } from "#domain/Translated";

import { Actor, columns } from "./Actor.ts";
import { Database } from "./database/Database.ts";
import * as Limits from "./Limits.ts";
import { asked, first, inquiry, known, ofAccount, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import * as Registration from "./Registration.ts";
import * as Renewals from "./Renewals.ts";
import * as Taxes from "./Taxes.ts";
import * as TaxIds from "./TaxIds.ts";
import { wordingFor } from "./Wording.ts";

/** Who looks at the store, and how. */
export interface Visitor extends Look {
  /** The account that they are signed in to. */
  readonly customerId: CustomerId | null;
}

interface Shopper {
  readonly buyer: Pricing.Buyer;
  readonly currency: Currency;
}

/** A visitor pays in the currency that they have chosen, if it is on offer, and a customer in that of the account. */
const shopperOf = Effect.fn("Store.shopperOf")(function* ({ customerId, language, currency: wanted }: Visitor) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  if (Predicate.isNotNull(customerId)) {
    const { money, ...customer } = yield* asked(
      read.query.customers.findFirst({ where: { id: customerId }, with: { money: true } }),
    );
    return {
      buyer: yield* Pricing.buyerOf({ ...customer, language }),
      currency: Struct.pick(money, ["code", "decimals"]),
    } satisfies Shopper;
  }
  const currency = yield* known(
    read.query.currencies.findFirst({
      columns: { code: true, decimals: true },
      where: wanted === undefined ? { isDefault: true } : { OR: [{ isDefault: true }, { code: wanted }] },
      orderBy: { isDefault: "asc" },
    }),
  );
  const { relief, taxes } = yield* Taxes.of({ address: null, taxId: "", confirmedTaxId: null, taxExempt: false });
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
    },
    currency,
  } satisfies Shopper;
});

/** Chooses for each text of the operator the language to show it in. */
const textsFor =
  ({ wording }: Pricing.Buyer) =>
  (text: Translated) =>
    wording.find(text) ?? { text: "", language: wording.language };

const offerIn = (cycle: Cycle.Cycle, { price, setup }: Fees): Offer => ({ cycle, price, setupFee: setup });

/** The cycles in which a product can be ordered, the shortest first, with what it costs the buyer. */
const offersOf = (
  product: Pick<Pricing.Product, "payType" | "prices" | "taxable">,
  buyer: Pricing.Buyer,
): ReadonlyArray<Offer> =>
  pipe(
    product.payType === "recurring" ? Cycle.Recurring.literals : [product.payType],
    Array.map((wanted) =>
      Option.map(Pricing.offerIn(product, wanted), ({ cycle, fees }) =>
        offerIn(cycle, Pricing.charged(fees, buyer, product)),
      ),
    ),
    Array.getSomes,
  );

const entryOf = (
  product: Pick<
    Pricing.Product,
    | "description"
    | "id"
    | "name"
    | "payType"
    | "periods"
    | "prices"
    | "quantities"
    | "slug"
    | "stock"
    | "taxable"
    | "termDays"
  >,
  buyer: Pricing.Buyer,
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

/** What the second payment for something comes to with its add-ons; nothing if there is none. */
const renewalOf = (item: Pricing.PricedItem, buyer: Pricing.Buyer) => {
  const renewed = Array.filter([item, ...item.addons], ({ product }) => product.periods !== 1);
  if (!Cycle.isRecurring(item.cycle) || Array.isArrayEmpty(renewed)) return null;
  return times(
    sumAll(Array.map(renewed, ({ product, recurringAmount }) => due(recurringAmount, buyer.terms, product))),
    item.services,
  );
};

/** Sections with the products that are for sale there in the currency of the buyer. */
const sections = Effect.fnUntraced(function* (
  where: { readonly hidden: false } | { readonly slug: Slug },
  buyer: Pricing.Buyer,
) {
  const { read } = yield* Database;
  const textOf = textsFor(buyer);
  const found = yield* read.query.productGroups.findMany({
    columns: { id: true, slug: true, name: true, headline: true },
    where,
    orderBy: { position: "asc", id: "asc" },
    with: {
      products: {
        columns: {
          id: true,
          slug: true,
          name: true,
          description: true,
          payType: true,
          quantities: true,
          stock: true,
          periods: true,
          termDays: true,
          taxable: true,
        },
        where: { hidden: false, retired: false },
        orderBy: { position: "asc", id: "asc" },
        with: { prices: { where: { currency: buyer.currency } } },
      },
    },
  });
  return Array.map(found, ({ id, slug, name, headline, products }): StoreGroup => ({
    id,
    slug,
    name: textOf(name),
    headline: textOf(headline),
    products: Array.getSomes(Array.map(products, (product) => entryOf(product, buyer))),
  }));
});

/** The front of the store: every section that is not hidden and has something for sale. */
export const front = Effect.fn("Store.front")(function* (visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  const groups = yield* sections({ hidden: false }, buyer);
  return { currency, groups: Array.filter(groups, ({ products }) => products.length > 0) } satisfies Storefront;
});

/** One section by its address, also a hidden one. */
export const section = Effect.fn("Store.section")(function* (slug: Slug, visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  return { currency, group: yield* asked(first(sections({ slug }, buyer))) } satisfies StoreSection;
});

type Offers = StoreProduct["offers"];

/** An option with what can be chosen for it, unless nothing can be any more. */
const optionOf = (
  { hidden, values, ...option }: Pricing.Product["optionGroups"][number]["options"][number],
  offers: Offers,
  product: Pick<Pricing.Product, "taxable">,
  buyer: Pricing.Buyer,
) => {
  const textOf = textsFor(buyer);
  const shown = Array.map(
    Array.filter(values, (value) => !(hidden || value.hidden)),
    ({ id, name, prices }) => ({
      id,
      name: textOf(name),
      offers: Array.map(offers, ({ cycle }) => {
        const fees = Option.getOrElse(Pricing.feesIn(prices, cycle), () => Pricing.free);
        return offerIn(cycle, Pricing.charged(fees, buyer, product));
      }),
    }),
  );
  return Array.isReadonlyArrayNonEmpty(shown)
    ? Option.some({
        ...Struct.pick(option, ["id", "kind", "minimum", "maximum"]),
        name: textOf(option.name),
        values: shown,
      })
    : Option.none();
};

/** An add-on with the cycles of the product that it can be had in, if there are any. */
const addonOf = (
  { hidden, id, name, description, payType, prices, quantities, stock, taxable }: Pricing.Product["addons"][number],
  offers: Offers,
  buyer: Pricing.Buyer,
) => {
  const textOf = textsFor(buyer);
  const priced = pipe(
    offers,
    Array.map(({ cycle }) =>
      Option.map(Pricing.offerIn({ payType, prices }, cycle), ({ cycle: billed, fees }) => ({
        with: cycle,
        ...offerIn(billed, Pricing.charged(fees, buyer, { taxable })),
      })),
    ),
    Array.getSomes,
  );
  return !hidden && stock !== 0 && Array.isReadonlyArrayNonEmpty(priced)
    ? Option.some({ id, name: textOf(name), description: textOf(description), quantities, offers: priced })
    : Option.none();
};

/** A product by its address, also a hidden one, with everything that can be chosen for it. */
export const product = Effect.fn("Store.product")(function* (slug: Slug, visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  const textOf = textsFor(buyer);
  const found = yield* asked(first(Pricing.findProducts({ slug }, buyer.currency)));
  const entry = yield* asked(Effect.succeed(found.retired ? undefined : Option.getOrUndefined(entryOf(found, buyer))));
  const group = yield* asked(Effect.succeed(found.group ?? undefined));
  return {
    ...entry,
    currency,
    group: { slug: group.slug, name: textOf(group.name) },
    requireDomain: found.requireDomain,
    options: pipe(
      Array.flatMap(found.optionGroups, Struct.get("options")),
      Array.map((option) => optionOf(option, entry.offers, found, buyer)),
      Array.getSomes,
    ),
    addons: Array.getSomes(Array.map(found.addons, (addon) => addonOf(addon, entry.offers, buyer))),
  } satisfies StoreProduct;
});

export const extensionsFor = Effect.fnUntraced(function* (buyer: Pricing.Buyer) {
  const { settings } = yield* Office;
  const found = yield* Pricing.findExtensions(buyer);
  const shown = (price: Amount | null) =>
    Predicate.isNull(price) ? null : charged(price, buyer.terms, { taxable: settings.taxDomains });
  return pipe(
    found,
    Array.map(({ tld, authCodeRequired, idProtection, prices }): StoreExtension => ({
      extension: tld,
      authCodeRequired,
      idProtection,
      prices: Array.map(prices, ({ register, renew, transfer, years }) => ({
        years,
        register: shown(register),
        transfer: shown(transfer),
        renew: shown(renew),
      })),
    })),
    Array.filter(({ prices }) => prices.length > 0),
  );
});

/** The domain extensions on sale in the currency of the visitor, in the order of the operator. */
export const extensions = Effect.fn("Store.extensions")(function* (visitor: Visitor) {
  const { buyer, currency } = yield* shopperOf(visitor);
  return { currency, extensions: yield* extensionsFor(buyer) } satisfies StoreExtensions;
});

const mostNames = 12;

/** The wanted name, if it is a whole one, and the same with each extension on sale. */
const candidates = (wanted: string, offered: ReadonlyArray<Extension>): ReadonlyArray<HostName> => {
  const label = pipe(String.split(wanted, "."), Array.headNonEmpty);
  return pipe(
    [wanted, ...Array.map(offered, (extension) => `${label}${extension}`)],
    Array.map((name) => Schema.decodeOption(HostName)(name)),
    Array.getSomes,
    Array.dedupe,
    Array.take(mostNames),
  );
};

const searches: Limits.Limit = { limit: 30, window: "1 minute" };

/** Looks whether a domain can be had, and the same name with other extensions. This asks the registrars. */
export const findDomains = Effect.fn("Store.findDomains")(function* (wanted: string, visitor: Visitor) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["domains", Limits.visitorOf(ip)], searches);
  const { currency, extensions: offered } = yield* inquiry(extensions(visitor));
  const names = candidates(wanted, Array.map(offered, Struct.get("extension")));
  const answers = yield* Registration.check(names);
  const states = HashMap.fromIterable(Array.map(answers, ({ name, status }) => [name, status] as const));
  return {
    currency,
    domains: Array.map(names, (name): FoundDomain => {
      const extension = Array.findFirst(offered, (one) => Option.contains(extensionOf(name), one.extension));
      return {
        name,
        state: Option.isNone(extension)
          ? "not_offered"
          : Option.getOrElse(HashMap.get(states, name), () => "unknown" as const),
        extension: Option.getOrNull(extension),
      };
    }),
  } satisfies FoundDomains;
});

const shownLine = ({ description, amount }: CartQuote["products"][number]["lines"][number]) => ({
  description,
  amount,
});

/** What a cart that is priced costs whoever wants it. */
export const quoteOf = Effect.fnUntraced(function* (
  { domains, products, promotion, renewals, taxes, taxInclusive, totals }: Renewals.PricedCart,
  buyer: Pricing.Buyer,
  currency: Currency,
) {
  return {
    currency,
    products: Array.map(products, (item) => ({
      productId: item.product.id,
      cycle: item.cycle,
      lines: Array.map(Pricing.linesOf(item), shownLine),
      period: item.period ?? null,
      renewal: renewalOf(item, buyer),
    })),
    domains: Array.map(domains, ({ item, line, recurringAmount }) => ({
      name: item.name,
      kind: item.kind,
      lines: [shownLine(line)],
      renewal: due(recurringAmount, buyer.terms, line),
    })),
    renewals: Array.map(renewals, ({ line, service }) => ({ serviceId: service.id, lines: [shownLine(line)] })),
    promotion: promotion?.code ?? null,
    subtotal: totals.subtotal,
    taxes,
    taxInclusive,
    awaitsTaxId: Predicate.isNotNull(buyer.id) && (yield* ofAccount(buyer.id)(TaxIds.isAwaited)),
    total: totals.total,
  } satisfies CartQuote;
});

const codes: Limits.Limit = { limit: 60, window: "1 minute" };

/** What a cart costs, without ordering it. */
export const quote = Effect.fn("Store.quote")(function* (cart: Cart, visitor: Visitor) {
  // Nobody shall find the codes of promotions by trying.
  const { ip } = columns(yield* Actor);
  if (Predicate.isNotNull(cart.promotion)) yield* Limits.allow(["promotion", Limits.visitorOf(ip)], codes);
  const { buyer, currency } = yield* shopperOf(visitor);
  return yield* quoteOf(yield* Renewals.cart(cart, buyer), buyer, currency);
});
